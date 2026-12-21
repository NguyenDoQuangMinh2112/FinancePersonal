import type {
  ForecastBaselineMode,
  ForecastMonthDto,
  ForecastResponseDto,
  ForecastSimulateInput,
  ForecastWarningDto,
} from '@finmate/contracts';
import {
  addMonthsToMonthKey,
  daysInMonth,
  parseMonthKey,
  roundHalfUpDiv,
} from '../../common/finance';
import { centsToMoney, percentOneDecimal, toCents } from '../../common/money';

/** Pure forecast engine (docs/SYSTEM_ARCHITECTURE.md §8.6). */

export interface ForecastHistoryRow {
  month: string;
  income: bigint;
  netExpenses: bigint;
}

export interface ForecastContext {
  /** Current local calendar month in `YYYY-MM`. */
  todayMonthKey: string;
  /** Available complete trailing months (ascending) with their ledger totals. */
  trailingHistory: ForecastHistoryRow[];
  currentLiquidBalance: bigint;
  plannedShoppingByMonth: ReadonlyMap<string, bigint>;
  unscheduledShoppingTotal: bigint;
  plannedEventsByMonth: ReadonlyMap<string, bigint>;
  annualSavingsTargetsByYear: ReadonlyMap<number, bigint>;
  currentYearActualSavingsYtd: bigint;
}

/** Horizon month keys starting the month after `todayMonthKey`. */
export function forecastMonthKeys(todayMonthKey: string, horizonMonths: number): string[] {
  const first = addMonthsToMonthKey(todayMonthKey, 1);
  return Array.from({ length: horizonMonths }, (_, index) => addMonthsToMonthKey(first, index));
}

export function forecastHorizonBounds(monthKeys: string[]): { startDate: string; endDate: string } {
  const firstKey = monthKeys[0] ?? '';
  const lastKey = monthKeys[monthKeys.length - 1] ?? firstKey;
  const end = parseMonthKey(lastKey);
  return {
    startDate: `${firstKey}-01`,
    endDate: `${lastKey}-${daysInMonth(end.year, end.month).toString().padStart(2, '0')}`,
  };
}

function addToBucket(map: Map<string, bigint>, key: string, amount: bigint): void {
  map.set(key, (map.get(key) ?? 0n) + amount);
}

export function simulateForecast(
  input: ForecastSimulateInput,
  context: ForecastContext,
): ForecastResponseDto {
  const monthKeys = forecastMonthKeys(context.todayMonthKey, input.horizonMonths);
  const { startDate, endDate } = forecastHorizonBounds(monthKeys);
  const startMonth = monthKeys[0]!;

  let monthlyIncome = 0n;
  let monthlyExpenses = 0n;
  const trailingMonths: string[] = [];
  if (input.baselineMode === 'CUSTOM') {
    monthlyIncome = toCents(input.customMonthlyIncome ?? '0.00');
    monthlyExpenses = toCents(input.customMonthlyExpenses ?? '0.00');
  } else {
    const history = [...context.trailingHistory].sort((a, b) => a.month.localeCompare(b.month));
    for (const row of history) {
      trailingMonths.push(row.month);
    }
    if (history.length > 0) {
      let incomeSum = 0n;
      let expenseSum = 0n;
      for (const row of history) {
        incomeSum += row.income;
        expenseSum += row.netExpenses;
      }
      const divisor = BigInt(history.length);
      monthlyIncome = roundHalfUpDiv(incomeSum, divisor);
      monthlyExpenses = roundHalfUpDiv(expenseSum, divisor);
    }
  }

  const hasProvidedOpening =
    input.openingLiquidBalance !== undefined && input.openingLiquidBalance !== null;
  const openingBalance = hasProvidedOpening
    ? toCents(input.openingLiquidBalance ?? '0.00')
    : context.currentLiquidBalance;
  const openingSource = hasProvidedOpening ? 'PROVIDED' : 'DERIVED_CURRENT';

  const adjustmentIncome = new Map<string, bigint>();
  const adjustmentExpenses = new Map<string, bigint>();
  for (const adjustment of input.adjustments) {
    const amount = toCents(adjustment.amount);
    const start = adjustment.startMonth;
    const end =
      adjustment.endMonth && adjustment.endMonth > start ? adjustment.endMonth : start;
    const bucket = adjustment.direction === 'INCOME' ? adjustmentIncome : adjustmentExpenses;
    let key = start;
    while (key <= end) {
      addToBucket(bucket, key, amount);
      if (key === end) break;
      key = addMonthsToMonthKey(key, 1);
    }
  }

  const safetyBuffer = toCents(input.safetyBuffer);
  const months: ForecastMonthDto[] = [];
  const warnings: ForecastWarningDto[] = [];
  const netByMonth = new Map<string, bigint>();
  const negativeCashFlowMonths: string[] = [];

  let runningBalance = openingBalance;
  let minimumClosingBalance: bigint | null = null;

  let totalIncome = 0n;
  let totalExpenses = 0n;
  let totalPlannedShopping = 0n;
  let totalPlannedEvents = 0n;
  let totalAdjustmentIncome = 0n;
  let totalAdjustmentExpenses = 0n;

  for (const month of monthKeys) {
    const baselineIncome = monthlyIncome;
    const baselineExpenses = monthlyExpenses;
    const plannedShopping = input.includePlannedShopping
      ? (context.plannedShoppingByMonth.get(month) ?? 0n)
      : 0n;
    const plannedEvents = input.includePlannedEvents
      ? (context.plannedEventsByMonth.get(month) ?? 0n)
      : 0n;
    const adjustmentIncomeForMonth = adjustmentIncome.get(month) ?? 0n;
    const adjustmentExpensesForMonth = adjustmentExpenses.get(month) ?? 0n;

    const income = baselineIncome + adjustmentIncomeForMonth;
    const expenses =
      baselineExpenses +
      plannedShopping +
      plannedEvents +
      adjustmentExpensesForMonth;
    const netCashFlow = income - expenses;
    const opening = runningBalance;
    const closing = opening + netCashFlow;
    const negativeCashFlow = netCashFlow < 0n;

    months.push({
      month,
      openingLiquidBalance: centsToMoney(opening),
      baselineIncome: centsToMoney(baselineIncome),
      baselineExpenses: centsToMoney(baselineExpenses),
      plannedShopping: centsToMoney(plannedShopping),
      plannedEvents: centsToMoney(plannedEvents),
      adjustmentIncome: centsToMoney(adjustmentIncomeForMonth),
      adjustmentExpenses: centsToMoney(adjustmentExpensesForMonth),
      totalIncome: centsToMoney(income),
      totalExpenses: centsToMoney(expenses),
      netCashFlow: centsToMoney(netCashFlow),
      closingLiquidBalance: centsToMoney(closing),
      negativeCashFlow,
    });

    if (negativeCashFlow) {
      negativeCashFlowMonths.push(month);
      warnings.push({
        code: 'NEGATIVE_CASH_FLOW',
        month,
        message: 'Projected expenses exceed income.',
      });
    }
    if (closing < 0n) {
      warnings.push({
        code: 'NEGATIVE_BALANCE',
        month,
        message: 'Projected closing balance is negative.',
      });
    }
    if (safetyBuffer > 0n && closing < safetyBuffer) {
      warnings.push({
        code: 'BUFFER_BREACH',
        month,
        message: 'Projected closing balance falls below the safety buffer.',
      });
    }

    netByMonth.set(month, netCashFlow);
    totalIncome += income;
    totalExpenses += expenses;
    totalPlannedShopping += plannedShopping;
    totalPlannedEvents += plannedEvents;
    totalAdjustmentIncome += adjustmentIncomeForMonth;
    totalAdjustmentExpenses += adjustmentExpensesForMonth;
    runningBalance = closing;
    minimumClosingBalance =
      minimumClosingBalance === null || closing < minimumClosingBalance
        ? closing
        : minimumClosingBalance;
  }

  const currentYear = Number(context.todayMonthKey.slice(0, 4));
  const years = [...new Set(monthKeys.map((key) => Number(key.slice(0, 4))))].sort(
    (a, b) => a - b,
  );
  const annualAssessment: ForecastResponseDto['annualAssessment'] = years.map((year) => {
    const target = context.annualSavingsTargetsByYear.get(year) ?? 0n;
    const yearMonths = monthKeys.filter((key) => key.startsWith(`${year}-`));
    let horizonNet = 0n;
    for (const key of yearMonths) horizonNet += netByMonth.get(key) ?? 0n;

    let projected: bigint;
    let complete: boolean;
    if (year === currentYear) {
      projected = context.currentYearActualSavingsYtd + horizonNet;
      complete = yearMonths.includes(`${year}-12`);
    } else {
      projected = horizonNet;
      complete = yearMonths.length === 12;
    }

    return {
      year,
      annualSavingsTarget: centsToMoney(target),
      projectedAnnualSavings: centsToMoney(projected),
      attainmentPercent: percentOneDecimal(projected, target),
      variance: centsToMoney(projected - target),
      complete,
    };
  });

  const baselineMode: ForecastBaselineMode = input.baselineMode;
  return {
    currency: 'VND',
    horizon: {
      startMonth,
      horizonMonths: input.horizonMonths,
      startDate,
      endDate,
    },
    assumptions: {
      baselineMode,
      trailingMonths,
      monthlyIncome: centsToMoney(monthlyIncome),
      monthlyExpenses: centsToMoney(monthlyExpenses),
      openingLiquidBalance: centsToMoney(openingBalance),
      openingLiquidBalanceSource: openingSource,
      includePlannedShopping: input.includePlannedShopping,
      includePlannedEvents: input.includePlannedEvents,
      safetyBuffer: centsToMoney(safetyBuffer),
    },
    months,
    totals: {
      income: centsToMoney(totalIncome),
      expenses: centsToMoney(totalExpenses),
      netCashFlow: centsToMoney(totalIncome - totalExpenses),
      plannedShopping: centsToMoney(totalPlannedShopping),
      plannedEvents: centsToMoney(totalPlannedEvents),
      adjustmentIncome: centsToMoney(totalAdjustmentIncome),
      adjustmentExpenses: centsToMoney(totalAdjustmentExpenses),
      endingLiquidBalance: centsToMoney(runningBalance),
      minimumLiquidBalance: centsToMoney(minimumClosingBalance ?? openingBalance),
      negativeCashFlowMonths,
    },
    annualAssessment,
    unscheduledShoppingTotal: centsToMoney(context.unscheduledShoppingTotal),
    warnings,
  };
}
