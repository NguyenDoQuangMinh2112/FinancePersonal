import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import {
  API_ERROR_CODES,
  type ContributionListQuery,
  type ContributionListResponse,
  type ContributionMutationResponse,
  type CreateContributionInput,
  type CreateSavingsGoalInput,
  type SavingsContributionDto,
  type SavingsGoalDetailDto,
  type SavingsGoalDto,
  type SavingsGoalListQuery,
  type SavingsGoalListResponse,
  type SavingsGoalStatus,
  type TransactionWarningDto,
  type UpdateContributionInput,
  type UpdateSavingsGoalInput,
} from '@finmate/contracts';
import {
  AccountBalanceService,
  balanceOfAccount,
  emptyMovements,
} from '../../common/account-balance.service';
import { ActivityService } from '../../common/activity.service';
import { conflict, notFound, unprocessable, validationError } from '../../common/api-error';
import { dateOnlyToUtc, formatDateOnly, todayInTimeZone } from '../../common/date';
import { ceilDiv, monthsInclusive } from '../../common/finance';
import { centsToMoney, percentOneDecimal, toCents } from '../../common/money';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { LedgerMetricsService } from '../../common/ledger-metrics.service';

const goalInclude = {
  account: true,
  annualGoal: true,
} satisfies Prisma.SavingsGoalInclude;

type GoalRow = Prisma.SavingsGoalGetPayload<{ include: typeof goalInclude }>;

const contributionInclude = {
  fromAccount: true,
  toAccount: true,
} satisfies Prisma.SavingsContributionInclude;

type ContributionRow = Prisma.SavingsContributionGetPayload<{
  include: typeof contributionInclude;
}>;

interface TimelineEntry {
  id: string;
  direction: 'CONTRIBUTE' | 'WITHDRAW';
  amountCents: bigint;
  date: string;
  createdAt: Date;
}

@Injectable()
export class SavingsGoalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly balances: AccountBalanceService,
    private readonly ledger: LedgerMetricsService,
    private readonly activity: ActivityService,
  ) {}

  private async timezoneFor(userId: string): Promise<string> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { timezone: true },
    });
    if (!user) throw notFound();
    return user.timezone;
  }

  private goalDto(
    goal: GoalRow,
    balanceCents: bigint,
    accountBalanceCents: bigint,
    today: string,
  ): SavingsGoalDto {
    const target = toCents(goal.targetAmount);
    const current = balanceCents;
    const remaining = target - current > 0n ? target - current : 0n;
    const deadline = formatDateOnly(goal.deadline);

    let monthlyNeeded: string | null = null;
    if (deadline && deadline >= today) {
      if (remaining <= 0n) {
        monthlyNeeded = '0.00';
      } else {
        const months = monthsInclusive(today, deadline);
        monthlyNeeded =
          months > 0
            ? centsToMoney(ceilDiv(remaining, BigInt(months) * 100n) * 100n)
            : null;
      }
    }

    return {
      id: goal.id,
      name: goal.name,
      type: goal.type,
      targetAmount: centsToMoney(target),
      currency: 'VND',
      currentBalance: centsToMoney(current),
      remainingAmount: centsToMoney(remaining),
      progressPercent: percentOneDecimal(current, target) ?? '0.0',
      startDate: formatDateOnly(goal.startDate) ?? '',
      deadline,
      monthlyNeeded,
      status: goal.status as SavingsGoalStatus,
      account: {
        id: goal.account.id,
        name: goal.account.name,
        type: 'SAVINGS',
        balance: centsToMoney(accountBalanceCents),
        isArchived: goal.account.isArchived,
      },
      linkedAnnualGoal: goal.annualGoal
        ? {
            id: goal.annualGoal.id,
            title: goal.annualGoal.title,
            planYear: goal.annualGoal.planYear,
          }
        : null,
      notes: goal.notes,
      createdAt: goal.createdAt.toISOString(),
      updatedAt: goal.updatedAt.toISOString(),
    };
  }

  private contributionDto(
    row: ContributionRow,
    runningBalance: bigint,
  ): SavingsContributionDto {
    return {
      id: row.id,
      goalId: row.goalId,
      direction: row.direction,
      amount: centsToMoney(toCents(row.amount)),
      contributionDate: formatDateOnly(row.contributionDate) ?? '',
      note: row.note,
      fromAccount: {
        id: row.fromAccount.id,
        name: row.fromAccount.name,
        type: row.fromAccount.type,
      },
      toAccount: {
        id: row.toAccount.id,
        name: row.toAccount.name,
        type: row.toAccount.type,
      },
      transferId: row.transferId,
      runningBalance: centsToMoney(runningBalance),
      createdAt: row.createdAt.toISOString(),
    };
  }

  private chronological(rows: ContributionRow[]): ContributionRow[] {
    return [...rows].sort((a, b) => {
      const aDate = formatDateOnly(a.contributionDate) ?? '';
      const bDate = formatDateOnly(b.contributionDate) ?? '';
      if (aDate !== bDate) return aDate < bDate ? -1 : 1;
      const timeDiff = a.createdAt.getTime() - b.createdAt.getTime();
      if (timeDiff !== 0) return timeDiff;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
  }

  private runningBalances(rows: ContributionRow[]): {
    map: Map<string, bigint>;
    finalBalance: bigint;
  } {
    const map = new Map<string, bigint>();
    let balance = 0n;
    for (const row of this.chronological(rows)) {
      const cents = toCents(row.amount);
      balance += row.direction === 'WITHDRAW' ? -cents : cents;
      map.set(row.id, balance);
    }
    return { map, finalBalance: balance };
  }

  private checkTimeline(entries: TimelineEntry[], code: string, message: string): void {
    const sorted = [...entries].sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      const timeDiff = a.createdAt.getTime() - b.createdAt.getTime();
      if (timeDiff !== 0) return timeDiff;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
    let balance = 0n;
    for (const entry of sorted) {
      balance += entry.direction === 'WITHDRAW' ? -entry.amountCents : entry.amountCents;
      if (balance < 0n) {
        if (code === API_ERROR_CODES.INSUFFICIENT_GOAL_BALANCE) {
          throw unprocessable(API_ERROR_CODES.INSUFFICIENT_GOAL_BALANCE, message);
        }
        throw conflict(API_ERROR_CODES.GOAL_BALANCE_CONFLICT, message);
      }
    }
  }

  private timelineOf(rows: ContributionRow[]): TimelineEntry[] {
    return rows.map((row) => ({
      id: row.id,
      direction: row.direction,
      amountCents: toCents(row.amount),
      date: formatDateOnly(row.contributionDate) ?? '',
      createdAt: row.createdAt,
    }));
  }

  private async accountBalances(
    userId: string,
    accounts: Array<{ id: string; openingBalance: Prisma.Decimal | string }>,
  ): Promise<Map<string, bigint>> {
    const movements = await this.balances.movementsByAccount(
      userId,
      accounts.map((account) => account.id),
    );
    const result = new Map<string, bigint>();
    for (const account of accounts) {
      result.set(
        account.id,
        balanceOfAccount(account.openingBalance, movements.get(account.id) ?? emptyMovements()),
      );
    }
    return result;
  }

  private async validateAnnualGoal(
    client: Prisma.TransactionClient | PrismaService,
    userId: string,
    annualGoalId: string,
  ): Promise<void> {
    const annualGoal = await client.annualGoal.findFirst({
      where: { id: annualGoalId, userId, deletedAt: null },
      select: { id: true, metric: true },
    });
    if (!annualGoal) {
      throw validationError('annualGoalId', 'Annual goal does not exist.');
    }
    if (annualGoal.metric !== 'AMOUNT') {
      throw validationError('annualGoalId', 'Savings goals can only link to AMOUNT annual goals.');
    }
  }

  private async validateGoalAccount(
    client: Prisma.TransactionClient | PrismaService,
    userId: string,
    accountId: string,
  ) {
    const account = await client.account.findFirst({ where: { id: accountId, userId } });
    if (!account) throw validationError('accountId', 'Account does not exist.');
    if (account.isArchived) {
      throw unprocessable(API_ERROR_CODES.ACCOUNT_ARCHIVED, 'The selected account is archived.');
    }
    if (account.type !== 'SAVINGS') {
      throw validationError('accountId', 'Account must be a SAVINGS account.');
    }
    return account;
  }

  private async validateExternalAccount(
    client: Prisma.TransactionClient | PrismaService,
    userId: string,
    accountId: string,
    goalAccountId: string,
    field: 'fromAccountId' | 'toAccountId',
  ) {
    const account = await client.account.findFirst({ where: { id: accountId, userId } });
    if (!account) throw validationError(field, 'Account does not exist.');
    if (account.isArchived) {
      throw unprocessable(API_ERROR_CODES.ACCOUNT_ARCHIVED, 'The selected account is archived.');
    }
    if (account.id === goalAccountId) {
      throw validationError(field, 'External account must be different from the goal account.');
    }
    return account;
  }

  async list(userId: string, query: SavingsGoalListQuery): Promise<SavingsGoalListResponse> {
    const timeZone = await this.timezoneFor(userId);
    const today = todayInTimeZone(timeZone);
    const where: Prisma.SavingsGoalWhereInput = { userId, deletedAt: null };
    if (query.status) where.status = query.status;
    if (query.annualGoalId) where.annualGoalId = query.annualGoalId;

    const goals = await this.prisma.savingsGoal.findMany({
      where,
      include: goalInclude,
    });
    const [savingsBalances, accountBalances] = await Promise.all([
      this.ledger.savingsBalancesCents(
        userId,
        goals.map((goal) => goal.id),
      ),
      this.accountBalances(
        userId,
        goals.map((goal) => goal.account),
      ),
    ]);

    const data = goals
      .map((goal) =>
        this.goalDto(
          goal,
          savingsBalances.get(goal.id) ?? 0n,
          accountBalances.get(goal.accountId) ?? 0n,
          today,
        ),
      )
      .sort((a, b) => {
        const aActive = a.status === 'ACTIVE' ? 0 : 1;
        const bActive = b.status === 'ACTIVE' ? 0 : 1;
        if (aActive !== bActive) return aActive - bActive;
        if (a.deadline !== b.deadline) {
          if (a.deadline === null) return 1;
          if (b.deadline === null) return -1;
          return a.deadline < b.deadline ? -1 : 1;
        }
        return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0;
      });

    let totalBalance = 0n;
    let totalTarget = 0n;
    let activeCount = 0;
    for (const item of data) {
      totalBalance += toCents(item.currentBalance);
      totalTarget += toCents(item.targetAmount);
      if (item.status === 'ACTIVE') activeCount += 1;
    }
    return {
      data,
      summary: {
        totalBalance: centsToMoney(totalBalance),
        totalTarget: centsToMoney(totalTarget),
        activeCount,
      },
    };
  }

  private async loadGoal(userId: string, id: string): Promise<GoalRow> {
    const goal = await this.prisma.savingsGoal.findFirst({
      where: { id, userId, deletedAt: null },
      include: goalInclude,
    });
    if (!goal) throw notFound();
    return goal;
  }

  private async goalDtoFor(userId: string, id: string): Promise<SavingsGoalDto> {
    const timeZone = await this.timezoneFor(userId);
    const today = todayInTimeZone(timeZone);
    const goal = await this.loadGoal(userId, id);
    const [savingsBalances, accountBalances] = await Promise.all([
      this.ledger.savingsBalancesCents(userId, [goal.id]),
      this.accountBalances(userId, [goal.account]),
    ]);
    return this.goalDto(
      goal,
      savingsBalances.get(goal.id) ?? 0n,
      accountBalances.get(goal.accountId) ?? 0n,
      today,
    );
  }

  async get(userId: string, id: string): Promise<SavingsGoalDetailDto> {
    const timeZone = await this.timezoneFor(userId);
    const today = todayInTimeZone(timeZone);
    const goal = await this.loadGoal(userId, id);
    const [accountBalances, contributions] = await Promise.all([
      this.accountBalances(userId, [goal.account]),
      this.prisma.savingsContribution.findMany({
        where: { userId, goalId: goal.id, deletedAt: null },
        include: contributionInclude,
      }),
    ]);
    const { map, finalBalance } = this.runningBalances(contributions);
    const dto = this.goalDto(
      goal,
      finalBalance,
      accountBalances.get(goal.accountId) ?? 0n,
      today,
    );
    const recentContributions = this.chronological(contributions)
      .reverse()
      .slice(0, 10)
      .map((row) => this.contributionDto(row, map.get(row.id) ?? 0n));

    return {
      ...dto,
      linkedAccount: {
        id: goal.account.id,
        name: goal.account.name,
        type: goal.account.type,
        openingBalance: centsToMoney(toCents(goal.account.openingBalance)),
        balance: centsToMoney(accountBalances.get(goal.accountId) ?? 0n),
        color: goal.account.color,
        icon: goal.account.icon,
        notes: goal.account.notes,
        isArchived: goal.account.isArchived,
        archivedAt: goal.account.archivedAt ? goal.account.archivedAt.toISOString() : null,
        createdAt: goal.account.createdAt.toISOString(),
        updatedAt: goal.account.updatedAt.toISOString(),
      },
      recentContributions,
      annualGoal: goal.annualGoal
        ? {
            id: goal.annualGoal.id,
            title: goal.annualGoal.title,
            planYear: goal.annualGoal.planYear,
            category: goal.annualGoal.category,
            deadline: formatDateOnly(goal.annualGoal.deadline) ?? '',
          }
        : null,
    };
  }

  async create(userId: string, input: CreateSavingsGoalInput): Promise<SavingsGoalDto> {
    const id = randomUUID();
    await this.prisma.$transaction(async (tx) => {
      if (input.annualGoalId) await this.validateAnnualGoal(tx, userId, input.annualGoalId);

      let accountId: string;
      let createdAccountName: string | null = null;
      if (input.accountId) {
        const account = await this.validateGoalAccount(tx, userId, input.accountId);
        accountId = account.id;
      } else {
        const accountName = (
          input.newAccountName ?? `${input.name} - Savings`
        ).slice(0, 80);
        accountId = randomUUID();
        createdAccountName = accountName;
        await tx.account.create({
          data: {
            id: accountId,
            userId,
            name: accountName,
            type: 'SAVINGS',
            openingBalance: '0.00',
            currency: 'VND',
          },
        });
      }

      await tx.savingsGoal.create({
        data: {
          id,
          userId,
          annualGoalId: input.annualGoalId ?? null,
          accountId,
          name: input.name,
          type: input.type,
          targetAmount: input.targetAmount,
          currency: 'VND',
          startDate: dateOnlyToUtc(input.startDate),
          deadline: input.deadline ? dateOnlyToUtc(input.deadline) : null,
          status: 'ACTIVE',
          notes: input.notes ?? null,
        },
      });
      if (createdAccountName) {
        await this.activity.log(tx, {
          userId,
          action: 'account.created',
          entityType: 'account',
          entityId: accountId,
          summary: `Created account ${createdAccountName}`,
        });
      }
      await this.activity.log(tx, {
        userId,
        action: 'savings_goal.created',
        entityType: 'savings_goal',
        entityId: id,
        summary: `Created savings goal ${input.name}`,
      });
    });
    return this.goalDtoFor(userId, id);
  }

  async update(
    userId: string,
    id: string,
    input: UpdateSavingsGoalInput,
  ): Promise<SavingsGoalDto> {
    const existing = await this.prisma.savingsGoal.findFirst({
      where: { id, userId, deletedAt: null },
    });
    if (!existing) throw notFound();

    const currentStart = formatDateOnly(existing.startDate) ?? '';
    const currentDeadline = formatDateOnly(existing.deadline);
    const nextStart = input.startDate ?? currentStart;
    const nextDeadline =
      input.deadline !== undefined ? input.deadline : currentDeadline;
    if (nextDeadline && nextDeadline < nextStart) {
      throw validationError('deadline', 'deadline must be on or after startDate.');
    }
    if (input.annualGoalId !== undefined && input.annualGoalId !== null) {
      await this.validateAnnualGoal(this.prisma, userId, input.annualGoalId);
    }

    const wantsAccountChange =
      (input.accountId !== undefined && input.accountId !== null) ||
      (input.newAccountName !== undefined && input.newAccountName !== null);

    await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM savings_goals
        WHERE id = ${id}::uuid AND user_id = ${userId}::uuid AND deleted_at IS NULL
        FOR UPDATE
      `;
      if (locked.length === 0) throw notFound();

      const data: Prisma.SavingsGoalUpdateInput = {};
      if (input.name !== undefined) data.name = input.name;
      if (input.type !== undefined) data.type = input.type;
      if (input.targetAmount !== undefined) data.targetAmount = input.targetAmount;
      if (input.startDate !== undefined) data.startDate = dateOnlyToUtc(input.startDate);
      if (input.deadline !== undefined) {
        data.deadline = input.deadline ? dateOnlyToUtc(input.deadline) : null;
      }
      if (input.status !== undefined) data.status = input.status;
      if (input.notes !== undefined) data.notes = input.notes;
      if (input.annualGoalId !== undefined) {
        data.annualGoal = input.annualGoalId
          ? { connect: { id: input.annualGoalId } }
          : { disconnect: true };
      }

      if (wantsAccountChange) {
        const contributionCount = await tx.savingsContribution.count({
          where: { userId, goalId: id, deletedAt: null },
        });
        if (contributionCount > 0) {
          throw conflict(
            API_ERROR_CODES.SAVINGS_GOAL_HAS_CONTRIBUTIONS,
            'The linked account cannot be changed while contributions exist.',
          );
        }
        let nextAccountId: string;
        let createdAccountName: string | null = null;
        if (input.accountId) {
          const account = await this.validateGoalAccount(tx, userId, input.accountId);
          nextAccountId = account.id;
        } else {
          const accountName = (input.newAccountName ?? `${input.name ?? existing.name} - Savings`).slice(
            0,
            80,
          );
          nextAccountId = randomUUID();
          createdAccountName = accountName;
          await tx.account.create({
            data: {
              id: nextAccountId,
              userId,
              name: accountName,
              type: 'SAVINGS',
              openingBalance: '0.00',
              currency: 'VND',
            },
          });
        }
        data.account = { connect: { id: nextAccountId } };
        if (createdAccountName) {
          await this.activity.log(tx, {
            userId,
            action: 'account.created',
            entityType: 'account',
            entityId: nextAccountId,
            summary: `Created account ${createdAccountName}`,
          });
        }
      }

      await tx.savingsGoal.update({ where: { id, userId }, data });
      await this.activity.log(tx, {
        userId,
        action: 'savings_goal.updated',
        entityType: 'savings_goal',
        entityId: id,
        summary: `Updated savings goal ${input.name ?? existing.name}`,
      });
    });
    return this.goalDtoFor(userId, id);
  }

  async remove(userId: string, id: string): Promise<void> {
    const existing = await this.prisma.savingsGoal.findFirst({
      where: { id, userId, deletedAt: null },
      select: { id: true, name: true },
    });
    if (!existing) throw notFound();
    await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM savings_goals
        WHERE id = ${id}::uuid AND user_id = ${userId}::uuid AND deleted_at IS NULL
        FOR UPDATE
      `;
      if (locked.length === 0) throw notFound();
      const contributionCount = await tx.savingsContribution.count({
        where: { userId, goalId: id, deletedAt: null },
      });
      if (contributionCount > 0) {
        throw conflict(
          API_ERROR_CODES.SAVINGS_GOAL_HAS_CONTRIBUTIONS,
          'Savings goals with contributions cannot be deleted.',
        );
      }
      await tx.savingsGoal.update({
        where: { id, userId },
        data: { deletedAt: new Date() },
      });
      await this.activity.log(tx, {
        userId,
        action: 'savings_goal.deleted',
        entityType: 'savings_goal',
        entityId: id,
        summary: `Deleted savings goal ${existing.name}`,
      });
    });
  }

  // -------------------------------------------------------------------------
  // Contributions
  // -------------------------------------------------------------------------

  private async loadGoalContributions(
    client: Prisma.TransactionClient | PrismaService,
    userId: string,
    goalId: string,
  ): Promise<ContributionRow[]> {
    return client.savingsContribution.findMany({
      where: { userId, goalId, deletedAt: null },
      include: contributionInclude,
    });
  }

  private goalSummary(
    goal: GoalRow,
    balanceCents: bigint,
  ): ContributionMutationResponse['goal'] {
    const target = toCents(goal.targetAmount);
    const remaining = target - balanceCents > 0n ? target - balanceCents : 0n;
    return {
      id: goal.id,
      currentBalance: centsToMoney(balanceCents),
      progressPercent: percentOneDecimal(balanceCents, target) ?? '0.0',
      remainingAmount: centsToMoney(remaining),
    };
  }

  async createContribution(
    userId: string,
    goalId: string,
    input: CreateContributionInput,
  ): Promise<ContributionMutationResponse & { warnings?: TransactionWarningDto[] }> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM savings_goals
        WHERE id = ${goalId}::uuid AND user_id = ${userId}::uuid AND deleted_at IS NULL
        FOR UPDATE
      `;
      if (locked.length === 0) throw notFound();
      const goal = await tx.savingsGoal.findFirst({
        where: { id: goalId, userId, deletedAt: null },
        include: goalInclude,
      });
      if (!goal) throw notFound();

      const field = input.direction === 'CONTRIBUTE' ? 'fromAccountId' : 'toAccountId';
      const externalAccountId =
        input.direction === 'CONTRIBUTE' ? input.fromAccountId : input.toAccountId;
      if (!externalAccountId) throw validationError(field, `${field} is required.`);
      const externalAccount = await this.validateExternalAccount(
        tx,
        userId,
        externalAccountId,
        goal.accountId,
        field,
      );

      const rows = await this.loadGoalContributions(tx, userId, goalId);
      const contributionId = randomUUID();
      const now = new Date();
      const amountCents = toCents(input.amount);
      const newEntry: TimelineEntry = {
        id: contributionId,
        direction: input.direction,
        amountCents,
        date: input.contributionDate,
        createdAt: now,
      };
      this.checkTimeline(
        [...this.timelineOf(rows), newEntry],
        API_ERROR_CODES.INSUFFICIENT_GOAL_BALANCE,
        'Withdrawal would make the goal balance negative at some point in time.',
      );

      const transferId = randomUUID();
      const fromAccountId =
        input.direction === 'CONTRIBUTE' ? externalAccountId : goal.accountId;
      const toAccountId =
        input.direction === 'CONTRIBUTE' ? goal.accountId : externalAccountId;
      const description = (
        input.direction === 'CONTRIBUTE'
          ? `Contribution to ${goal.name}`
          : `Withdrawal from ${goal.name}`
      ).slice(0, 200);

      await tx.transfer.create({
        data: {
          id: transferId,
          userId,
          fromAccountId,
          toAccountId,
          amount: input.amount,
          currency: 'VND',
          transferDate: dateOnlyToUtc(input.contributionDate),
          description,
          purpose:
            input.direction === 'CONTRIBUTE' ? 'SAVINGS_CONTRIBUTION' : 'SAVINGS_WITHDRAWAL',
        },
      });
      await tx.savingsContribution.create({
        data: {
          id: contributionId,
          userId,
          goalId,
          transferId,
          direction: input.direction,
          amount: input.amount,
          fromAccountId,
          toAccountId,
          contributionDate: dateOnlyToUtc(input.contributionDate),
          note: input.note ?? null,
          createdAt: now,
        },
      });

      await this.activity.log(tx, {
        userId,
        action: input.direction === 'CONTRIBUTE' ? 'goal.contributed' : 'goal.withdrawn',
        entityType: 'savings_contribution',
        entityId: contributionId,
        summary: `${
          input.direction === 'CONTRIBUTE' ? 'Contributed' : 'Withdrew'
        } ${centsToMoney(amountCents)} ${input.direction === 'CONTRIBUTE' ? 'to' : 'from'} ${goal.name}`,
        metadata: { goalId, transferId },
      });

      const updatedRows = await this.loadGoalContributions(tx, userId, goalId);
      const { map, finalBalance } = this.runningBalances(updatedRows);
      const createdRow = updatedRows.find((row) => row.id === contributionId);
      if (!createdRow) throw notFound();
      const contribution = this.contributionDto(
        createdRow,
        map.get(contributionId) ?? 0n,
      );

      const warnings: TransactionWarningDto[] = [];
      const projected = await this.balances.balanceCentsForAccount(
        userId,
        externalAccount,
        tx,
      );
      if (projected < 0n) {
        warnings.push({
          code: 'ACCOUNT_NEGATIVE',
          message: `This ${input.direction === 'CONTRIBUTE' ? 'contribution' : 'withdrawal'} makes ${externalAccount.name} negative.`,
          projectedBalance: centsToMoney(projected),
        });
      }

      return {
        contribution,
        goal: this.goalSummary(goal, finalBalance),
        ...(warnings.length > 0 ? { warnings } : {}),
      };
    });
  }

  async listContributions(
    userId: string,
    goalId: string,
    query: ContributionListQuery,
  ): Promise<ContributionListResponse> {
    const goal = await this.prisma.savingsGoal.findFirst({
      where: { id: goalId, userId, deletedAt: null },
      select: { id: true },
    });
    if (!goal) throw notFound();
    const rows = await this.loadGoalContributions(this.prisma, userId, goalId);
    const { map } = this.runningBalances(rows);
    const filtered = this.chronological(rows)
      .reverse()
      .filter((row) => {
        if (query.direction && row.direction !== query.direction) return false;
        const date = formatDateOnly(row.contributionDate) ?? '';
        if (query.from && date < query.from) return false;
        if (query.to && date > query.to) return false;
        return true;
      });
    const total = filtered.length;
    const start = (query.page - 1) * query.pageSize;
    const pageRows = filtered.slice(start, start + query.pageSize);
    return {
      data: pageRows.map((row) => this.contributionDto(row, map.get(row.id) ?? 0n)),
      meta: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.ceil(total / query.pageSize),
      },
    };
  }

  private async lockGoalForContribution(
    tx: Prisma.TransactionClient,
    userId: string,
    goalId: string,
  ): Promise<GoalRow> {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM savings_goals
      WHERE id = ${goalId}::uuid AND user_id = ${userId}::uuid AND deleted_at IS NULL
      FOR UPDATE
    `;
    if (locked.length === 0) throw notFound();
    const goal = await tx.savingsGoal.findFirst({
      where: { id: goalId, userId, deletedAt: null },
      include: goalInclude,
    });
    if (!goal) throw notFound();
    return goal;
  }

  async updateContribution(
    userId: string,
    id: string,
    input: UpdateContributionInput,
  ): Promise<ContributionMutationResponse> {
    const initial = await this.prisma.savingsContribution.findFirst({
      where: { id, userId, deletedAt: null },
      select: { id: true, goalId: true, direction: true },
    });
    if (!initial) throw notFound();
    if (initial.direction === 'CONTRIBUTE' && input.toAccountId !== undefined) {
      throw validationError('toAccountId', 'toAccountId is not allowed for contributions.');
    }
    if (initial.direction === 'WITHDRAW' && input.fromAccountId !== undefined) {
      throw validationError('fromAccountId', 'fromAccountId is not allowed for withdrawals.');
    }

    return this.prisma.$transaction(async (tx) => {
      const goal = await this.lockGoalForContribution(tx, userId, initial.goalId);
      const existing = await tx.savingsContribution.findFirst({
        where: { id, userId, goalId: goal.id, deletedAt: null },
        include: contributionInclude,
      });
      if (!existing) throw notFound();

      let nextFromAccountId = existing.fromAccountId;
      let nextToAccountId = existing.toAccountId;
      if (input.fromAccountId !== undefined) {
        const account = await this.validateExternalAccount(
          tx,
          userId,
          input.fromAccountId,
          goal.accountId,
          'fromAccountId',
        );
        nextFromAccountId = account.id;
      }
      if (input.toAccountId !== undefined) {
        const account = await this.validateExternalAccount(
          tx,
          userId,
          input.toAccountId,
          goal.accountId,
          'toAccountId',
        );
        nextToAccountId = account.id;
      }

      const nextAmount = input.amount ?? centsToMoney(toCents(existing.amount));
      const nextDate = input.contributionDate ?? formatDateOnly(existing.contributionDate) ?? '';
      const rows = await this.loadGoalContributions(tx, userId, goal.id);
      const timeline: TimelineEntry[] = rows.map((row) => {
        if (row.id !== id) {
          return {
            id: row.id,
            direction: row.direction,
            amountCents: toCents(row.amount),
            date: formatDateOnly(row.contributionDate) ?? '',
            createdAt: row.createdAt,
          };
        }
        return {
          id: row.id,
          direction: row.direction,
          amountCents: toCents(nextAmount),
          date: nextDate,
          createdAt: row.createdAt,
        };
      });
      this.checkTimeline(
        timeline,
        API_ERROR_CODES.GOAL_BALANCE_CONFLICT,
        'The change would make the goal balance negative at some point in time.',
      );

      await tx.transfer.update({
        where: { id: existing.transferId, userId },
        data: {
          amount: nextAmount,
          transferDate: dateOnlyToUtc(nextDate),
          fromAccountId: nextFromAccountId,
          toAccountId: nextToAccountId,
        },
      });
      await tx.savingsContribution.update({
        where: { id, userId },
        data: {
          amount: nextAmount,
          contributionDate: dateOnlyToUtc(nextDate),
          ...(input.note !== undefined ? { note: input.note } : {}),
          fromAccountId: nextFromAccountId,
          toAccountId: nextToAccountId,
        },
      });
      await this.activity.log(tx, {
        userId,
        action: 'goal.contribution_updated',
        entityType: 'savings_contribution',
        entityId: id,
        summary: `Updated ${existing.direction === 'CONTRIBUTE' ? 'contribution to' : 'withdrawal from'} ${goal.name}`,
        metadata: { goalId: goal.id, transferId: existing.transferId },
      });

      const updatedRows = await this.loadGoalContributions(tx, userId, goal.id);
      const { map, finalBalance } = this.runningBalances(updatedRows);
      const updated = updatedRows.find((row) => row.id === id);
      if (!updated) throw notFound();
      return {
        contribution: this.contributionDto(updated, map.get(id) ?? 0n),
        goal: this.goalSummary(goal, finalBalance),
      };
    });
  }

  async removeContribution(userId: string, id: string): Promise<void> {
    const initial = await this.prisma.savingsContribution.findFirst({
      where: { id, userId, deletedAt: null },
      select: { id: true, goalId: true, transferId: true, direction: true },
    });
    if (!initial) throw notFound();

    await this.prisma.$transaction(async (tx) => {
      const goal = await this.lockGoalForContribution(tx, userId, initial.goalId);
      const existing = await tx.savingsContribution.findFirst({
        where: { id, userId, goalId: goal.id, deletedAt: null },
      });
      if (!existing) throw notFound();
      const rows = await this.loadGoalContributions(tx, userId, goal.id);
      const remaining = rows.filter((row) => row.id !== id);
      this.checkTimeline(
        this.timelineOf(remaining),
        API_ERROR_CODES.GOAL_BALANCE_CONFLICT,
        'Deleting this row would make the goal balance negative at some point in time.',
      );
      const now = new Date();
      await tx.savingsContribution.update({
        where: { id, userId },
        data: { deletedAt: now },
      });
      await tx.transfer.update({
        where: { id: existing.transferId, userId },
        data: { deletedAt: now },
      });
      await this.activity.log(tx, {
        userId,
        action: 'goal.contribution_deleted',
        entityType: 'savings_contribution',
        entityId: id,
        summary: `Deleted ${existing.direction === 'CONTRIBUTE' ? 'contribution to' : 'withdrawal from'} ${goal.name}`,
        metadata: { goalId: goal.id, transferId: existing.transferId },
      });
    });
  }
}
