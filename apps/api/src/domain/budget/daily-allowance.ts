import { addDaysToDateOnly } from '../../common/date';

/**
 * Server port of the web "hạn mức chi tiêu mỗi ngày" envelope math
 * (apps/web/src/features/budget/daily-budget.ts) so Milo quotes the same
 * numbers as the /budgets page. Amounts are bigint whole VND, rounded the same
 * way the page rounds (per transaction), never JS floats.
 */
export type DailyAllowanceStatus =
  'NOT_STARTED' | 'ENDED' | 'TODAY_OVER' | 'BUDGET_EXHAUSTED' | 'ACTIVE_OK';

export interface DailyAllowanceDay {
  date: string;
  /** Allowance after re-spreading earlier over/under-spending. */
  allowance: bigint;
  /** Allowance from the original even split of the period budget. */
  initialAllowance: bigint;
  spent: bigint;
}

export interface DailyAllowanceInput {
  totalAmount: bigint;
  startDate: string;
  days: number;
  today: string;
  /** Included-category EXPENSE spending per business date. */
  spentByDate: ReadonlyMap<string, bigint>;
}

export interface DailyAllowancePlan {
  status: DailyAllowanceStatus;
  periodStart: string;
  periodEnd: string;
  baseDailyAllowance: bigint;
  totalSpent: bigint;
  remainingBudget: bigint;
  today: DailyAllowanceDay | null;
  tomorrow: (DailyAllowanceDay & { reduced: boolean }) | null;
}

function ceilDiv(value: bigint, divisor: bigint): bigint {
  return (value + divisor - 1n) / divisor;
}

/**
 * Splits the period budget evenly (whole VND); past days settle at actual
 * spending and today/future days reserve at least their allowance, so
 * overspending re-spreads the rest over the following days
 * (60.000đ / 2 days, 50.000đ spent on day 1 → 10.000đ for day 2).
 */
export function calculateDailyAllowance(input: DailyAllowanceInput): DailyAllowancePlan {
  const periodEnd = addDaysToDateOnly(input.startDate, input.days - 1);
  const tomorrowDate = addDaysToDateOnly(input.today, 1);
  let initialRemaining = input.totalAmount;
  let remainingForPlan = input.totalAmount;
  let totalSpent = 0n;
  let today: DailyAllowancePlan['today'] = null;
  let tomorrow: DailyAllowancePlan['tomorrow'] = null;

  for (let index = 0; index < input.days; index += 1) {
    const date = addDaysToDateOnly(input.startDate, index);
    const daysLeft = BigInt(input.days - index);
    const initialAllowance = initialRemaining > 0n ? ceilDiv(initialRemaining, daysLeft) : 0n;
    initialRemaining -= initialAllowance;
    const allowance = remainingForPlan > 0n ? ceilDiv(remainingForPlan, daysLeft) : 0n;
    const spent = input.spentByDate.get(date) ?? 0n;
    totalSpent += spent;

    const day = { date, allowance, initialAllowance, spent };
    if (date === input.today) today = day;
    if (date === tomorrowDate) tomorrow = { ...day, reduced: allowance < initialAllowance };

    remainingForPlan -= date < input.today ? spent : spent > allowance ? spent : allowance;
  }

  const remainingBudget = input.totalAmount - totalSpent;
  let status: DailyAllowanceStatus;
  if (input.today < input.startDate) status = 'NOT_STARTED';
  else if (input.today > periodEnd) status = 'ENDED';
  else if (today && today.spent > today.allowance) status = 'TODAY_OVER';
  else if (remainingBudget <= 0n) status = 'BUDGET_EXHAUSTED';
  else status = 'ACTIVE_OK';

  return {
    status,
    periodStart: input.startDate,
    periodEnd,
    baseDailyAllowance: input.totalAmount / BigInt(input.days),
    totalSpent,
    remainingBudget,
    today,
    tomorrow,
  };
}
