import { isValidDateKey } from './goal-calculations';
import { USE_PREVIEW_STORES } from '@/lib/runtime-mode';
import { createSeedGoalsData } from './seed-data';
import {
  GOAL_CATEGORY_OPTIONS,
  SAVINGS_GOAL_TYPE_OPTIONS,
  type AnnualGoal,
  type AnnualGoalStatus,
  type GoalCategory,
  type GoalsData,
  type SavingsEntry,
  type SavingsGoal,
  type SavingsGoalStatus,
  type SavingsGoalType,
} from './types';

const GOALS_STORAGE_PREFIX = 'finmate.preview.goals.v1:';

/** Fired after this tab writes goals/savings so mounted pages refresh immediately. */
export const GOALS_UPDATED_EVENT = 'finmate:preview-goals-updated';

const MAX_MONEY = 1_000_000_000_000;

const GOAL_CATEGORY_VALUES = GOAL_CATEGORY_OPTIONS.map((option) => option.value);
const ANNUAL_STATUS_VALUES: ReadonlyArray<AnnualGoalStatus> = [
  'ACTIVE',
  'ACHIEVED',
  'PAUSED',
  'CANCELLED',
];
const SAVINGS_TYPE_VALUES = SAVINGS_GOAL_TYPE_OPTIONS.map((option) => option.value);
const SAVINGS_STATUS_VALUES: ReadonlyArray<SavingsGoalStatus> = [
  'ACTIVE',
  'ACHIEVED',
  'PAUSED',
  'CANCELLED',
];

export function goalsStorageKey(userId: string): string {
  return `${GOALS_STORAGE_PREFIX}${userId}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isGoalCategory(value: unknown): value is GoalCategory {
  return typeof value === 'string' && GOAL_CATEGORY_VALUES.includes(value as GoalCategory);
}

function isAnnualStatus(value: unknown): value is AnnualGoalStatus {
  return typeof value === 'string' && ANNUAL_STATUS_VALUES.includes(value as AnnualGoalStatus);
}

function isSavingsType(value: unknown): value is SavingsGoalType {
  return typeof value === 'string' && SAVINGS_TYPE_VALUES.includes(value as SavingsGoalType);
}

function isSavingsStatus(value: unknown): value is SavingsGoalStatus {
  return typeof value === 'string' && SAVINGS_STATUS_VALUES.includes(value as SavingsGoalStatus);
}

function positiveMoney(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > MAX_MONEY) {
    return null;
  }
  return Math.round(value);
}

function nonNegativeInteger(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) return null;
  return value;
}

function positiveInteger(value: unknown): number | null {
  const parsed = nonNegativeInteger(value);
  return parsed !== null && parsed >= 1 ? parsed : null;
}

function optionalText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function parseAnnualGoal(value: unknown): AnnualGoal | null {
  if (!isRecord(value)) return null;
  const { id, year, title, category, startDate, deadline, status, createdAt } = value;
  if (typeof id !== 'string' || !id) return null;
  if (typeof year !== 'number' || !Number.isInteger(year) || year < 2000 || year > 2100) {
    return null;
  }
  if (typeof title !== 'string' || !title.trim()) return null;
  if (!isGoalCategory(category) || !isAnnualStatus(status)) return null;
  if (typeof startDate !== 'string' || !isValidDateKey(startDate)) return null;
  if (typeof deadline !== 'string' || !isValidDateKey(deadline) || startDate > deadline) {
    return null;
  }
  if (typeof createdAt !== 'string') return null;

  const notes = optionalText(value.notes);

  if (value.kind === 'AMOUNT') {
    const targetAmount = positiveMoney(value.targetAmount);
    if (targetAmount === null) return null;
    let monthlyAllocationOverride: number | null = null;
    if (value.monthlyAllocationOverride !== null && value.monthlyAllocationOverride !== undefined) {
      const parsed = positiveMoney(value.monthlyAllocationOverride);
      if (parsed === null) return null;
      monthlyAllocationOverride = parsed;
    }
    const linked = Array.isArray(value.linkedSavingsGoalIds)
      ? value.linkedSavingsGoalIds.filter((entry): entry is string => typeof entry === 'string')
      : [];
    return {
      id,
      kind: 'AMOUNT',
      year,
      title,
      category,
      startDate,
      deadline,
      status,
      ...(notes ? { notes } : {}),
      createdAt,
      targetAmount,
      monthlyAllocationOverride,
      linkedSavingsGoalIds: Array.from(new Set(linked)),
    };
  }

  if (value.kind === 'COUNT') {
    const targetCount = positiveInteger(value.targetCount);
    const currentCount = nonNegativeInteger(value.currentCount);
    if (targetCount === null || currentCount === null) return null;
    return {
      id,
      kind: 'COUNT',
      year,
      title,
      category,
      startDate,
      deadline,
      status,
      ...(notes ? { notes } : {}),
      createdAt,
      targetCount,
      currentCount,
    };
  }

  return null;
}

function parseSavingsGoal(value: unknown): SavingsGoal | null {
  if (!isRecord(value)) return null;
  const { id, name, type, targetAmount, startDate, status, createdAt } = value;
  if (typeof id !== 'string' || !id) return null;
  if (typeof name !== 'string' || !name.trim()) return null;
  if (!isSavingsType(type) || !isSavingsStatus(status)) return null;
  const target = positiveMoney(targetAmount);
  if (target === null) return null;
  if (typeof startDate !== 'string' || !isValidDateKey(startDate)) return null;
  if (typeof createdAt !== 'string') return null;

  let deadline: string | null = null;
  if (typeof value.deadline === 'string' && value.deadline) {
    if (!isValidDateKey(value.deadline) || value.deadline < startDate) return null;
    deadline = value.deadline;
  }

  const linkedAnnualGoalId =
    typeof value.linkedAnnualGoalId === 'string' && value.linkedAnnualGoalId
      ? value.linkedAnnualGoalId
      : null;
  const notes = optionalText(value.notes);

  return {
    id,
    name,
    type,
    targetAmount: target,
    startDate,
    deadline,
    status,
    linkedAnnualGoalId,
    ...(notes ? { notes } : {}),
    createdAt,
  };
}

function parseSavingsEntry(value: unknown): SavingsEntry | null {
  if (!isRecord(value)) return null;
  const { id, goalId, kind, amount, date, createdAt } = value;
  if (typeof id !== 'string' || !id) return null;
  if (typeof goalId !== 'string' || !goalId) return null;
  if (kind !== 'CONTRIBUTE' && kind !== 'WITHDRAW') return null;
  const parsedAmount = positiveMoney(amount);
  if (parsedAmount === null) return null;
  if (typeof date !== 'string' || !isValidDateKey(date)) return null;
  if (typeof createdAt !== 'string') return null;
  const note = optionalText(value.note);
  return {
    id,
    goalId,
    kind,
    amount: parsedAmount,
    date,
    ...(note ? { note } : {}),
    createdAt,
  };
}

/**
 * Loads per-user preview goals. A missing or corrupt record starts empty
 * (unit tests start from the demo seed) instead of crashing the page.
 */
export function loadGoalsData(userId: string): GoalsData {
  const fallback = USE_PREVIEW_STORES
    ? createSeedGoalsData()
    : { annualGoals: [], savingsGoals: [], entries: [] };
  try {
    const raw = window.localStorage.getItem(goalsStorageKey(userId));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as unknown;
    if (
      !isRecord(parsed) ||
      !Array.isArray(parsed.annualGoals) ||
      !Array.isArray(parsed.savingsGoals) ||
      !Array.isArray(parsed.entries)
    ) {
      return fallback;
    }

    const annualGoals = parsed.annualGoals.flatMap((entry): AnnualGoal[] => {
      const goal = parseAnnualGoal(entry);
      return goal ? [goal] : [];
    });
    const savingsGoals = parsed.savingsGoals.flatMap((entry): SavingsGoal[] => {
      const goal = parseSavingsGoal(entry);
      return goal ? [goal] : [];
    });
    const entries = parsed.entries.flatMap((entry): SavingsEntry[] => {
      const item = parseSavingsEntry(entry);
      return item ? [item] : [];
    });

    return { annualGoals, savingsGoals, entries };
  } catch {
    return fallback;
  }
}

export function saveGoalsData(userId: string, data: GoalsData): void {
  try {
    window.localStorage.setItem(goalsStorageKey(userId), JSON.stringify(data));
  } catch {
    // Storage may be unavailable (private mode/quota); the in-memory view still works.
  }
}
