import { Injectable } from '@nestjs/common';
import type { ForecastResponseDto, ForecastSimulateInput } from '@finmate/contracts';
import { validationError } from '../../common/api-error';
import {
  formatDateOnly,
  localDateOf,
  monthBoundsInTimeZone,
  monthDateBounds,
  todayInTimeZone,
} from '../../common/date';
import { addMonthsToMonthKey, parseMonthKey } from '../../common/finance';
import { toCents } from '../../common/money';
import {
  forecastMonthKeys,
  simulateForecast,
  type ForecastContext,
  type ForecastHistoryRow,
} from '../../domain/forecast/forecast';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { LedgerMetricsService } from '../../common/ledger-metrics.service';
import { ReportingMetricsService } from './reporting-metrics.service';

@Injectable()
export class ForecastService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerMetricsService,
    private readonly metrics: ReportingMetricsService,
  ) {}

  /** Loads the authenticated user's context and runs the pure forecast engine. Writes nothing. */
  async simulate(
    userId: string,
    input: ForecastSimulateInput,
    now = new Date(),
  ): Promise<ForecastResponseDto> {
    const timeZone = await this.metrics.timezoneFor(userId);
    const today = todayInTimeZone(timeZone, now);
    const todayMonthKey = today.slice(0, 7);
    const currentYear = Number(today.slice(0, 4));
    const monthKeys = forecastMonthKeys(todayMonthKey, input.horizonMonths);
    const monthKeySet = new Set(monthKeys);
    const firstMonthKey = monthKeys[0]!;
    const lastMonthKey = monthKeys[monthKeys.length - 1]!;

    input.adjustments.forEach((adjustment, index) => {
      if (adjustment.startMonth < firstMonthKey || adjustment.startMonth > lastMonthKey) {
        throw validationError(
          `adjustments.${index}.startMonth`,
          'startMonth must be within the forecast horizon.',
        );
      }
      if (adjustment.endMonth !== undefined && adjustment.endMonth !== null) {
        if (adjustment.endMonth < adjustment.startMonth) {
          throw validationError(
            `adjustments.${index}.endMonth`,
            'endMonth must be on or after startMonth.',
          );
        }
        if (adjustment.endMonth > lastMonthKey) {
          throw validationError(
            `adjustments.${index}.endMonth`,
            'endMonth must be within the forecast horizon.',
          );
        }
      }
    });

    const [trailingHistory, currentLiquidBalance, shoppingItems] = await Promise.all([
      this.loadTrailingHistory(userId, todayMonthKey, input.baselineMode),
      input.openingLiquidBalance === undefined || input.openingLiquidBalance === null
        ? this.ledger.liquidBalancesCents(userId)
        : Promise.resolve(0n),
      this.prisma.shoppingItem.findMany({
        where: { userId, deletedAt: null, status: 'PLANNED' },
        select: { estimatedPrice: true, plannedPurchaseDate: true },
      }),
    ]);

    const plannedShoppingByMonth = new Map<string, bigint>();
    let unscheduledShoppingTotal = 0n;
    for (const item of shoppingItems) {
      const price = toCents(item.estimatedPrice);
      const date = formatDateOnly(item.plannedPurchaseDate);
      if (!date || date < today) {
        unscheduledShoppingTotal += price;
        continue;
      }
      const key = date.slice(0, 7);
      if (monthKeySet.has(key)) {
        plannedShoppingByMonth.set(key, (plannedShoppingByMonth.get(key) ?? 0n) + price);
      }
    }

    const plannedEventsByMonth = new Map<string, bigint>();
    if (input.includePlannedEvents) {
      const firstParts = parseMonthKey(firstMonthKey);
      const lastParts = parseMonthKey(lastMonthKey);
      const horizonFrom = monthBoundsInTimeZone(
        timeZone,
        firstParts.year,
        firstParts.month,
      ).from;
      const horizonTo = monthBoundsInTimeZone(timeZone, lastParts.year, lastParts.month).to;
      const events = await this.prisma.event.findMany({
        where: {
          userId,
          deletedAt: null,
          status: { in: ['PLANNED', 'CONFIRMED', 'IN_PROGRESS'] },
          startAt: { gte: horizonFrom, lt: horizonTo },
        },
        select: {
          startAt: true,
          expenses: {
            where: { transactionId: null },
            select: { plannedAmount: true },
          },
        },
      });
      for (const event of events) {
        let total = 0n;
        for (const line of event.expenses) total += toCents(line.plannedAmount);
        if (total === 0n) continue;
        const key = localDateOf(event.startAt, timeZone).slice(0, 7);
        if (monthKeySet.has(key)) {
          plannedEventsByMonth.set(key, (plannedEventsByMonth.get(key) ?? 0n) + total);
        }
      }
    }

    const horizonYears = [
      ...new Set(monthKeys.map((key) => Number(key.slice(0, 4)))),
    ].sort((a, b) => a - b);
    const targets = new Map<number, bigint>();
    for (const year of horizonYears) {
      targets.set(year, await this.metrics.annualSavingsTarget(userId, year));
    }
    const currentYearActualSavingsYtd = horizonYears.includes(currentYear)
      ? await this.ledger.annualSavingsCents(userId, currentYear, timeZone, now)
      : 0n;

    const context: ForecastContext = {
      todayMonthKey,
      trailingHistory,
      currentLiquidBalance,
      plannedShoppingByMonth,
      unscheduledShoppingTotal,
      plannedEventsByMonth,
      annualSavingsTargetsByYear: targets,
      currentYearActualSavingsYtd,
    };
    return simulateForecast(input, context);
  }

  private async loadTrailingHistory(
    userId: string,
    todayMonthKey: string,
    baselineMode: ForecastSimulateInput['baselineMode'],
  ): Promise<ForecastHistoryRow[]> {
    if (baselineMode === 'CUSTOM') return [];
    const earliest = await this.prisma.transaction.findFirst({
      where: { userId, deletedAt: null },
      orderBy: { transactionDate: 'asc' },
      select: { transactionDate: true },
    });
    const earliestDate = earliest ? formatDateOnly(earliest.transactionDate) : null;
    if (!earliestDate) return [];
    const earliestMonthKey = earliestDate.slice(0, 7);

    const candidates = [-3, -2, -1].map((delta) =>
      addMonthsToMonthKey(todayMonthKey, delta),
    );
    const available = candidates.filter((monthKey) => monthKey >= earliestMonthKey);
    return Promise.all(
      available.map(async (monthKey) => {
        const { year, month } = parseMonthKey(monthKey);
        const { from, to } = monthDateBounds(year, month);
        const summary = await this.ledger.summary(userId, from, to);
        return { month: monthKey, income: summary.income, netExpenses: summary.netExpenses };
      }),
    );
  }
}
