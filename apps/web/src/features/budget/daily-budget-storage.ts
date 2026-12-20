import { previewTransactionsKey } from '@/features/assistant/assistant-storage';
import {
  DEFAULT_BUDGET_AMOUNT,
  DEFAULT_BUDGET_DAYS,
  DEFAULT_INCLUDED_CATEGORY_IDS,
  MAX_BUDGET_DAYS,
  type DailyBudgetConfig,
  type DailyBudgetTransaction,
} from './types';
import { isValidDateKey, toLocalDateKey } from './daily-budget';

const DAILY_BUDGET_STORAGE_PREFIX = 'finmate.preview.daily-budget.v1:';

export function dailyBudgetStorageKey(userId: string): string {
  return `${DAILY_BUDGET_STORAGE_PREFIX}${userId}`;
}

function uniqueKnownCategories(value: unknown): string[] {
  if (!Array.isArray(value)) return [...DEFAULT_INCLUDED_CATEGORY_IDS];
  const known = new Set(DEFAULT_INCLUDED_CATEGORY_IDS);
  const selected = value.filter(
    (entry): entry is string => typeof entry === 'string' && known.has(entry),
  );
  const unique = Array.from(new Set(selected));
  return unique.length > 0 ? unique : [...DEFAULT_INCLUDED_CATEGORY_IDS];
}

export function createDefaultDailyBudgetConfig(
  todayKey: string = toLocalDateKey(),
  options: { enabled?: boolean } = {},
): DailyBudgetConfig {
  return {
    enabled: options.enabled ?? false,
    totalAmount: DEFAULT_BUDGET_AMOUNT,
    startDate: todayKey,
    days: DEFAULT_BUDGET_DAYS,
    includedCategoryIds: [...DEFAULT_INCLUDED_CATEGORY_IDS],
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Loads per-user preview budget settings. The feature is off by default and a
 * missing/corrupt record falls back to a safe default config.
 */
export function loadDailyBudgetConfig(
  userId: string,
  todayKey: string = toLocalDateKey(),
): DailyBudgetConfig {
  const fallback = createDefaultDailyBudgetConfig(todayKey);
  try {
    const raw = window.localStorage.getItem(dailyBudgetStorageKey(userId));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null) return fallback;
    const record = parsed as Record<string, unknown>;
    const totalAmount =
      typeof record.totalAmount === 'number' &&
      Number.isFinite(record.totalAmount) &&
      record.totalAmount > 0 &&
      record.totalAmount <= 1_000_000_000_000
        ? Math.round(record.totalAmount)
        : fallback.totalAmount;
    const startDate =
      typeof record.startDate === 'string' && isValidDateKey(record.startDate)
        ? record.startDate
        : fallback.startDate;
    const days =
      typeof record.days === 'number' &&
      Number.isInteger(record.days) &&
      record.days >= 1 &&
      record.days <= MAX_BUDGET_DAYS
        ? record.days
        : fallback.days;
    return {
      enabled: record.enabled === true,
      totalAmount,
      startDate,
      days,
      includedCategoryIds: uniqueKnownCategories(record.includedCategoryIds),
      updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : new Date().toISOString(),
    };
  } catch {
    return fallback;
  }
}

export function saveDailyBudgetConfig(userId: string, config: DailyBudgetConfig): void {
  try {
    window.localStorage.setItem(dailyBudgetStorageKey(userId), JSON.stringify(config));
  } catch {
    // Storage may be unavailable (private mode/quota); the in-memory view still works.
  }
}

/** Reads confirmed preview-ledger transactions written by the Assistant flow. */
export function loadPreviewSpendingTransactions(userId: string): DailyBudgetTransaction[] {
  try {
    const raw = window.localStorage.getItem(previewTransactionsKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((entry): DailyBudgetTransaction[] => {
      if (typeof entry !== 'object' || entry === null) return [];
      const record = entry as Record<string, unknown>;
      if (
        typeof record.type !== 'string' ||
        typeof record.amount !== 'number' ||
        typeof record.transactionDate !== 'string' ||
        typeof record.categoryId !== 'string'
      ) {
        return [];
      }
      return [
        {
          type: record.type,
          amount: record.amount,
          transactionDate: record.transactionDate,
          categoryId: record.categoryId,
        },
      ];
    });
  } catch {
    return [];
  }
}
