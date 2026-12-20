import {
  DEFAULT_INCLUDED_CATEGORY_IDS,
  MAX_BUDGET_DAYS,
  type BudgetPlanStatus,
  type DailyBudgetConfig,
  type DailyBudgetDay,
  type DailyBudgetPlan,
  type DailyBudgetTransaction,
} from './types';

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Local calendar date key (YYYY-MM-DD), matching transactionDate storage. */
export function toLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isValidDateKey(value: string): boolean {
  if (!DATE_KEY_PATTERN.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function parseDateKeyParts(value: string): [number, number, number] | null {
  if (!isValidDateKey(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return null;
  return [year, month, day];
}

/** Adds calendar days without local DST/timezone drift. */
export function addDaysKey(key: string, delta: number): string {
  const parts = parseDateKeyParts(key);
  if (!parts) return key;
  const [year, month, day] = parts;
  const shifted = new Date(Date.UTC(year, month - 1, day + delta));
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isValidBudgetConfig(config: DailyBudgetConfig): boolean {
  return (
    Number.isFinite(config.totalAmount) &&
    config.totalAmount > 0 &&
    config.totalAmount <= 1_000_000_000_000 &&
    isValidDateKey(config.startDate) &&
    Number.isInteger(config.days) &&
    config.days >= 1 &&
    config.days <= MAX_BUDGET_DAYS &&
    Array.isArray(config.includedCategoryIds)
  );
}

function buildInitialAllowances(totalAmount: number, days: number): number[] {
  const allowances: number[] = [];
  let remaining = Math.max(0, Math.round(totalAmount));
  for (let index = 0; index < days; index += 1) {
    const daysLeft = days - index;
    const allowance = remaining > 0 ? Math.ceil(remaining / daysLeft) : 0;
    allowances.push(allowance);
    remaining -= allowance;
  }
  return allowances;
}

function createEmptyPlan(
  config: DailyBudgetConfig,
  today: string,
  status: BudgetPlanStatus,
): DailyBudgetPlan {
  return {
    config,
    today,
    periodStart: null,
    periodEnd: null,
    status,
    baseDailyAllowance: 0,
    totalSpent: 0,
    spentToday: 0,
    todayAllowance: null,
    todayRemaining: null,
    todayOverspentBy: 0,
    tomorrowDate: null,
    tomorrowAllowance: null,
    tomorrowInitialAllowance: null,
    tomorrowReduced: false,
    remainingBudget: 0,
    futureReducedDays: [],
    overspentDays: [],
    days: [],
  };
}

function sumSpendingByDate(
  config: DailyBudgetConfig,
  transactions: ReadonlyArray<DailyBudgetTransaction>,
  periodStart: string,
  periodEnd: string,
): Map<string, number> {
  const included = new Set(config.includedCategoryIds);
  const spentByDate = new Map<string, number>();

  for (const transaction of transactions) {
    if (transaction.type !== 'EXPENSE') continue;
    if (!included.has(transaction.categoryId)) continue;
    if (!Number.isFinite(transaction.amount) || transaction.amount <= 0) continue;
    if (!isValidDateKey(transaction.transactionDate)) continue;
    if (transaction.transactionDate < periodStart || transaction.transactionDate > periodEnd) {
      continue;
    }
    const amount = Math.round(transaction.amount);
    spentByDate.set(
      transaction.transactionDate,
      (spentByDate.get(transaction.transactionDate) ?? 0) + amount,
    );
  }

  return spentByDate;
}

/**
 * Deterministic daily-envelope calculation for FinMate's optional "hạn mức chi
 * tiêu mỗi ngày" preview feature.
 *
 * - The period budget is split evenly (whole VND) across its calendar days.
 * - Each elapsed day is reconciled with its actual included spending.
 * - If a day spends more than its allowance, the remaining budget is
 *   re-spread across the following days (so 60.000đ / 2 days with 50.000đ spent
 *   on day 1 leaves 10.000đ for day 2).
 * - Today shows its starting allowance and actual overspend; future days are
 *   adjusted from actual spending and never show less than 0đ.
 * - Rent/housing, income, excluded categories and out-of-period transactions
 *   are ignored by the caller-selected included categories.
 */
export function calculateDailyBudget(
  config: DailyBudgetConfig,
  transactions: ReadonlyArray<DailyBudgetTransaction>,
  today: string = toLocalDateKey(),
): DailyBudgetPlan {
  if (!config.enabled || !isValidBudgetConfig(config)) {
    return createEmptyPlan(config, today, 'DISABLED');
  }

  const totalAmount = Math.round(config.totalAmount);
  const days = config.days;
  const periodStart = config.startDate;
  const periodEnd = addDaysKey(periodStart, days - 1);
  const initialAllowances = buildInitialAllowances(totalAmount, days);
  const spentByDate = sumSpendingByDate(config, transactions, periodStart, periodEnd);

  const dayPlans: DailyBudgetDay[] = [];
  let remainingForPlan = totalAmount;

  for (let index = 0; index < days; index += 1) {
    const date = addDaysKey(periodStart, index);
    const daysLeft = days - index;
    const allowance = remainingForPlan > 0 ? Math.ceil(remainingForPlan / daysLeft) : 0;
    const initialAllowance = initialAllowances[index] ?? 0;
    const spent = spentByDate.get(date) ?? 0;
    const isToday = date === today;
    const isPast = date < today;
    const isFuture = date > today;
    const overspentBy = Math.max(0, spent - allowance);
    const reduced = isFuture && allowance < initialAllowance;

    let status: DailyBudgetDay['status'];
    if (isToday) {
      status = overspentBy > 0 ? 'TODAY_OVER' : 'TODAY_OK';
    } else if (isPast) {
      status = overspentBy > 0 ? 'PAST_OVER' : 'PAST_OK';
    } else if (allowance === 0 && initialAllowance > 0) {
      status = 'FUTURE_EXHAUSTED';
    } else if (reduced) {
      status = 'FUTURE_REDUCED';
    } else {
      status = 'FUTURE_PLANNED';
    }

    if (isPast) {
      // Past days are settled with actual spending, so any leftover carries forward.
      remainingForPlan -= spent;
    } else {
      // Today and future days reserve at least their planned allowance; actual
      // spending above it also reduces what is left for later days.
      remainingForPlan -= Math.max(spent, allowance);
    }

    dayPlans.push({
      date,
      index,
      allowance,
      initialAllowance,
      spent,
      remaining: allowance - spent,
      balanceAfter: remainingForPlan,
      isToday,
      isPast,
      overspentBy,
      reduced,
      status,
    });
  }

  const todayDay = dayPlans.find((day) => day.isToday) ?? null;
  const tomorrowDate = addDaysKey(today, 1);
  const tomorrowDay = dayPlans.find((day) => day.date === tomorrowDate) ?? null;
  const totalSpent = dayPlans.reduce((sum, day) => sum + day.spent, 0);
  const remainingBudget = totalAmount - totalSpent;
  const futureReducedDays = dayPlans.filter((day) => day.reduced);
  const overspentDays = dayPlans.filter((day) => day.overspentBy > 0 && day.date <= today);

  let status: BudgetPlanStatus;
  if (today < periodStart) {
    status = 'NOT_STARTED';
  } else if (today > periodEnd) {
    status = 'ENDED';
  } else if (todayDay && todayDay.overspentBy > 0) {
    status = 'TODAY_OVER';
  } else if (remainingBudget <= 0) {
    status = 'BUDGET_EXHAUSTED';
  } else {
    status = 'ACTIVE_OK';
  }

  return {
    config,
    today,
    periodStart,
    periodEnd,
    status,
    baseDailyAllowance: Math.floor(totalAmount / days),
    totalSpent,
    spentToday: todayDay?.spent ?? 0,
    todayAllowance: todayDay?.allowance ?? null,
    todayRemaining: todayDay ? todayDay.allowance - todayDay.spent : null,
    todayOverspentBy: todayDay?.overspentBy ?? 0,
    tomorrowDate: tomorrowDay?.date ?? null,
    tomorrowAllowance: tomorrowDay?.allowance ?? null,
    tomorrowInitialAllowance: tomorrowDay?.initialAllowance ?? null,
    tomorrowReduced: tomorrowDay?.reduced ?? false,
    remainingBudget,
    futureReducedDays,
    overspentDays,
    days: dayPlans,
  };
}

export { DEFAULT_INCLUDED_CATEGORY_IDS, MAX_BUDGET_DAYS };
