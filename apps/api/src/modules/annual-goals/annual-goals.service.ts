import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import {
  API_ERROR_CODES,
  type AnnualGoalContributionSummaryDto,
  type AnnualGoalDetailDto,
  type AnnualGoalDto,
  type AnnualGoalListQuery,
  type AnnualGoalListResponse,
  type AnnualGoalStatus,
  type CountProgressInput,
  type CreateAnnualGoalInput,
  type UpdateAnnualGoalInput,
} from '@finmate/contracts';
import { ActivityService } from '../../common/activity.service';
import { conflict, notFound, unprocessable, validationError } from '../../common/api-error';
import { dateOnlyToUtc, formatDateOnly, todayInTimeZone } from '../../common/date';
import { monthsInclusive, roundHalfUpDiv } from '../../common/finance';
import { centsToMoney, percentOneDecimal, toCents } from '../../common/money';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { LedgerMetricsService } from '../../common/ledger-metrics.service';

const linkedSavingsSelect = {
  id: true,
  name: true,
  targetAmount: true,
  status: true,
  annualGoalId: true,
} satisfies Prisma.SavingsGoalSelect;

const annualGoalInclude = {
  savingsGoals: {
    where: { deletedAt: null },
    select: { id: true, name: true, targetAmount: true },
    orderBy: { createdAt: 'asc' },
  },
} satisfies Prisma.AnnualGoalInclude;

type AnnualGoalRow = Prisma.AnnualGoalGetPayload<{ include: typeof annualGoalInclude }>;

interface ContributionLite {
  id: string;
  goalId: string;
  direction: 'CONTRIBUTE' | 'WITHDRAW';
  amountCents: bigint;
  date: string;
  createdAt: Date;
}

interface GoalContext {
  today: string;
  contributionsByGoal: Map<string, ContributionLite[]>;
  balancesByGoal: Map<string, bigint>;
  runningBalanceByContribution: Map<string, bigint>;
}

@Injectable()
export class AnnualGoalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly ledger: LedgerMetricsService,
  ) {}

  private async timezoneFor(userId: string): Promise<string> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { timezone: true },
    });
    if (!user) throw notFound();
    return user.timezone;
  }

  private async loadContext(userId: string, goals: AnnualGoalRow[]): Promise<GoalContext> {
    const goalIds = [
      ...new Set(goals.flatMap((goal) => goal.savingsGoals.map((linked) => linked.id))),
    ];
    const contributions = goalIds.length
      ? await this.prisma.savingsContribution.findMany({
          where: { userId, deletedAt: null, goalId: { in: goalIds } },
          orderBy: [{ contributionDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            goalId: true,
            direction: true,
            amount: true,
            contributionDate: true,
            createdAt: true,
          },
        })
      : [];

    const contributionsByGoal = new Map<string, ContributionLite[]>();
    const balancesByGoal = new Map<string, bigint>();
    const runningBalanceByContribution = new Map<string, bigint>();
    for (const row of contributions) {
      const date = formatDateOnly(row.contributionDate) ?? '';
      const cents = toCents(row.amount);
      const lite: ContributionLite = {
        id: row.id,
        goalId: row.goalId,
        direction: row.direction,
        amountCents: cents,
        date,
        createdAt: row.createdAt,
      };
      const list = contributionsByGoal.get(row.goalId) ?? [];
      list.push(lite);
      contributionsByGoal.set(row.goalId, list);
      const delta = row.direction === 'WITHDRAW' ? -cents : cents;
      const balance = (balancesByGoal.get(row.goalId) ?? 0n) + delta;
      balancesByGoal.set(row.goalId, balance);
      runningBalanceByContribution.set(row.id, balance);
    }
    return {
      today: '',
      contributionsByGoal,
      balancesByGoal,
      runningBalanceByContribution,
    };
  }

  private currentAmountCents(goal: AnnualGoalRow, ctx: GoalContext): bigint {
    const start = formatDateOnly(goal.startDate) ?? '';
    const deadline = formatDateOnly(goal.deadline) ?? '';
    let total = 0n;
    for (const linked of goal.savingsGoals) {
      for (const contribution of ctx.contributionsByGoal.get(linked.id) ?? []) {
        if (contribution.date < start || contribution.date > deadline) continue;
        total +=
          contribution.direction === 'WITHDRAW'
            ? -contribution.amountCents
            : contribution.amountCents;
      }
    }
    return total;
  }

  private toDto(goal: AnnualGoalRow, ctx: GoalContext): AnnualGoalDto {
    const targetAmountCents = goal.targetAmount !== null ? toCents(goal.targetAmount) : null;
    const startDate = formatDateOnly(goal.startDate) ?? '';
    const deadline = formatDateOnly(goal.deadline) ?? '';

    let currentAmount: bigint | null = null;
    let progressPercent: string | null = null;
    let effectiveMonthlyAllocation: string | null = null;
    let requiredMonthlyAmount: string | null = null;

    if (goal.metric === 'AMOUNT' && targetAmountCents !== null && targetAmountCents > 0n) {
      currentAmount = this.currentAmountCents(goal, ctx);
      progressPercent = percentOneDecimal(currentAmount, targetAmountCents);
      if (goal.monthlyAllocationAmount !== null) {
        effectiveMonthlyAllocation = centsToMoney(toCents(goal.monthlyAllocationAmount));
      } else {
        const periodMonths = monthsInclusive(startDate, deadline);
        if (periodMonths > 0) {
          effectiveMonthlyAllocation = centsToMoney(
            roundHalfUpDiv(targetAmountCents, BigInt(periodMonths)),
          );
        }
      }
      if (ctx.today > deadline) {
        requiredMonthlyAmount = null;
      } else {
        const remaining = targetAmountCents - currentAmount;
        if (remaining <= 0n) {
          requiredMonthlyAmount = '0.00';
        } else {
          const periodStart = ctx.today > startDate ? ctx.today : startDate;
          const monthsLeft = monthsInclusive(periodStart, deadline);
          requiredMonthlyAmount =
            monthsLeft > 0 ? centsToMoney(roundHalfUpDiv(remaining, BigInt(monthsLeft))) : null;
        }
      }
    } else if (goal.metric === 'COUNT' && goal.targetCount !== null && goal.targetCount > 0) {
      progressPercent = percentOneDecimal(BigInt(goal.currentCount), BigInt(goal.targetCount));
    }

    return {
      id: goal.id,
      planYear: goal.planYear,
      title: goal.title,
      description: goal.description,
      category: goal.category,
      metric: goal.metric,
      targetAmount: targetAmountCents !== null ? centsToMoney(targetAmountCents) : null,
      targetCount: goal.targetCount,
      currentCount: goal.metric === 'COUNT' ? goal.currentCount : 0,
      currentAmount: currentAmount !== null ? centsToMoney(currentAmount) : null,
      progressPercent,
      startDate,
      deadline,
      monthlyAllocationAmount:
        goal.monthlyAllocationAmount !== null
          ? centsToMoney(toCents(goal.monthlyAllocationAmount))
          : null,
      effectiveMonthlyAllocation,
      requiredMonthlyAmount,
      status: goal.status as AnnualGoalStatus,
      linkedSavingsGoals: goal.savingsGoals.map((linked) => ({
        id: linked.id,
        name: linked.name,
        targetAmount: centsToMoney(toCents(linked.targetAmount)),
        currentBalance: centsToMoney(ctx.balancesByGoal.get(linked.id) ?? 0n),
      })),
      createdAt: goal.createdAt.toISOString(),
      updatedAt: goal.updatedAt.toISOString(),
    };
  }

  private async buildContext(
    userId: string,
    goals: AnnualGoalRow[],
    timeZone: string,
  ): Promise<GoalContext> {
    const ctx = await this.loadContext(userId, goals);
    ctx.today = todayInTimeZone(timeZone);
    return ctx;
  }

  async list(userId: string, query: AnnualGoalListQuery): Promise<AnnualGoalListResponse> {
    const timeZone = await this.timezoneFor(userId);
    const today = todayInTimeZone(timeZone);
    const currentYear = Number(today.slice(0, 4));
    const where: Prisma.AnnualGoalWhereInput = { userId, deletedAt: null };
    if (query.year !== undefined) where.planYear = query.year;
    if (query.status) where.status = query.status;
    if (query.metric) where.metric = query.metric;

    const goals = await this.prisma.annualGoal.findMany({
      where,
      include: annualGoalInclude,
      orderBy: [{ planYear: 'desc' }, { deadline: 'asc' }, { createdAt: 'asc' }],
    });
    const ctx = await this.buildContext(userId, goals, timeZone);
    const data = goals.map((goal) => this.toDto(goal, ctx));

    const summaryYear = query.year ?? currentYear;
    const targetGoals = await this.prisma.annualGoal.findMany({
      where: {
        userId,
        deletedAt: null,
        planYear: summaryYear,
        metric: 'AMOUNT',
        status: { in: ['ACTIVE', 'ACHIEVED'] },
      },
      select: { targetAmount: true },
    });
    let targetCents = 0n;
    for (const goal of targetGoals) targetCents += toCents(goal.targetAmount);
    const actualCents = await this.ledger.annualSavingsCents(userId, summaryYear, timeZone);
    return {
      data,
      summary: {
        annualSavingsTarget: centsToMoney(targetCents),
        actualAnnualSavings: centsToMoney(actualCents),
        annualSavingsProgressPercent:
          targetCents > 0n ? percentOneDecimal(actualCents, targetCents) : null,
        goalCount: data.length,
      },
    };
  }

  private async loadGoalRow(userId: string, id: string): Promise<AnnualGoalRow> {
    const goal = await this.prisma.annualGoal.findFirst({
      where: { id, userId, deletedAt: null },
      include: annualGoalInclude,
    });
    if (!goal) throw notFound();
    return goal;
  }

  async get(userId: string, id: string): Promise<AnnualGoalDetailDto> {
    const timeZone = await this.timezoneFor(userId);
    const goal = await this.loadGoalRow(userId, id);
    const ctx = await this.buildContext(userId, [goal], timeZone);
    const dto = this.toDto(goal, ctx);

    const goalNames = new Map(goal.savingsGoals.map((linked) => [linked.id, linked.name]));
    const rows: Array<AnnualGoalContributionSummaryDto & { createdAt: Date }> = [];
    for (const linked of goal.savingsGoals) {
      for (const contribution of ctx.contributionsByGoal.get(linked.id) ?? []) {
        rows.push({
          date: contribution.date,
          goalId: contribution.goalId,
          goalName: goalNames.get(contribution.goalId) ?? '',
          direction: contribution.direction,
          amount: centsToMoney(contribution.amountCents),
          runningBalance: centsToMoney(ctx.runningBalanceByContribution.get(contribution.id) ?? 0n),
          createdAt: contribution.createdAt,
        });
      }
    }
    rows.sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      const timeDiff = b.createdAt.getTime() - a.createdAt.getTime();
      return timeDiff !== 0 ? timeDiff : 0;
    });
    const linkedContributions: AnnualGoalContributionSummaryDto[] = rows
      .slice(0, 50)
      .map(({ createdAt: _createdAt, ...rest }) => rest);
    return { ...dto, linkedContributions };
  }

  private async getDto(userId: string, id: string): Promise<AnnualGoalDto> {
    const timeZone = await this.timezoneFor(userId);
    const goal = await this.loadGoalRow(userId, id);
    const ctx = await this.buildContext(userId, [goal], timeZone);
    return this.toDto(goal, ctx);
  }

  private assertDates(planYear: number, startDate: string, deadline: string): void {
    const yearPrefix = `${planYear.toString().padStart(4, '0')}-`;
    if (
      !startDate.startsWith(yearPrefix) ||
      !deadline.startsWith(yearPrefix) ||
      startDate > deadline
    ) {
      throw unprocessable(
        API_ERROR_CODES.ANNUAL_GOAL_INVALID_DATES,
        'startDate and deadline must fall inside planYear with startDate on or before deadline.',
        { planYear, startDate, deadline },
      );
    }
  }

  private async validateSavingsGoalLinks(
    userId: string,
    ids: string[],
    currentAnnualGoalId: string | null,
  ): Promise<string[]> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return [];
    const goals = await this.prisma.savingsGoal.findMany({
      where: { userId, deletedAt: null, id: { in: unique } },
      select: linkedSavingsSelect,
    });
    const byId = new Map(goals.map((goal) => [goal.id, goal]));
    for (const id of unique) {
      const goal = byId.get(id);
      if (!goal) {
        throw validationError('savingsGoalIds', 'Savings goal does not exist.');
      }
      // A fund already linked to this goal may since have been paused/completed; keep it linked.
      const linkedHere = currentAnnualGoalId !== null && goal.annualGoalId === currentAnnualGoalId;
      if (goal.status !== 'ACTIVE' && !linkedHere) {
        throw validationError('savingsGoalIds', 'Only active savings goals can be linked.');
      }
      if (goal.annualGoalId && goal.annualGoalId !== currentAnnualGoalId) {
        throw conflict(
          API_ERROR_CODES.SAVINGS_GOAL_ALREADY_LINKED,
          'Savings goal is already linked to another annual goal.',
          { savingsGoalId: goal.id, annualGoalId: goal.annualGoalId },
        );
      }
    }
    return unique;
  }

  async create(userId: string, input: CreateAnnualGoalInput): Promise<AnnualGoalDto> {
    this.assertDates(input.planYear, input.startDate, input.deadline);
    const savingsGoalIds =
      input.metric === 'AMOUNT' && input.savingsGoalIds
        ? await this.validateSavingsGoalLinks(userId, input.savingsGoalIds, null)
        : [];
    const id = randomUUID();
    await this.prisma.$transaction(async (tx) => {
      await tx.annualGoal.create({
        data: {
          id,
          userId,
          planYear: input.planYear,
          title: input.title,
          description: input.description ?? null,
          category: input.category,
          metric: input.metric,
          targetAmount: input.metric === 'AMOUNT' ? (input.targetAmount ?? null) : null,
          targetCount: input.metric === 'COUNT' ? (input.targetCount ?? null) : null,
          currentCount: 0,
          startDate: dateOnlyToUtc(input.startDate),
          deadline: dateOnlyToUtc(input.deadline),
          monthlyAllocationAmount:
            input.metric === 'AMOUNT' ? (input.monthlyAllocationAmount ?? null) : null,
          status: input.status,
        },
      });
      if (savingsGoalIds.length > 0) {
        await tx.savingsGoal.updateMany({
          where: { userId, id: { in: savingsGoalIds }, deletedAt: null },
          data: { annualGoalId: id },
        });
      }
      await this.activity.log(tx, {
        userId,
        action: 'annual_goal.created',
        entityType: 'annual_goal',
        entityId: id,
        summary: `Created annual goal ${input.title}`,
      });
    });
    return this.getDto(userId, id);
  }

  async update(userId: string, id: string, input: UpdateAnnualGoalInput): Promise<AnnualGoalDto> {
    const existing = await this.prisma.annualGoal.findFirst({
      where: { id, userId, deletedAt: null },
      include: { savingsGoals: { where: { deletedAt: null }, select: linkedSavingsSelect } },
    });
    if (!existing) throw notFound();

    const planYear = input.planYear ?? existing.planYear;
    const startDate = input.startDate ?? formatDateOnly(existing.startDate) ?? '';
    const deadline = input.deadline ?? formatDateOnly(existing.deadline) ?? '';
    this.assertDates(planYear, startDate, deadline);

    let nextSavingsGoalIds: string[] | null = null;
    if (input.savingsGoalIds !== undefined) {
      if (existing.metric !== 'AMOUNT') {
        if (input.savingsGoalIds.length > 0) {
          throw validationError('savingsGoalIds', 'savingsGoalIds is not allowed for COUNT goals.');
        }
        nextSavingsGoalIds = [];
      } else {
        nextSavingsGoalIds = await this.validateSavingsGoalLinks(userId, input.savingsGoalIds, id);
      }
    }

    const data: Prisma.AnnualGoalUpdateInput = {};
    if (input.planYear !== undefined) data.planYear = input.planYear;
    if (input.title !== undefined) data.title = input.title;
    if (input.description !== undefined) data.description = input.description;
    if (input.category !== undefined) data.category = input.category;
    if (input.startDate !== undefined) data.startDate = dateOnlyToUtc(input.startDate);
    if (input.deadline !== undefined) data.deadline = dateOnlyToUtc(input.deadline);
    if (input.status !== undefined) data.status = input.status;

    if (existing.metric === 'AMOUNT') {
      if (input.targetCount !== undefined && input.targetCount !== null) {
        throw validationError('targetCount', 'targetCount is not allowed for AMOUNT goals.');
      }
      if (input.currentCount !== undefined && input.currentCount !== null) {
        throw validationError('currentCount', 'Only COUNT goals track currentCount.');
      }
      if (input.targetAmount !== undefined) {
        if (input.targetAmount === null) {
          throw validationError('targetAmount', 'targetAmount is required for AMOUNT goals.');
        }
        data.targetAmount = input.targetAmount;
      }
      if (input.monthlyAllocationAmount !== undefined) {
        data.monthlyAllocationAmount = input.monthlyAllocationAmount;
      }
    } else {
      if (input.targetAmount !== undefined && input.targetAmount !== null) {
        throw validationError('targetAmount', 'targetAmount is not allowed for COUNT goals.');
      }
      if (input.monthlyAllocationAmount !== undefined && input.monthlyAllocationAmount !== null) {
        throw validationError(
          'monthlyAllocationAmount',
          'monthlyAllocationAmount is not allowed for COUNT goals.',
        );
      }
      let targetCount = existing.targetCount;
      if (input.targetCount !== undefined) {
        if (input.targetCount === null) {
          throw validationError('targetCount', 'targetCount is required for COUNT goals.');
        }
        targetCount = input.targetCount;
        data.targetCount = input.targetCount;
      }
      const currentCount =
        input.currentCount !== undefined && input.currentCount !== null
          ? input.currentCount
          : existing.currentCount;
      if (targetCount === null || currentCount < 0 || currentCount > targetCount) {
        throw unprocessable(
          API_ERROR_CODES.GOAL_INVALID_COUNT,
          'currentCount must be between 0 and targetCount.',
          { targetCount },
        );
      }
      if (input.currentCount !== undefined && input.currentCount !== null) {
        data.currentCount = input.currentCount;
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.annualGoal.update({ where: { id, userId }, data });
      if (nextSavingsGoalIds !== null) {
        const keep = new Set(nextSavingsGoalIds);
        await tx.savingsGoal.updateMany({
          where: {
            userId,
            annualGoalId: id,
            deletedAt: null,
            ...(nextSavingsGoalIds.length > 0 ? { id: { notIn: [...keep] } } : {}),
          },
          data: { annualGoalId: null },
        });
        if (nextSavingsGoalIds.length > 0) {
          await tx.savingsGoal.updateMany({
            where: { userId, id: { in: [...keep] }, deletedAt: null },
            data: { annualGoalId: id },
          });
        }
      }
      await this.activity.log(tx, {
        userId,
        action: 'annual_goal.updated',
        entityType: 'annual_goal',
        entityId: id,
        summary: `Updated annual goal ${input.title ?? existing.title}`,
      });
    });
    return this.getDto(userId, id);
  }

  async countProgress(
    userId: string,
    id: string,
    input: CountProgressInput,
  ): Promise<AnnualGoalDto> {
    const existing = await this.prisma.annualGoal.findFirst({
      where: { id, userId, deletedAt: null },
    });
    if (!existing) throw notFound();
    if (existing.metric !== 'COUNT') {
      throw validationError('metric', 'Count progress is only available for COUNT goals.');
    }
    if (existing.targetCount === null || input.currentCount > existing.targetCount) {
      throw unprocessable(
        API_ERROR_CODES.GOAL_INVALID_COUNT,
        'currentCount must be between 0 and targetCount.',
        { targetCount: existing.targetCount },
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.annualGoal.update({
        where: { id, userId },
        data: { currentCount: input.currentCount },
      });
      await this.activity.log(tx, {
        userId,
        action: 'goal.count_updated',
        entityType: 'annual_goal',
        entityId: id,
        summary: `Updated ${existing.title} count to ${input.currentCount}/${existing.targetCount}`,
        metadata: {
          currentCount: input.currentCount,
          ...(input.note ? { note: input.note } : {}),
        },
      });
    });
    return this.getDto(userId, id);
  }

  async remove(userId: string, id: string): Promise<void> {
    const existing = await this.prisma.annualGoal.findFirst({
      where: { id, userId, deletedAt: null },
      select: { id: true, title: true },
    });
    if (!existing) throw notFound();
    await this.prisma.$transaction(async (tx) => {
      await tx.savingsGoal.updateMany({
        where: { userId, annualGoalId: id, deletedAt: null },
        data: { annualGoalId: null },
      });
      await tx.annualGoal.update({ where: { id, userId }, data: { deletedAt: new Date() } });
      await this.activity.log(tx, {
        userId,
        action: 'annual_goal.deleted',
        entityType: 'annual_goal',
        entityId: id,
        summary: `Deleted annual goal ${existing.title}`,
      });
    });
  }
}
