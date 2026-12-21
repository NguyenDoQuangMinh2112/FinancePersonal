export const MAX_BUDGET_DAYS = 366;
export const DEFAULT_BUDGET_AMOUNT = 2_000_000;
export const DEFAULT_BUDGET_DAYS = 30;

export interface BudgetCategoryOption {
  id: string;
  name: string;
}

export interface DailyBudgetConfig {
  enabled: boolean;
  totalAmount: number;
  /** Local calendar start date as YYYY-MM-DD (inclusive). */
  startDate: string;
  /** Number of calendar days in the budget period (inclusive of startDate). */
  days: number;
  /** Only EXPENSE transactions in these categories count toward the allowance. */
  includedCategoryIds: string[];
  updatedAt: string;
}

export interface DailyBudgetTransaction {
  type: string;
  amount: number;
  transactionDate: string;
  categoryId: string;
}

export type BudgetPlanStatus =
  'DISABLED' | 'NOT_STARTED' | 'ACTIVE_OK' | 'TODAY_OVER' | 'BUDGET_EXHAUSTED' | 'ENDED';

export type BudgetDayStatus =
  | 'PAST_OK'
  | 'PAST_OVER'
  | 'TODAY_OK'
  | 'TODAY_OVER'
  | 'FUTURE_PLANNED'
  | 'FUTURE_REDUCED'
  | 'FUTURE_EXHAUSTED';

export interface DailyBudgetDay {
  /** Local calendar date as YYYY-MM-DD. */
  date: string;
  index: number;
  /** Allowance available for this day after applying earlier spending. */
  allowance: number;
  /** Allowance this day would have had if no earlier day overspent. */
  initialAllowance: number;
  spent: number;
  /** allowance - spent (future days without spending show their planned allowance). */
  remaining: number;
  /** Remaining period budget after this day (actual for elapsed days, planned for future). */
  balanceAfter: number;
  isToday: boolean;
  isPast: boolean;
  overspentBy: number;
  reduced: boolean;
  status: BudgetDayStatus;
}

export interface DailyBudgetPlan {
  config: DailyBudgetConfig;
  today: string;
  periodStart: string | null;
  periodEnd: string | null;
  status: BudgetPlanStatus;
  /** Average allowance per day, rounded down for stable display (e.g. 2tr / 30 = 66.666đ). */
  baseDailyAllowance: number;
  totalSpent: number;
  spentToday: number;
  todayAllowance: number | null;
  todayRemaining: number | null;
  todayOverspentBy: number;
  tomorrowDate: string | null;
  tomorrowAllowance: number | null;
  tomorrowInitialAllowance: number | null;
  tomorrowReduced: boolean;
  remainingBudget: number;
  futureReducedDays: DailyBudgetDay[];
  overspentDays: DailyBudgetDay[];
  days: DailyBudgetDay[];
}
