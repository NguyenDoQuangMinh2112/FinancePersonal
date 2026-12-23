import { Injectable, Optional } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import {
  API_ERROR_CODES,
  type BudgetDto,
  type BudgetItemInput,
  type BudgetListResponse,
  type BudgetMonthSummaryDto,
  type BudgetQuery,
  type BudgetStatus,
  type BudgetTotalsDto,
  type CreateBudgetInput,
  type UpdateBudgetInput,
} from '@finmate/contracts';
import { ActivityService } from '../../common/activity.service';
import { conflict, notFound, unprocessable, validationError } from '../../common/api-error';
import { monthDateBounds } from '../../common/date';
import { centsToMoney, percentOneDecimal, toCents } from '../../common/money';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { NotificationEngineService } from '../notifications/notification-engine.service';

export function budgetStatus(planned: bigint, actual: bigint): BudgetStatus {
  if (planned <= 0n) return 'OK';
  // Status thresholds use the exact percentage (not rounded display value):
  // OK < 80%, WARNING 80–100%, OVER > 100%.
  const scaled = actual * 100n;
  if (scaled < planned * 80n) return 'OK';
  if (scaled <= planned * 100n) return 'WARNING';
  return 'OVER';
}

export function buildTotals(planned: bigint, actual: bigint): BudgetTotalsDto {
  return {
    planned: centsToMoney(planned),
    actual: centsToMoney(actual),
    remaining: centsToMoney(planned - actual),
    utilizationPercent: percentOneDecimal(actual, planned),
    status: budgetStatus(planned, actual),
  };
}

export type BudgetCategorySummary = {
  id: string;
  name: string;
  icon: string | null;
  color: string | null;
};

@Injectable()
export class BudgetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    @Optional() private readonly notifications?: NotificationEngineService,
  ) {}

  /** Net expense per EXPENSE category (gross EXPENSE minus REFUND) in a month. */
  async netExpensesByCategory(
    userId: string,
    year: number,
    month: number,
  ): Promise<Map<string, bigint>> {
    const { from, to } = monthDateBounds(year, month);
    const rows = await this.prisma.transaction.groupBy({
      by: ['categoryId', 'type'],
      where: {
        userId,
        deletedAt: null,
        transactionDate: { gte: from, lt: to },
        category: { kind: 'EXPENSE' },
      },
      _sum: { amount: true },
    });
    const map = new Map<string, bigint>();
    for (const row of rows) {
      const cents = toCents(row._sum.amount);
      const delta = row.type === 'REFUND' ? -cents : cents;
      map.set(row.categoryId, (map.get(row.categoryId) ?? 0n) + delta);
    }
    return map;
  }

  private async buildDto(budgetId: string, userId: string): Promise<BudgetDto | null> {
    const budget = await this.prisma.budget.findFirst({
      where: { id: budgetId, userId, deletedAt: null },
      include: {
        items: {
          include: { category: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!budget) return null;
    const actuals = await this.netExpensesByCategory(userId, budget.year, budget.month);
    let totalPlanned = 0n;
    let totalActual = 0n;
    const items = budget.items
      .map((item) => {
        const planned = toCents(item.plannedAmount);
        const actual = actuals.get(item.categoryId) ?? 0n;
        totalPlanned += planned;
        totalActual += actual;
        return {
          id: item.id,
          category: {
            id: item.category.id,
            name: item.category.name,
            icon: item.category.icon,
            color: item.category.color,
          },
          plannedAmount: centsToMoney(planned),
          actualAmount: centsToMoney(actual),
          remaining: centsToMoney(planned - actual),
          utilizationPercent: percentOneDecimal(actual, planned),
          status: budgetStatus(planned, actual),
        };
      })
      .sort((a, b) => {
        const aPct = a.utilizationPercent === null ? 0 : Number(a.utilizationPercent);
        const bPct = b.utilizationPercent === null ? 0 : Number(b.utilizationPercent);
        return bPct - aPct;
      });
    return {
      id: budget.id,
      year: budget.year,
      month: budget.month,
      currency: 'VND',
      notes: budget.notes,
      items,
      totals: buildTotals(totalPlanned, totalActual),
      createdAt: budget.createdAt.toISOString(),
      updatedAt: budget.updatedAt.toISOString(),
    };
  }

  async getMonthSummary(
    userId: string,
    year: number,
    month: number,
  ): Promise<BudgetMonthSummaryDto | null> {
    const budget = await this.prisma.budget.findFirst({
      where: { userId, year, month, deletedAt: null },
      include: { items: true },
    });
    if (!budget) return null;
    const dto = await this.buildDto(budget.id, userId);
    if (!dto) return null;
    const actuals = await this.netExpensesByCategory(userId, year, month);
    const budgetedIds = new Set(budget.items.map((item) => item.categoryId));
    let unbudgeted = 0n;
    for (const [categoryId, cents] of actuals) {
      if (!budgetedIds.has(categoryId)) unbudgeted += cents;
    }
    const planned = budget.items.reduce((sum, item) => sum + toCents(item.plannedAmount), 0n);
    const actual = dto.totals.actual === null ? 0n : toCents(dto.totals.actual);
    return {
      ...buildTotals(planned, actual),
      unbudgetedNetExpenses: centsToMoney(unbudgeted),
    };
  }

  async list(userId: string, query: BudgetQuery): Promise<BudgetListResponse> {
    const budget = await this.prisma.budget.findFirst({
      where: { userId, year: query.year, month: query.month, deletedAt: null },
      select: { id: true },
    });
    if (!budget) return { data: [], summary: null };
    const dto = await this.buildDto(budget.id, userId);
    if (!dto) return { data: [], summary: null };
    const summary = await this.getMonthSummary(userId, query.year, query.month);
    return { data: [dto], summary };
  }

  private async validateItems(userId: string, items: BudgetItemInput[]): Promise<void> {
    const ids = items.map((item) => item.categoryId);
    const categories = await this.prisma.category.findMany({
      where: { userId, id: { in: ids } },
    });
    const byId = new Map(categories.map((category) => [category.id, category]));
    for (const item of items) {
      const category = byId.get(item.categoryId);
      if (!category) {
        throw validationError('items.categoryId', 'Category does not exist.');
      }
      if (category.isArchived) {
        throw validationError('items.categoryId', 'Category is archived.');
      }
      if (category.kind !== 'EXPENSE') {
        throw unprocessable(
          API_ERROR_CODES.CATEGORY_KIND_MISMATCH,
          'Budgets can only include EXPENSE categories.',
        );
      }
    }
  }

  async create(userId: string, input: CreateBudgetInput): Promise<BudgetDto> {
    const existing = await this.prisma.budget.findFirst({
      where: { userId, year: input.year, month: input.month, deletedAt: null },
      select: { id: true },
    });
    if (existing) {
      throw conflict(API_ERROR_CODES.BUDGET_EXISTS, 'A budget already exists for this month.', {
        budgetId: existing.id,
      });
    }
    await this.validateItems(userId, input.items);
    const id = randomUUID();
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.budget.create({
          data: {
            id,
            userId,
            year: input.year,
            month: input.month,
            currency: 'VND',
            notes: input.notes ?? null,
            items: {
              create: input.items.map((item) => ({
                id: randomUUID(),
                userId,
                categoryId: item.categoryId,
                plannedAmount: item.plannedAmount,
              })),
            },
          },
        });
        await this.activity.log(tx, {
          userId,
          action: 'budget.created',
          entityType: 'budget',
          entityId: id,
          summary: `Created budget for ${input.year}-${String(input.month).padStart(2, '0')}`,
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw conflict(API_ERROR_CODES.BUDGET_EXISTS, 'A budget already exists for this month.');
      }
      throw error;
    }
    const dto = await this.buildDto(id, userId);
    if (!dto) throw notFound();
    await this.notifications?.evaluateBudgetsForUserMonth(userId, input.year, input.month);
    return dto;
  }

  async get(userId: string, id: string): Promise<BudgetDto> {
    const dto = await this.buildDto(id, userId);
    if (!dto) throw notFound();
    return dto;
  }

  async update(userId: string, id: string, input: UpdateBudgetInput): Promise<BudgetDto> {
    const existing = await this.prisma.budget.findFirst({
      where: { id, userId, deletedAt: null },
    });
    if (!existing) throw notFound();
    if (input.items) await this.validateItems(userId, input.items);
    await this.prisma.$transaction(async (tx) => {
      await tx.budget.update({
        where: { id, userId },
        data: {
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
        },
      });
      if (input.items) {
        await tx.budgetItem.deleteMany({ where: { budgetId: id, userId } });
        await tx.budgetItem.createMany({
          data: input.items.map((item) => ({
            id: randomUUID(),
            userId,
            budgetId: id,
            categoryId: item.categoryId,
            plannedAmount: item.plannedAmount,
          })),
        });
      }
      await this.activity.log(tx, {
        userId,
        action: 'budget.updated',
        entityType: 'budget',
        entityId: id,
        summary: `Updated budget ${existing.year}-${String(existing.month).padStart(2, '0')}`,
      });
    });
    const dto = await this.buildDto(id, userId);
    if (!dto) throw notFound();
    await this.notifications?.evaluateBudgetsForUserMonth(userId, existing.year, existing.month);
    return dto;
  }

  async remove(userId: string, id: string): Promise<void> {
    const existing = await this.prisma.budget.findFirst({
      where: { id, userId, deletedAt: null },
    });
    if (!existing) throw notFound();
    await this.prisma.$transaction(async (tx) => {
      await tx.budget.update({ where: { id, userId }, data: { deletedAt: new Date() } });
      await this.activity.log(tx, {
        userId,
        action: 'budget.deleted',
        entityType: 'budget',
        entityId: id,
        summary: `Deleted budget ${existing.year}-${String(existing.month).padStart(2, '0')}`,
      });
    });
  }
}
