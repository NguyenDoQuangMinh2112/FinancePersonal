import type {
  AmountAnnualGoal,
  AnnualGoal,
  AnnualGoalStatus,
  GoalsData,
  SavingsEntry,
  SavingsGoal,
} from './types';
import { countsTowardAnnualTarget } from './types';

export interface DateParts {
  year: number;
  month: number;
  day: number;
}

/** Parses a strict `YYYY-MM-DD` calendar date; returns null when invalid. */
export function parseDateKey(key: string): DateParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function isValidDateKey(key: string): boolean {
  return parseDateKey(key) !== null;
}

/** Local calendar date as `YYYY-MM-DD` (injectable clock for tests). */
export function todayDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Whole days from `fromKey` to `toKey`; negative when `toKey` is earlier. */
export function daysBetween(fromKey: string, toKey: string): number {
  const from = parseDateKey(fromKey);
  const to = parseDateKey(toKey);
  if (!from || !to) return 0;
  const fromTime = Date.UTC(from.year, from.month - 1, from.day);
  const toTime = Date.UTC(to.year, to.month - 1, to.day);
  return Math.round((toTime - fromTime) / 86_400_000);
}

/** Inclusive calendar months touched by `[startKey, endKey]` (e.g. Jan–Mar = 3). */
export function monthsInclusive(startKey: string, endKey: string): number {
  const start = parseDateKey(startKey);
  const end = parseDateKey(endKey);
  if (!start || !end) return 0;
  return (end.year - start.year) * 12 + (end.month - start.month) + 1;
}

function percentage(value: number, target: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(target) || target <= 0) return 0;
  return Math.max(0, Math.round((value / target) * 100));
}

export interface AnnualGoalProgress {
  /** Net linked contributions for `AMOUNT`, manual count for `COUNT`. */
  saved: number;
  target: number;
  /** Can exceed 100 for over-funded goals; bars cap visually. */
  progressPct: number;
  remaining: number;
  /** Stored override or `target / months in the goal period`, rounded to whole VND. */
  monthlyAllocation: number | null;
  /** Remaining ÷ months left from today; null when the deadline has passed. */
  requiredMonthly: number | null;
  monthsLeft: number | null;
  /** Negative when the deadline has passed. */
  daysLeft: number | null;
}

/** Net contributions to the goal's linked savings goals inside its date range. */
export function annualGoalSaved(goal: AmountAnnualGoal, entries: SavingsEntry[]): number {
  const linked = new Set(goal.linkedSavingsGoalIds);
  let net = 0;
  for (const entry of entries) {
    if (!linked.has(entry.goalId)) continue;
    if (entry.date < goal.startDate || entry.date > goal.deadline) continue;
    net += entry.kind === 'CONTRIBUTE' ? entry.amount : -entry.amount;
  }
  return Math.max(0, net);
}

export function calculateAnnualGoalProgress(
  goal: AnnualGoal,
  entries: SavingsEntry[],
  today: string = todayDateKey(),
): AnnualGoalProgress {
  const daysLeft = daysBetween(today, goal.deadline);
  const periodStart = today > goal.startDate ? today : goal.startDate;
  const monthsLeft = today <= goal.deadline ? monthsInclusive(periodStart, goal.deadline) : 0;

  if (goal.kind === 'COUNT') {
    const target = goal.targetCount;
    const saved = Math.max(0, goal.currentCount);
    const remaining = Math.max(0, target - saved);
    return {
      saved,
      target,
      progressPct: percentage(saved, target),
      remaining,
      monthlyAllocation: null,
      requiredMonthly:
        remaining === 0 ? 0 : monthsLeft > 0 ? Math.ceil(remaining / monthsLeft) : null,
      monthsLeft,
      daysLeft,
    };
  }

  const target = goal.targetAmount;
  const saved = annualGoalSaved(goal, entries);
  const remaining = Math.max(0, target - saved);
  const periodMonths = monthsInclusive(goal.startDate, goal.deadline);
  const automaticAllocation = periodMonths > 0 ? Math.round(target / periodMonths) : target;
  return {
    saved,
    target,
    progressPct: percentage(saved, target),
    remaining,
    monthlyAllocation: goal.monthlyAllocationOverride ?? automaticAllocation,
    requiredMonthly:
      remaining === 0 ? 0 : monthsLeft > 0 ? Math.ceil(remaining / monthsLeft) : null,
    monthsLeft,
    daysLeft,
  };
}

export interface AnnualGoalsSummary {
  goalCount: number;
  achievedCount: number;
  target: number;
  saved: number;
  remaining: number;
  progressPct: number;
}

/**
 * Summary strip for one plan year. Only `ACTIVE`/`ACHIEVED` goals count, and
 * only `AMOUNT` goals contribute money (PRD F11).
 */
export function summarizeAnnualGoals(
  goals: AnnualGoal[],
  entries: SavingsEntry[],
  today: string = todayDateKey(),
): AnnualGoalsSummary {
  const relevant = goals.filter((goal) => countsTowardAnnualTarget(goal.status));
  let target = 0;
  let saved = 0;
  let achievedCount = 0;

  for (const goal of relevant) {
    const progress = calculateAnnualGoalProgress(goal, entries, today);
    if (goal.status === 'ACHIEVED' || (progress.target > 0 && progress.progressPct >= 100)) {
      achievedCount += 1;
    }
    if (goal.kind === 'AMOUNT') {
      target += goal.targetAmount;
      saved += progress.saved;
    }
  }

  return {
    goalCount: relevant.length,
    achievedCount,
    target,
    saved,
    remaining: Math.max(0, target - saved),
    progressPct: percentage(saved, target),
  };
}

export interface SavingsGoalProgress {
  balance: number;
  contributed: number;
  withdrawn: number;
  target: number;
  progressPct: number;
  remaining: number;
  monthsLeft: number | null;
  /** Remaining ÷ inclusive months through the deadline; null without a deadline or after it. */
  monthlyNeeded: number | null;
}

export function savingsGoalBalance(goalId: string, entries: SavingsEntry[]): number {
  let balance = 0;
  for (const entry of entries) {
    if (entry.goalId !== goalId) continue;
    balance += entry.kind === 'CONTRIBUTE' ? entry.amount : -entry.amount;
  }
  return balance;
}

export function calculateSavingsGoalProgress(
  goal: SavingsGoal,
  entries: SavingsEntry[],
  today: string = todayDateKey(),
): SavingsGoalProgress {
  let contributed = 0;
  let withdrawn = 0;
  for (const entry of entries) {
    if (entry.goalId !== goal.id) continue;
    if (entry.kind === 'CONTRIBUTE') contributed += entry.amount;
    else withdrawn += entry.amount;
  }
  const balance = contributed - withdrawn;
  const target = goal.targetAmount;
  const remaining = Math.max(0, target - balance);

  let monthsLeft: number | null = null;
  let monthlyNeeded: number | null = null;
  if (goal.deadline) {
    if (today > goal.deadline) {
      monthsLeft = 0;
    } else {
      const periodStart = today > goal.startDate ? today : goal.startDate;
      monthsLeft = Math.max(1, monthsInclusive(periodStart, goal.deadline));
      monthlyNeeded = remaining === 0 ? 0 : Math.ceil(remaining / monthsLeft);
    }
  }

  return {
    balance,
    contributed,
    withdrawn,
    target,
    progressPct: percentage(Math.max(0, balance), target),
    remaining,
    monthsLeft,
    monthlyNeeded,
  };
}

export interface SavingsSummary {
  balance: number;
  target: number;
  activeCount: number;
  progressPct: number;
}

export function summarizeSavingsGoals(
  goals: SavingsGoal[],
  entries: SavingsEntry[],
  today: string = todayDateKey(),
): SavingsSummary {
  let balance = 0;
  let target = 0;
  let activeCount = 0;
  for (const goal of goals) {
    if (goal.status !== 'ACTIVE' && goal.status !== 'ACHIEVED') continue;
    const progress = calculateSavingsGoalProgress(goal, entries, today);
    balance += progress.balance;
    target += goal.targetAmount;
    activeCount += 1;
  }
  return {
    balance,
    target,
    activeCount,
    progressPct: percentage(Math.max(0, balance), target),
  };
}

export interface SavingsHistoryRow extends SavingsEntry {
  /** Goal balance immediately after this entry, in chronological order. */
  balanceAfter: number;
}

/** Chronological history with a running balance, oldest first. */
export function buildSavingsHistory(goalId: string, entries: SavingsEntry[]): SavingsHistoryRow[] {
  const ordered = entries
    .filter((entry) => entry.goalId === goalId)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  let balance = 0;
  return ordered.map((entry) => {
    balance += entry.kind === 'CONTRIBUTE' ? entry.amount : -entry.amount;
    return { ...entry, balanceAfter: balance };
  });
}

export interface GoalsSnapshotView {
  data: GoalsData;
  annualGoalsForYear: AnnualGoal[];
  annualSummary: AnnualGoalsSummary;
  savingsSummary: SavingsSummary;
}

/** Convenience selector used by the pages; pure so it is easy to test. */
export function selectGoalsView(
  data: GoalsData,
  year: number,
  today: string = todayDateKey(),
): GoalsSnapshotView {
  const annualGoalsForYear = data.annualGoals.filter((goal) => goal.year === year);
  return {
    data,
    annualGoalsForYear,
    annualSummary: summarizeAnnualGoals(annualGoalsForYear, data.entries, today),
    savingsSummary: summarizeSavingsGoals(data.savingsGoals, data.entries, today),
  };
}

/** Statuses shown as active planning items. */
export function isOpenAnnualGoal(status: AnnualGoalStatus): boolean {
  return status === 'ACTIVE' || status === 'ACHIEVED';
}
