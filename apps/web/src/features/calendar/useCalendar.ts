import { useCallback, useSyncExternalStore } from 'react';
import { useAuth } from '@/features/auth/auth-context';
import {
  CALENDAR_UPDATED_EVENT,
  calendarStorageKey,
  loadCalendarData,
  saveCalendarData,
} from './calendar-storage';
import type { CalendarData } from './types';

interface CachedSnapshot {
  raw: string | null;
  data: CalendarData;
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

function readSnapshot(userId: string): CalendarData {
  const raw = safeGetItem(calendarStorageKey(userId));
  const cached = snapshotCache.get(userId);
  if (cached && cached.raw === raw) return cached.data;
  const data = loadCalendarData(userId);
  snapshotCache.set(userId, { raw, data });
  return data;
}

function notifyCalendarChange(): void {
  for (const listener of listeners) listener();
}

function subscribeToCalendar(listener: () => void): () => void {
  listeners.add(listener);

  if (!detachListeners) {
    const handleChange = () => notifyCalendarChange();
    window.addEventListener(CALENDAR_UPDATED_EVENT, handleChange);
    window.addEventListener('storage', handleChange);
    window.addEventListener('focus', handleChange);

    detachListeners = () => {
      window.removeEventListener(CALENDAR_UPDATED_EVENT, handleChange);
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

interface UseCalendarResult {
  data: CalendarData;
  userId: string;
  save: (next: CalendarData) => void;
}

/** Per-user preview store for calendar events. */
export function useCalendar(): UseCalendarResult {
  const { user } = useAuth();
  const userId = user?.id ?? 'preview-guest';

  const data = useSyncExternalStore(
    subscribeToCalendar,
    () => readSnapshot(userId),
    () => readSnapshot(userId),
  );

  const save = useCallback(
    (next: CalendarData) => {
      saveCalendarData(userId, next);
      notifyCalendarChange();
    },
    [userId],
  );

  return { data, userId, save };
}
