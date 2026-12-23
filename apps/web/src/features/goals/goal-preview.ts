import type { SavingsDirection } from '@finmate/contracts';
import { isValidDateKey, parseMoneyToCents } from '@/features/transactions/format';

/*
 * "Xem trước" math for the goal and savings forms. Amounts are API money strings ("50000000.00")
 * and the arithmetic runs on integer cents like the API, so a preview shows the exact figure the
 * saved goal will show.
 */

/** Calendar months touched by `[start, end]`, both counted (Jan–Mar = 3): apps/api/src/common/finance.ts `monthsInclusive`. */
function monthsInclusive(start: string, end: string): number {
  const index = (dateKey: string) => Number(dateKey.slice(0, 4)) * 12 + Number(dateKey.slice(5, 7));
  return index(end) - index(start) + 1;
}

/** `2027-12-31` → `12/2027`. */
export function formatMonthYear(dateKey: string): string {
  return `${dateKey.slice(5, 7)}/${dateKey.slice(0, 4)}`;
}

/** Non-negative cents → API money string ("1234.50"), the input `formatVndMoney` takes. */
function toMoney(cents: bigint): string {
  return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
}

/** Positive division rounded half up: apps/api/src/common/finance.ts `roundHalfUpDiv`. */
function roundHalfUpDiv(numerator: bigint, denominator: bigint): bigint {
  return (numerator * 2n + denominator) / (denominator * 2n);
}

/** One-decimal percent, half up ("58.3"): apps/api/src/common/money.ts `percentOneDecimal`. */
function percentOneDecimal(part: bigint, whole: bigint): string {
  const tenths = (part * 1000n + whole / 2n) / whole;
  return `${tenths / 10n}.${tenths % 10n}`;
}

export type SavingsPlanPreview =
  | { kind: 'monthly'; monthly: string; months: number; remaining: string }
  | { kind: 'reached' }
  | { kind: 'overdue' }
  | { kind: 'no-deadline'; progress: string };

/**
 * Savings fund form. `monthly` mirrors `monthlyNeeded` in SavingsGoalsService.goalDto
 * (apps/api/src/modules/savings-goals/savings-goals.service.ts): what is still missing, spread
 * over the months from this month to the deadline month, rounded up to a whole đồng. The API
 * counts from today, not from the fund's start date. null while the inputs are incomplete.
 */
export function savingsPlanPreview(input: {
  target: string;
  /** The fund's balance: 0 for a new fund (an existing account's own balance never counts). */
  saved: string;
  deadline: string;
  today: string;
}): SavingsPlanPreview | null {
  const target = parseMoneyToCents(input.target);
  if (target === null || target <= 0n) return null;
  if (input.deadline && !isValidDateKey(input.deadline)) return null;
  const saved = parseMoneyToCents(input.saved) ?? 0n;
  if (saved >= target) return { kind: 'reached' };
  if (!input.deadline) return { kind: 'no-deadline', progress: percentOneDecimal(saved, target) };
  if (input.deadline < input.today) return { kind: 'overdue' };

  const remaining = target - saved;
  const months = monthsInclusive(input.today, input.deadline);
  const perMonth = BigInt(months) * 100n;
  const wholeVnd = (remaining + perMonth - 1n) / perMonth;
  return {
    kind: 'monthly',
    monthly: toMoney(wholeVnd * 100n),
    months,
    remaining: toMoney(remaining),
  };
}

export interface AnnualGoalPreview {
  /** `effectiveMonthlyAllocation`: the typed amount, or the target ÷ months of the goal period. */
  allocation: string;
  periodMonths: number;
  /** `requiredMonthlyAmount`: null once the deadline has passed, "0.00" when nothing is missing. */
  required: string | null;
  remaining: string;
  /** First month counted by `required`: this month, or the start month if it is still ahead. */
  fromDate: string;
  monthsLeft: number;
}

/**
 * Annual AMOUNT goal form, mirroring AnnualGoalsService.toDto
 * (apps/api/src/modules/annual-goals/annual-goals.service.ts) — both figures round HALF_UP on
 * cents there, so they do here too. `current` is what the linked funds already count (the saved
 * goal's `currentAmount`; nothing for a new goal). null while the inputs are incomplete.
 */
export function annualGoalPreview(input: {
  target: string;
  allocation: string;
  current: string | null;
  startDate: string;
  deadline: string;
  today: string;
}): AnnualGoalPreview | null {
  const target = parseMoneyToCents(input.target);
  if (target === null || target <= 0n) return null;
  const { startDate, deadline, today } = input;
  if (!isValidDateKey(startDate) || !isValidDateKey(deadline) || startDate > deadline) return null;
  const typed = input.allocation ? parseMoneyToCents(input.allocation) : null;
  if (input.allocation && (typed === null || typed <= 0n)) return null;

  const periodMonths = monthsInclusive(startDate, deadline);
  const missing = target - (parseMoneyToCents(input.current) ?? 0n);
  const remaining = missing > 0n ? missing : 0n;
  const fromDate = today > startDate ? today : startDate;
  const monthsLeft = monthsInclusive(fromDate, deadline);
  let required: string | null = null;
  if (today <= deadline) {
    required = toMoney(remaining > 0n ? roundHalfUpDiv(remaining, BigInt(monthsLeft)) : 0n);
  }
  return {
    allocation: toMoney(typed ?? roundHalfUpDiv(target, BigInt(periodMonths))),
    periodMonths,
    required,
    remaining: toMoney(remaining),
    fromDate,
    monthsLeft,
  };
}

/**
 * Contribution / withdrawal dialog: the fund balance, progress and gap once the entry is saved,
 * as the API returns them (SavingsGoalsService.goalSummary). Editing replaces the entry's old
 * amount. null while the inputs are incomplete or when a withdrawal takes more than the fund holds
 * (the API rejects that).
 */
export function savingsEntryPreview(input: {
  target: string;
  balance: string;
  amount: string;
  direction: SavingsDirection;
  /** Amount of the entry being edited; it is already part of `balance`. */
  previousAmount?: string;
}): { balance: string; progress: string; remaining: string } | null {
  const target = parseMoneyToCents(input.target);
  const balance = parseMoneyToCents(input.balance);
  const amount = parseMoneyToCents(input.amount);
  if (target === null || target <= 0n || balance === null || amount === null || amount <= 0n) {
    return null;
  }
  const delta = amount - (parseMoneyToCents(input.previousAmount) ?? 0n);
  const next = input.direction === 'CONTRIBUTE' ? balance + delta : balance - delta;
  if (next < 0n) return null;
  return {
    balance: toMoney(next),
    progress: percentOneDecimal(next, target),
    remaining: toMoney(next < target ? target - next : 0n),
  };
}
