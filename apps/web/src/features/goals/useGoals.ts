import { useCallback, useSyncExternalStore } from 'react';
import { useAuth } from '@/features/auth/auth-context';
import { GOALS_UPDATED_EVENT, goalsStorageKey, loadGoalsData, saveGoalsData } from './goal-storage';
import type { GoalsData } from './types';

interface CachedSnapshot {
  raw: string | null;
  data: GoalsData;
}

const snapshotCache = new Map<string, CachedSnapshot>();
const listeners = new Set<() => void>();
let detachListeners: (() => void) | null = null;

function safeGetItem(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function readSnapshot(userId: string): GoalsData {
  const raw = safeGetItem(goalsStorageKey(userId));
  const cached = snapshotCache.get(userId);
  if (cached && cached.raw === raw) return cached.data;
  const data = loadGoalsData(userId);
  snapshotCache.set(userId, { raw, data });
  return data;
}

function notifyGoalsChange(): void {
  for (const listener of listeners) listener();
}

function subscribeToGoals(listener: () => void): () => void {
  listeners.add(listener);

  if (!detachListeners) {
    const handleChange = () => notifyGoalsChange();
    window.addEventListener(GOALS_UPDATED_EVENT, handleChange);
    window.addEventListener('storage', handleChange);
    window.addEventListener('focus', handleChange);

    detachListeners = () => {
      window.removeEventListener(GOALS_UPDATED_EVENT, handleChange);
      window.removeEventListener('storage', handleChange);
      window.removeEventListener('focus', handleChange);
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

interface UseGoalsResult {
  data: GoalsData;
  userId: string;
  save: (next: GoalsData) => void;
}

/**
 * Per-user preview store for annual goals and savings goals. Pages share one
 * snapshot so a contribution on `/savings/:id` immediately updates `/goals`.
 */
export function useGoals(): UseGoalsResult {
  const { user } = useAuth();
  const userId = user?.id ?? 'preview-guest';

  const data = useSyncExternalStore(
    subscribeToGoals,
    () => readSnapshot(userId),
    () => readSnapshot(userId),
  );

  const save = useCallback(
    (next: GoalsData) => {
      saveGoalsData(userId, next);
      notifyGoalsChange();
    },
    [userId],
  );

  return { data, userId, save };
}
