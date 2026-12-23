import { Injectable } from '@nestjs/common';
import type {
  DashboardAlertDto,
  DashboardAnnualSavingsDto,
  DashboardBudgetKpiDto,
  DashboardDto,
  DashboardUpcomingEventDto,
  DashboardUpcomingShoppingDto,
  ForecastSimulateInput,
  PeriodQuery,
  SafeToSpendDto,
} from '@finmate/contracts';
import {
  AccountBalanceService,
  balanceOfAccount,
  emptyMovements,
} from '../../common/account-balance.service';
import {
  addDaysToDateOnly,
  dateOnlyToUtc,
  formatDateOnly,
  monthBoundsInTimeZone,
  monthDateBounds,
  todayInTimeZone,
  zonedToUtc,
} from '../../common/date';
import { addMonthsToMonthKey } from '../../common/finance';
import { LedgerMetricsService } from '../../common/ledger-metrics.service';
import { centsToMoney, decimalToMoney, percentOneDecimal, toCents } from '../../common/money';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { ActivityFeedService } from '../activity/activity.service';
import { formatDateVi, formatTimestampVi, formatVndMoney } from '../ai/tools/format';
import { AnnualGoalsService } from '../annual-goals/annual-goals.service';
import { BudgetsService } from '../budgets/budgets.service';
import { ForecastService } from './forecast.service';
import {
  dayOfYear,
  monthBoundsDateOnly,
  monthKey,
  sortBudgetRows,
  toBudgetRow,
} from './reporting.helpers';
import { ReportingMetricsService } from './reporting-metrics.service';

const DEFAULT_FORECAST_INPUT: ForecastSimulateInput = {
  horizonMonths: 12,
  baselineMode: 'TRAILING_3_MONTHS',
  includePlannedShopping: true,
  includePlannedEvents: true,
  safetyBuffer: '0.00',
  adjustments: [],
};

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerMetricsService,
    private readonly balances: AccountBalanceService,
    private readonly budgets: BudgetsService,
    private readonly activityFeed: ActivityFeedService,
    private readonly annualGoals: AnnualGoalsService,
    private readonly forecast: ForecastService,
    private readonly metrics: ReportingMetricsService,
  ) {}

  async get(userId: string, query: PeriodQuery, now = new Date()): Promise<DashboardDto> {
    const timeZone = await this.metrics.timezoneFor(userId);
    const today = todayInTimeZone(timeZone, now);
    const currentYear = Number(today.slice(0, 4));
    const currentMonth = Number(today.slice(5, 7));
    const currentDay = Number(today.slice(8, 10));
    const isCurrentMonth = query.year === currentYear && query.month === currentMonth;

    const selectedBounds = monthDateBounds(query.year, query.month);
    const [monthSummaries, categoryRows, budgetList] = await Promise.all([
      Promise.all(
        Array.from({ length: 12 }, (_, index) => {
          const bounds = monthDateBounds(query.year, index + 1);
          return this.ledger.summary(userId, bounds.from, bounds.to);
        }),
      ),
      this.ledger.categoryBreakdown(userId, selectedBounds.from, selectedBounds.to),
      this.budgets.list(userId, { year: query.year, month: query.month }),
    ]);
    const selectedSummary = monthSummaries[query.month - 1]!;

    const budgetRows = sortBudgetRows(budgetList.data.map(toBudgetRow));
    const firstBudgetRow = budgetRows[0];
    const budgetKpi: DashboardBudgetKpiDto | null = firstBudgetRow
      ? {
          planned: firstBudgetRow.planned,
          actual: firstBudgetRow.actual,
          remaining: firstBudgetRow.remaining,
          utilizationPercent: firstBudgetRow.utilizationPercent,
          status: firstBudgetRow.status,
        }
      : null;

    const savingsGoals = await this.prisma.savingsGoal.findMany({
      where: {
        userId,
        deletedAt: null,
        status: { in: ['ACTIVE', 'ACHIEVED', 'PAUSED'] },
      },
      select: { id: true },
    });
    let savingsGoalBalance = 0n;
    if (savingsGoals.length > 0) {
      const balances = await this.ledger.savingsBalancesCents(
        userId,
        savingsGoals.map((goal) => goal.id),
      );
      for (const goal of savingsGoals) {
        savingsGoalBalance += balances.get(goal.id) ?? 0n;
      }
    }

    let safeToSpend: SafeToSpendDto | null = null;
    if (isCurrentMonth) {
      const [liquidBalances, plannedOutflows] = await Promise.all([
        this.ledger.liquidBalancesCents(userId),
        this.plannedOutflowsRemainingThisMonth(userId, timeZone, today, currentYear, currentMonth),
      ]);
      const remainingBudget = budgetKpi ? toCents(budgetKpi.remaining) : null;
      const cashAvailable = liquidBalances - plannedOutflows;
      let amount =
        remainingBudget !== null && remainingBudget < cashAvailable
          ? remainingBudget
          : cashAvailable;
      if (amount < 0n) amount = 0n;
      safeToSpend = {
        amount: centsToMoney(amount),
        inputs: {
          remainingBudget: remainingBudget === null ? null : centsToMoney(remainingBudget),
          liquidBalances: centsToMoney(liquidBalances),
          plannedOutflowsRemainingThisMonth: centsToMoney(plannedOutflows),
        },
      };
    }

    const [actualSavings, target] = await Promise.all([
      this.ledger.annualSavingsCents(userId, query.year, timeZone, now),
      this.metrics.annualSavingsTarget(userId, query.year),
    ]);
    const annualSavings = await this.buildAnnualSavings(
      userId,
      query.year,
      currentYear,
      actualSavings,
      target,
      now,
    );
    const currentYearActualSavings =
      query.year === currentYear
        ? actualSavings
        : await this.ledger.annualSavingsCents(userId, currentYear, timeZone, now);

    const currentMonthBudget = isCurrentMonth
      ? (budgetList.data[0] ?? null)
      : ((await this.budgets.list(userId, { year: currentYear, month: currentMonth })).data[0] ??
        null);

    const [upcomingEvents, upcomingShopping, recentActivity, alerts] = await Promise.all([
      this.loadUpcomingEvents(userId, now),
      this.loadUpcomingShopping(userId),
      this.activityFeed.list(userId, { limit: 10 }),
      this.buildAlerts(
        userId,
        timeZone,
        today,
        currentYear,
        currentMonth,
        currentDay,
        now,
        currentMonthBudget,
        currentYearActualSavings,
      ),
    ]);

    const positiveRows = categoryRows
      .filter((row) => row.netExpenses > 0n)
      .sort((a, b) => {
        if (a.netExpenses !== b.netExpenses) return b.netExpenses > a.netExpenses ? 1 : -1;
        const byName = a.category.name.localeCompare(b.category.name);
        return byName !== 0 ? byName : a.category.id.localeCompare(b.category.id);
      });
    const positiveTotal = positiveRows.reduce((sum, row) => sum + row.netExpenses, 0n);
    const spendingByCategory = positiveRows.map((row) => ({
      category: row.category,
      netAmount: centsToMoney(row.netExpenses),
      sharePercent: percentOneDecimal(row.netExpenses, positiveTotal) ?? '0.0',
    }));
    const netRefundCategories = categoryRows
      .filter((row) => row.netExpenses < 0n)
      .sort((a, b) => {
        if (a.netExpenses !== b.netExpenses) return a.netExpenses < b.netExpenses ? -1 : 1;
        const byName = a.category.name.localeCompare(b.category.name);
        return byName !== 0 ? byName : a.category.id.localeCompare(b.category.id);
      })
      .map((row) => ({
        category: row.category,
        netAmount: centsToMoney(row.netExpenses),
      }));

    return {
      period: { year: query.year, month: query.month },
      currency: 'VND',
      generatedAt: now.toISOString(),
      kpis: {
        income: centsToMoney(selectedSummary.income),
        grossExpenses: centsToMoney(selectedSummary.grossExpenses),
        refunds: centsToMoney(selectedSummary.refunds),
        netExpenses: centsToMoney(selectedSummary.netExpenses),
        netCashFlow: centsToMoney(selectedSummary.netCashFlow),
        actualSavings: centsToMoney(selectedSummary.netCashFlow),
        savingsGoalBalance: centsToMoney(savingsGoalBalance),
        budget: budgetKpi,
        safeToSpend,
        annualSavings,
      },
      incomeVsExpenses: monthSummaries.map((summary, index) => ({
        month: index + 1,
        income: centsToMoney(summary.income),
        netExpenses: centsToMoney(summary.netExpenses),
      })),
      spendingByCategory,
      netRefundCategories,
      budgets: budgetRows,
      upcomingEvents,
      upcomingShopping,
      alerts,
      recentActivity: recentActivity.data,
    };
  }

  private async buildAnnualSavings(
    userId: string,
    year: number,
    currentYear: number,
    actualSavings: bigint,
    target: bigint,
    now: Date,
  ): Promise<DashboardAnnualSavingsDto> {
    let projectedYearEndSavings: string | null = null;
    let projectedAttainmentPercent: string | null = null;

    if (year < currentYear) {
      projectedYearEndSavings = centsToMoney(actualSavings);
      projectedAttainmentPercent = target > 0n ? percentOneDecimal(actualSavings, target) : null;
    } else if (year === currentYear || year === currentYear + 1) {
      const forecast = await this.forecast.simulate(userId, DEFAULT_FORECAST_INPUT, now);
      const firstMonthKey = forecast.horizon.startMonth;
      const lastMonthKey = addMonthsToMonthKey(firstMonthKey, forecast.horizon.horizonMonths - 1);
      const yearPrefix = `${year}-`;
      const yearMonths = forecast.months.filter((month) => month.month.startsWith(yearPrefix));
      let projected: bigint | null = null;
      if (year === currentYear) {
        if (lastMonthKey >= `${year}-12`) {
          let horizonNet = 0n;
          for (const month of yearMonths) horizonNet += toCents(month.netCashFlow);
          projected = actualSavings + horizonNet;
        }
      } else if (
        firstMonthKey <= `${year}-01` &&
        lastMonthKey >= `${year}-12` &&
        yearMonths.length === 12
      ) {
        let horizonNet = 0n;
        for (const month of yearMonths) horizonNet += toCents(month.netCashFlow);
        projected = horizonNet;
      }
      if (projected !== null) {
        projectedYearEndSavings = centsToMoney(projected);
        projectedAttainmentPercent = target > 0n ? percentOneDecimal(projected, target) : null;
      }
    }

    return {
      year,
      actualSavings: centsToMoney(actualSavings),
      target: centsToMoney(target),
      progressPercent: target > 0n ? percentOneDecimal(actualSavings, target) : null,
      projectedYearEndSavings,
      projectedAttainmentPercent,
    };
  }

  private async plannedOutflowsRemainingThisMonth(
    userId: string,
    timeZone: string,
    today: string,
    year: number,
    month: number,
  ): Promise<bigint> {
    const startOfToday = zonedToUtc(
      {
        year: Number(today.slice(0, 4)),
        month: Number(today.slice(5, 7)),
        day: Number(today.slice(8, 10)),
      },
      timeZone,
    );
    const monthBounds = monthBoundsInTimeZone(timeZone, year, month);
    const monthEndDate = monthBoundsDateOnly(year, month).to;
    const [shoppingItems, events] = await Promise.all([
      this.prisma.shoppingItem.findMany({
        where: {
          userId,
          deletedAt: null,
          status: 'PLANNED',
          plannedPurchaseDate: {
            gte: dateOnlyToUtc(today),
            lte: dateOnlyToUtc(monthEndDate),
          },
        },
        select: { estimatedPrice: true },
      }),
      this.prisma.event.findMany({
        where: {
          userId,
          deletedAt: null,
          status: { in: ['PLANNED', 'CONFIRMED', 'IN_PROGRESS'] },
          startAt: { gte: startOfToday, lt: monthBounds.to },
        },
        select: {
          expenses: {
            where: { transactionId: null },
            select: { plannedAmount: true },
          },
        },
      }),
    ]);
    let total = 0n;
    for (const item of shoppingItems) total += toCents(item.estimatedPrice);
    for (const event of events) {
      for (const line of event.expenses) total += toCents(line.plannedAmount);
    }
    return total;
  }

  private async loadUpcomingEvents(
    userId: string,
    now: Date,
  ): Promise<DashboardUpcomingEventDto[]> {
    const events = await this.prisma.event.findMany({
      where: {
        userId,
        deletedAt: null,
        status: { notIn: ['CANCELLED', 'COMPLETED'] },
        endAt: { gte: now },
      },
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
      take: 5,
      select: {
        id: true,
        title: true,
        category: true,
        startAt: true,
        endAt: true,
        allDay: true,
        location: true,
        status: true,
      },
    });
    return events.map((event) => ({
      ...event,
      startAt: event.startAt.toISOString(),
      endAt: event.endAt.toISOString(),
    }));
  }

  private async loadUpcomingShopping(userId: string): Promise<DashboardUpcomingShoppingDto[]> {
    const items = await this.prisma.shoppingItem.findMany({
      where: { userId, deletedAt: null, status: 'PLANNED' },
      orderBy: [
        { plannedPurchaseDate: { sort: 'asc', nulls: 'last' } },
        { priority: 'desc' },
        { createdAt: 'asc' },
        { id: 'asc' },
      ],
      take: 5,
      select: {
        id: true,
        name: true,
        estimatedPrice: true,
        priority: true,
        plannedPurchaseDate: true,
        eventId: true,
      },
    });
    return items.map((item) => ({
      id: item.id,
      name: item.name,
      estimatedPrice: decimalToMoney(item.estimatedPrice),
      priority: item.priority,
      plannedPurchaseDate: formatDateOnly(item.plannedPurchaseDate),
      eventId: item.eventId,
    }));
  }

  private async buildAlerts(
    userId: string,
    timeZone: string,
    today: string,
    currentYear: number,
    currentMonth: number,
    currentDay: number,
    now: Date,
    currentMonthBudget: Awaited<ReturnType<BudgetsService['list']>>['data'][number] | null,
    currentYearActualSavings: bigint,
  ): Promise<DashboardAlertDto[]> {
    const alerts: DashboardAlertDto[] = [];
    const currentMonthKey = monthKey(currentYear, currentMonth);

    if (currentMonthBudget) {
      for (const item of currentMonthBudget.items) {
        if (item.status !== 'WARNING' && item.status !== 'OVER') continue;
        const isOver = item.status === 'OVER';
        alerts.push({
          id: `budget:${currentMonthBudget.id}:${item.category.id}:${currentMonthKey}:${
            isOver ? 100 : 80
          }`,
          type: isOver ? 'BUDGET_OVER' : 'BUDGET_NEAR_LIMIT',
          severity: isOver ? 'DANGER' : 'WARNING',
          title: isOver
            ? `${item.category.name} đã vượt ngân sách`
            : `${item.category.name} sắp chạm giới hạn ngân sách`,
          message: `Đã chi ${formatVndMoney(item.actualAmount)} trên ${formatVndMoney(
            item.plannedAmount,
          )} kế hoạch.`,
          linkPath: `/budgets?year=${currentYear}&month=${currentMonth}`,
        });
      }
    }

    const currentTarget = await this.metrics.annualSavingsTarget(userId, currentYear);
    if (currentTarget > 0n && currentMonth >= 2) {
      const elapsedDays = dayOfYear(currentYear, currentMonth, currentDay);
      const daysInYearCount = dayOfYear(currentYear, 12, 31);
      if (
        currentYearActualSavings * BigInt(daysInYearCount) <
        currentTarget * BigInt(elapsedDays)
      ) {
        alerts.push({
          id: `savings_pace:${currentYear}`,
          type: 'SAVINGS_BEHIND_PACE',
          severity: 'WARNING',
          title: 'Tiết kiệm năm đang chậm hơn kế hoạch',
          message: `Từ đầu năm bạn đã tiết kiệm ${formatVndMoney(
            centsToMoney(currentYearActualSavings),
          )} trên mục tiêu ${formatVndMoney(centsToMoney(currentTarget))}.`,
          linkPath: '/goals',
        });
      }
    }

    const [goalList, eventSoon, overdueShopping, accounts] = await Promise.all([
      this.annualGoals.list(userId, {
        year: currentYear,
        status: 'ACTIVE',
        metric: 'AMOUNT',
      }),
      this.prisma.event.findMany({
        where: {
          userId,
          deletedAt: null,
          status: { in: ['PLANNED', 'CONFIRMED', 'IN_PROGRESS'] },
          startAt: {
            gte: now,
            lte: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
          },
        },
        orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
        select: { id: true, title: true, startAt: true },
      }),
      this.prisma.shoppingItem.findMany({
        where: {
          userId,
          deletedAt: null,
          status: 'PLANNED',
          plannedPurchaseDate: { lt: dateOnlyToUtc(today) },
        },
        orderBy: [{ plannedPurchaseDate: 'asc' }, { id: 'asc' }],
        select: { id: true, name: true, plannedPurchaseDate: true },
      }),
      this.prisma.account.findMany({
        where: { userId, isArchived: false, type: { not: 'SAVINGS' } },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        select: { id: true, name: true, openingBalance: true },
      }),
    ]);

    const deadlineLimit = addDaysToDateOnly(today, 7);
    for (const goal of goalList.data) {
      if (goal.metric !== 'AMOUNT' || goal.status !== 'ACTIVE') continue;
      if (goal.deadline < today || goal.deadline > deadlineLimit) continue;
      const currentAmount = toCents(goal.currentAmount ?? '0.00');
      const targetAmount = toCents(goal.targetAmount ?? '0.00');
      if (targetAmount <= 0n || currentAmount >= targetAmount) continue;
      alerts.push({
        id: `goal:${goal.id}`,
        type: 'GOAL_DEADLINE_NEAR',
        severity: 'WARNING',
        title: `Mục tiêu sắp đến hạn: ${goal.title}`,
        message: `Đã đạt ${(goal.progressPercent ?? '0.0').replace('.', ',')}%, hạn chót ${formatDateVi(
          goal.deadline,
        )}.`,
        linkPath: '/goals',
      });
    }

    for (const event of eventSoon) {
      alerts.push({
        id: `event:${event.id}`,
        type: 'EVENT_SOON',
        severity: 'INFO',
        title: `Sự kiện sắp diễn ra: ${event.title}`,
        message: `Bắt đầu lúc ${formatTimestampVi(event.startAt.toISOString(), timeZone)}.`,
        linkPath: `/events/${event.id}`,
      });
    }

    for (const item of overdueShopping) {
      alerts.push({
        id: `shopping:${item.id}`,
        type: 'SHOPPING_OVERDUE',
        severity: 'WARNING',
        title: 'Món mua sắm đã quá ngày dự kiến',
        message: `${item.name} dự kiến mua ngày ${formatDateVi(
          formatDateOnly(item.plannedPurchaseDate) ?? '',
        )}.`,
        linkPath: '/shopping',
      });
    }

    if (accounts.length > 0) {
      const movements = await this.balances.movementsByAccount(
        userId,
        accounts.map((account) => account.id),
      );
      for (const account of accounts) {
        const balance = balanceOfAccount(
          account.openingBalance,
          movements.get(account.id) ?? emptyMovements(),
        );
        if (balance >= 0n) continue;
        alerts.push({
          id: `account:${account.id}`,
          type: 'NEGATIVE_ACCOUNT_BALANCE',
          severity: 'WARNING',
          title: `Tài khoản ${account.name} đang âm`,
          message: `Số dư hiện tại: ${formatVndMoney(centsToMoney(balance))}.`,
          linkPath: `/accounts/${account.id}`,
        });
      }
    }

    return alerts;
  }
}
