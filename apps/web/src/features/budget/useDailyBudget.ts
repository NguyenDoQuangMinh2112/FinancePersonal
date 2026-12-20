import { useCallback, useMemo, useSyncExternalStore } from 'react';
import {
  PREVIEW_LEDGER_UPDATED_EVENT,
  previewTransactionsKey,
} from '@/features/assistant/assistant-storage';
import { useAuth } from '@/features/auth/auth-context';
import { calculateDailyBudget, toLocalDateKey } from './daily-budget';
import {
  dailyBudgetStorageKey,
  loadDailyBudgetConfig,
  loadPreviewSpendingTransactions,
  saveDailyBudgetConfig,
} from './daily-budget-storage';
import type { DailyBudgetConfig, DailyBudgetPlan, DailyBudgetTransaction } from './types';

interface DailyBudgetSnapshot {
  todayKey: string;
  config: DailyBudgetConfig;
  transactions: DailyBudgetTransaction[];
}

interface DailyBudgetState {
  config: DailyBudgetConfig;
  plan: DailyBudgetPlan;
  todayKey: string;
  saveConfig: (next: DailyBudgetConfig) => void;
}

interface CachedSnapshot {
  todayKey: string;
  rawConfig: string | null;
  rawTransactions: string | null;
  snapshot: DailyBudgetSnapshot;
}

const listeners = new Set<() => void>();
const snapshotCache = new Map<string, CachedSnapshot>();
let detachListeners: (() => void) | null = null;

function notifyDailyBudgetChange(): void {
  for (const listener of listeners) listener();
}

function safeGetItem(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function readSnapshot(userId: string): DailyBudgetSnapshot {
  const todayKey = toLocalDateKey();
  const rawConfig = safeGetItem(dailyBudgetStorageKey(userId));
  const rawTransactions = safeGetItem(previewTransactionsKey(userId));
  const cached = snapshotCache.get(userId);
  if (
    cached &&
    cached.todayKey === todayKey &&
    cached.rawConfig === rawConfig &&
    cached.rawTransactions === rawTransactions
  ) {
    return cached.snapshot;
  }

  const snapshot: DailyBudgetSnapshot = {
    todayKey,
    config: loadDailyBudgetConfig(userId, todayKey),
    transactions: loadPreviewSpendingTransactions(userId),
  };
  snapshotCache.set(userId, { todayKey, rawConfig, rawTransactions, snapshot });
  return snapshot;
}

function subscribeToDailyBudget(listener: () => void): () => void {
  listeners.add(listener);

  if (!detachListeners) {
    const handleStorageChange = () => notifyDailyBudgetChange();
    const timer = window.setInterval(() => {
      const todayKey = toLocalDateKey();
      for (const cached of snapshotCache.values()) {
        if (cached.todayKey !== todayKey) {
          notifyDailyBudgetChange();
          break;
        }
      }
    }, 30_000);

    window.addEventListener(PREVIEW_LEDGER_UPDATED_EVENT, handleStorageChange);
    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('focus', handleStorageChange);

    detachListeners = () => {
      window.clearInterval(timer);
      window.removeEventListener(PREVIEW_LEDGER_UPDATED_EVENT, handleStorageChange);
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('focus', handleStorageChange);
    };
  }

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && detachListeners) {
      detachListeners();
      detachListeners = null;
    }
  };
}

/**
 * Loads the signed-in user's optional daily-budget settings and confirmed
 * preview spending from an external store (localStorage + window events).
 * Recomputes live when settings, ledger transactions or the local calendar
 * day change, including right after Assistant draft confirmations.
 */
export function useDailyBudget(): DailyBudgetState {
  const { user } = useAuth();
  const userId = user?.id ?? 'preview-guest';

  const snapshot = useSyncExternalStore(
    subscribeToDailyBudget,
    () => readSnapshot(userId),
    () => readSnapshot(userId),
  );

  const saveConfig = useCallback(
    (next: DailyBudgetConfig) => {
      saveDailyBudgetConfig(userId, next);
      notifyDailyBudgetChange();
    },
    [userId],
  );

  const plan = useMemo(
    () => calculateDailyBudget(snapshot.config, snapshot.transactions, snapshot.todayKey),
    [snapshot],
  );

  return {
    config: snapshot.config,
    plan,
    todayKey: snapshot.todayKey,
    saveConfig,
  };
}
