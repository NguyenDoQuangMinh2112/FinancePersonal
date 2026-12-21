import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AccountBalanceService } from './account-balance.service';
import { addDaysToDateOnly, dateOnlyToUtc, todayInTimeZone } from './date';
import { toCents } from './money';
import { PrismaService } from '../infrastructure/prisma/prisma.service';

export interface LedgerSummary {
  income: bigint;
  grossExpenses: bigint;
  refunds: bigint;
  netExpenses: bigint;
  netCashFlow: bigint;
  transactionCount: number;
}

export interface CategoryBreakdownRow {
  category: { id: string; name: string; icon: string | null; color: string | null };
  grossExpenses: bigint;
  refunds: bigint;
  netExpenses: bigint;
}

type DbClient = Pick<Prisma.TransactionClient, 'transaction' | 'savingsContribution'>;

@Injectable()
export class LedgerMetricsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly balances: AccountBalanceService,
  ) {}

  /** Month/period totals from the user's private ledger over `[from, to)`. */
  async summary(
    userId: string,
    from: Date,
    toExclusive: Date,
    db: DbClient = this.prisma,
  ): Promise<LedgerSummary> {
    const rows = await db.transaction.groupBy({
      by: ['type'],
      where: {
        userId,
        deletedAt: null,
        transactionDate: { gte: from, lt: toExclusive },
      },
      _sum: { amount: true },
      _count: { _all: true },
    });
    let income = 0n;
    let grossExpenses = 0n;
    let refunds = 0n;
    let transactionCount = 0;
    for (const row of rows) {
      const cents = toCents(row._sum.amount);
      if (row.type === 'INCOME') income += cents;
      else if (row.type === 'REFUND') refunds += cents;
      else grossExpenses += cents;
      transactionCount += row._count._all;
    }
    const netExpenses = grossExpenses - refunds;
    return {
      income,
      grossExpenses,
      refunds,
      netExpenses,
      netCashFlow: income - netExpenses,
      transactionCount,
    };
  }

  async categoryBreakdown(
    userId: string,
    from: Date,
    toExclusive: Date,
    db: DbClient = this.prisma,
  ): Promise<CategoryBreakdownRow[]> {
    const rows = await db.transaction.groupBy({
      by: ['categoryId', 'type'],
      where: {
        userId,
        deletedAt: null,
        transactionDate: { gte: from, lt: toExclusive },
        category: { kind: 'EXPENSE' },
      },
      _sum: { amount: true },
    });
    const byCategory = new Map<string, { gross: bigint; refunds: bigint }>();
    for (const row of rows) {
      const current = byCategory.get(row.categoryId) ?? { gross: 0n, refunds: 0n };
      const cents = toCents(row._sum.amount);
      if (row.type === 'REFUND') current.refunds += cents;
      else if (row.type === 'EXPENSE') current.gross += cents;
      byCategory.set(row.categoryId, current);
    }
    if (byCategory.size === 0) return [];
    const categoryRows = await db.category.findMany({
      where: { userId, id: { in: [...byCategory.keys()] } },
      select: { id: true, name: true, icon: true, color: true },
    });
    const categoryMap = new Map(categoryRows.map((category) => [category.id, category]));
    const result: CategoryBreakdownRow[] = [];
    for (const [categoryId, values] of byCategory) {
      const category = categoryMap.get(categoryId);
      if (!category) continue;
      const netExpenses = values.gross - values.refunds;
      if (values.gross === 0n && values.refunds === 0n && netExpenses === 0n) continue;
      result.push({ category, grossExpenses: values.gross, refunds: values.refunds, netExpenses });
    }
    return result;
  }

  /**
   * F12 actual savings for one calendar year: full year for past years, Jan 1 → today
   * for the current year, zero for future years.
   */
  async annualSavingsCents(
    userId: string,
    year: number,
    timeZone: string,
    now = new Date(),
    db: DbClient = this.prisma,
  ): Promise<bigint> {
    const today = todayInTimeZone(timeZone, now);
    const currentYear = Number(today.slice(0, 4));
    if (year > currentYear) return 0n;
    const from = dateOnlyToUtc(`${String(year).padStart(4, '0')}-01-01`);
    const to = dateOnlyToUtc(`${String(year + 1).padStart(4, '0')}-01-01`);
    if (year === currentYear) {
      const end = dateOnlyToUtc(addDaysToDateOnly(today, 1));
      const summary = await this.summary(userId, from, end, db);
      return summary.netCashFlow;
    }
    const summary = await this.summary(userId, from, to, db);
    return summary.netCashFlow;
  }

  /** Current balance (cents) for each savings goal: CONTRIBUTE − WITHDRAW. */
  async savingsBalancesCents(
    userId: string,
    goalIds?: string[],
    db: DbClient = this.prisma,
  ): Promise<Map<string, bigint>> {
    const rows = await db.savingsContribution.groupBy({
      by: ['goalId', 'direction'],
      where: {
        userId,
        deletedAt: null,
        ...(goalIds ? { goalId: { in: goalIds } } : {}),
      },
      _sum: { amount: true },
    });
    const map = new Map<string, bigint>();
    for (const row of rows) {
      const cents = toCents(row._sum.amount);
      const delta = row.direction === 'WITHDRAW' ? -cents : cents;
      map.set(row.goalId, (map.get(row.goalId) ?? 0n) + delta);
    }
    return map;
  }

  /** Net contributions per goal inside an inclusive date range. */
  async contributionsInRangeCents(
    userId: string,
    goalIds: string[],
    fromDate: string,
    toDate: string,
    db: DbClient = this.prisma,
  ): Promise<Map<string, bigint>> {
    if (goalIds.length === 0) return new Map();
    const rows = await db.savingsContribution.findMany({
      where: {
        userId,
        deletedAt: null,
        goalId: { in: goalIds },
        contributionDate: { gte: dateOnlyToUtc(fromDate), lte: dateOnlyToUtc(toDate) },
      },
      select: { goalId: true, direction: true, amount: true },
    });
    const map = new Map<string, bigint>();
    for (const row of rows) {
      const cents = toCents(row.amount);
      const delta = row.direction === 'WITHDRAW' ? -cents : cents;
      map.set(row.goalId, (map.get(row.goalId) ?? 0n) + delta);
    }
    return map;
  }

  /** Liquid balances (non-archived, non-SAVINGS accounts) in cents. */
  async liquidBalancesCents(userId: string): Promise<bigint> {
    const { AccountBalanceService } = await import('./account-balance.service');
    void AccountBalanceService;
    const accounts = await this.prisma.account.findMany({
      where: { userId, isArchived: false, type: { not: 'SAVINGS' } },
    });
    const movements = await this.movementsForAccounts(userId, accounts.map((account) => account.id));
    let total = 0n;
    for (const account of accounts) {
      const movement = movements.get(account.id);
      const delta = movement
        ? movement.income + movement.refunds - movement.expenses + movement.transfersIn - movement.transfersOut
        : 0n;
      total += toCents(account.openingBalance) + delta;
    }
    return total;
  }

  private async movementsForAccounts(userId: string, accountIds: string[]) {
    const map = new Map<
      string,
      { income: bigint; refunds: bigint; expenses: bigint; transfersIn: bigint; transfersOut: bigint }
    >();
    if (accountIds.length === 0) return map;
    const ensure = (id: string) => {
      let current = map.get(id);
      if (!current) {
        current = { income: 0n, refunds: 0n, expenses: 0n, transfersIn: 0n, transfersOut: 0n };
        map.set(id, current);
      }
      return current;
    };
    for (const id of accountIds) ensure(id);
    const [transactions, out, incoming] = await Promise.all([
      this.prisma.transaction.groupBy({
        by: ['accountId', 'type'],
        where: { userId, deletedAt: null, accountId: { in: accountIds } },
        _sum: { amount: true },
      }),
      this.prisma.transfer.groupBy({
        by: ['fromAccountId'],
        where: { userId, deletedAt: null, fromAccountId: { in: accountIds } },
        _sum: { amount: true },
      }),
      this.prisma.transfer.groupBy({
        by: ['toAccountId'],
        where: { userId, deletedAt: null, toAccountId: { in: accountIds } },
        _sum: { amount: true },
      }),
    ]);
    for (const row of transactions) {
      const current = ensure(row.accountId);
      const cents = toCents(row._sum.amount);
      if (row.type === 'INCOME') current.income += cents;
      else if (row.type === 'REFUND') current.refunds += cents;
      else current.expenses += cents;
    }
    for (const row of out) {
      ensure(row.fromAccountId).transfersOut += toCents(row._sum.amount);
    }
    for (const row of incoming) {
      ensure(row.toAccountId).transfersIn += toCents(row._sum.amount);
    }
    return map;
  }
}
