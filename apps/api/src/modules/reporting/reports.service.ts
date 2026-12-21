import { Injectable } from '@nestjs/common';
import type {
  AnnualPeriodQuery,
  AnnualReportDto,
  MonthlyReportDto,
  PeriodQuery,
} from '@finmate/contracts';
import { monthDateBounds, todayInTimeZone } from '../../common/date';
import type { CategoryBreakdownRow, LedgerSummary } from '../../common/ledger-metrics.service';
import { LedgerMetricsService } from '../../common/ledger-metrics.service';
import { centsToMoney, percentOneDecimal, toCents } from '../../common/money';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AnnualGoalsService } from '../annual-goals/annual-goals.service';
import { BudgetsService } from '../budgets/budgets.service';
import { SavingsGoalsService } from '../savings-goals/savings-goals.service';
import { ReportingMetricsService } from './reporting-metrics.service';
import {
  budgetRowTotals,
  monthBoundsDateOnly,
  sortBudgetRows,
  toBudgetRow,
} from './reporting.helpers';

type ReportCategoryRow = MonthlyReportDto['categories'][number];

function emptySummary(): LedgerSummary {
  return {
    income: 0n,
    grossExpenses: 0n,
    refunds: 0n,
    netExpenses: 0n,
    netCashFlow: 0n,
    transactionCount: 0,
  };
}

function buildCategories(rows: CategoryBreakdownRow[]): ReportCategoryRow[] {
  const sorted = [...rows].sort((a, b) => {
    if (a.netExpenses !== b.netExpenses) return b.netExpenses > a.netExpenses ? 1 : -1;
    const byName = a.category.name.localeCompare(b.category.name);
    return byName !== 0 ? byName : a.category.id.localeCompare(b.category.id);
  });
  let positiveTotal = 0n;
  for (const row of sorted) {
    if (row.netExpenses > 0n) positiveTotal += row.netExpenses;
  }
  return sorted.map((row) => ({
    category: row.category,
    grossExpenses: centsToMoney(row.grossExpenses),
    refunds: centsToMoney(row.refunds),
    netExpenses: centsToMoney(row.netExpenses),
    sharePercent:
      row.netExpenses > 0n ? percentOneDecimal(row.netExpenses, positiveTotal) : null,
  }));
}

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerMetricsService,
    private readonly budgets: BudgetsService,
    private readonly annualGoals: AnnualGoalsService,
    private readonly savingsGoals: SavingsGoalsService,
    private readonly metrics: ReportingMetricsService,
  ) {}

  async monthly(userId: string, query: PeriodQuery): Promise<MonthlyReportDto> {
    const { year, month } = query;
    const bounds = monthDateBounds(year, month);
    const period = monthBoundsDateOnly(year, month);
    const [summary, categoryRows, budgetList, plannedSavings] = await Promise.all([
      this.ledger.summary(userId, bounds.from, bounds.to),
      this.ledger.categoryBreakdown(userId, bounds.from, bounds.to),
      this.budgets.list(userId, { year, month }),
      this.metrics.plannedSavingsForMonth(userId, year, month),
    ]);

    const budgets = sortBudgetRows(budgetList.data.map(toBudgetRow));
    const budgetTotals = budgets[0] ? budgetRowTotals(budgets[0]) : null;
    const budgetActual = budgetTotals ? toCents(budgetTotals.actual) : 0n;
    const unbudgetedNetExpenses =
      summary.netExpenses - budgetActual;

    return {
      period: { year, month, from: period.from, to: period.to },
      currency: 'VND',
      summary: {
        income: centsToMoney(summary.income),
        grossExpenses: centsToMoney(summary.grossExpenses),
        refunds: centsToMoney(summary.refunds),
        netExpenses: centsToMoney(summary.netExpenses),
        netCashFlow: centsToMoney(summary.netCashFlow),
        actualSavings: centsToMoney(summary.netCashFlow),
        plannedSavings: centsToMoney(plannedSavings),
        savingsVariance: centsToMoney(summary.netCashFlow - plannedSavings),
        transactionCount: summary.transactionCount,
      },
      unbudgetedNetExpenses: centsToMoney(unbudgetedNetExpenses),
      budgetTotals,
      budgets,
      categories: buildCategories(categoryRows),
    };
  }

  async annual(
    userId: string,
    query: AnnualPeriodQuery,
    now = new Date(),
  ): Promise<AnnualReportDto> {
    const { year } = query;
    const timeZone = await this.metrics.timezoneFor(userId);
    const today = todayInTimeZone(timeZone, now);
    const currentYear = Number(today.slice(0, 4));
    const currentMonth = Number(today.slice(5, 7));
    const activeMonthCount = year < currentYear ? 12 : year === currentYear ? currentMonth : 0;

    const monthSummariesPromise = Promise.all(
      Array.from({ length: 12 }, (_, index) => {
        const month = index + 1;
        if (month > activeMonthCount) return Promise.resolve(emptySummary());
        const bounds = monthDateBounds(year, month);
        return this.ledger.summary(userId, bounds.from, bounds.to);
      }),
    );

    const budgetMonthsPromise = this.prisma.budget.findMany({
      where: { userId, year, deletedAt: null },
      select: { month: true },
    });

    let categoriesPromise: Promise<CategoryBreakdownRow[]>;
    if (activeMonthCount === 0) {
      categoriesPromise = Promise.resolve([]);
    } else {
      const from = new Date(Date.UTC(year, 0, 1));
      const to =
        activeMonthCount === 12
          ? new Date(Date.UTC(year + 1, 0, 1))
          : monthDateBounds(year, activeMonthCount).to;
      categoriesPromise = this.ledger.categoryBreakdown(userId, from, to);
    }

    const [
      monthSummaries,
      categoryRows,
      plannedByMonth,
      annualSavingsTarget,
      progressActualSavings,
      annualGoalList,
      savingsGoalList,
      budgetMonths,
    ] = await Promise.all([
      monthSummariesPromise,
      categoriesPromise,
      this.metrics.plannedSavingsByMonth(userId, year),
      this.metrics.annualSavingsTarget(userId, year),
      this.ledger.annualSavingsCents(userId, year, timeZone, now),
      this.annualGoals.list(userId, { year }),
      this.savingsGoals.list(userId, {}),
      budgetMonthsPromise,
    ]);

    const existingBudgetMonths = new Set(budgetMonths.map((row) => row.month));
    const budgetLists = await Promise.all(
      Array.from({ length: 12 }, (_, index) => {
        const month = index + 1;
        if (!existingBudgetMonths.has(month)) return Promise.resolve(null);
        return this.budgets.list(userId, { year, month });
      }),
    );

    let totalIncome = 0n;
    let totalGrossExpenses = 0n;
    let totalRefunds = 0n;
    let totalNetExpenses = 0n;
    let totalNetCashFlow = 0n;
    let totalTransactionCount = 0;
    let totalPlannedSavings = 0n;
    let totalBudgetActual = 0n;
    let bestMonth: AnnualReportDto['bestMonth'] = null;
    let worstMonth: AnnualReportDto['worstMonth'] = null;
    let bestNet: bigint | null = null;
    let worstNet: bigint | null = null;

    const monthly: AnnualReportDto['monthly'] = [];
    for (let index = 0; index < 12; index += 1) {
      const month = index + 1;
      const summary = monthSummaries[index] ?? emptySummary();
      const plannedSavings = plannedByMonth[index] ?? 0n;
      const budget = budgetLists[index]?.data[0] ?? null;
      const budgetPlanned = budget ? toCents(budget.totals.planned) : 0n;
      const budgetActual = budget ? toCents(budget.totals.actual) : 0n;

      monthly.push({
        month,
        income: centsToMoney(summary.income),
        grossExpenses: centsToMoney(summary.grossExpenses),
        refunds: centsToMoney(summary.refunds),
        netExpenses: centsToMoney(summary.netExpenses),
        netCashFlow: centsToMoney(summary.netCashFlow),
        actualSavings: centsToMoney(summary.netCashFlow),
        plannedSavings: centsToMoney(plannedSavings),
        budgetPlanned: centsToMoney(budgetPlanned),
        budgetActual: centsToMoney(budgetActual),
      });

      totalIncome += summary.income;
      totalGrossExpenses += summary.grossExpenses;
      totalRefunds += summary.refunds;
      totalNetExpenses += summary.netExpenses;
      totalNetCashFlow += summary.netCashFlow;
      totalTransactionCount += summary.transactionCount;
      totalPlannedSavings += plannedSavings;
      totalBudgetActual += budgetActual;

      const hasActivity =
        summary.income + summary.grossExpenses + summary.refunds > 0n;
      if (hasActivity) {
        if (bestNet === null || summary.netCashFlow > bestNet) {
          bestNet = summary.netCashFlow;
          bestMonth = { month, netCashFlow: centsToMoney(summary.netCashFlow) };
        }
        if (worstNet === null || summary.netCashFlow < worstNet) {
          worstNet = summary.netCashFlow;
          worstMonth = { month, netCashFlow: centsToMoney(summary.netCashFlow) };
        }
      }
    }

    const periodFrom = `${year.toString().padStart(4, '0')}-01-01`;
    const periodTo = `${year.toString().padStart(4, '0')}-12-31`;
    const actualSavings = totalNetCashFlow;

    return {
      period: { year, from: periodFrom, to: periodTo },
      currency: 'VND',
      summary: {
        income: centsToMoney(totalIncome),
        grossExpenses: centsToMoney(totalGrossExpenses),
        refunds: centsToMoney(totalRefunds),
        netExpenses: centsToMoney(totalNetExpenses),
        netCashFlow: centsToMoney(totalNetCashFlow),
        actualSavings: centsToMoney(actualSavings),
        plannedSavings: centsToMoney(totalPlannedSavings),
        savingsVariance: centsToMoney(actualSavings - totalPlannedSavings),
        annualSavingsTarget: centsToMoney(annualSavingsTarget),
        annualSavingsProgressPercent:
          annualSavingsTarget > 0n
            ? percentOneDecimal(progressActualSavings, annualSavingsTarget)
            : null,
        targetVariance:
          annualSavingsTarget > 0n ? centsToMoney(actualSavings - annualSavingsTarget) : null,
        transactionCount: totalTransactionCount,
      },
      monthly,
      categories: buildCategories(categoryRows),
      unbudgetedNetExpenses: centsToMoney(totalNetExpenses - totalBudgetActual),
      bestMonth,
      worstMonth,
      annualGoals: annualGoalList.data,
      savingsGoals: savingsGoalList.data,
    };
  }
}
