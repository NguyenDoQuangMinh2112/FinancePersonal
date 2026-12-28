import { tr } from '@/lib/i18n';
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DEFAULT_TIMEZONE } from '@finmate/contracts';
import { useAuth } from '@/features/auth/auth-context';
import { getApiErrorMessage } from '@/lib/api-client';
import { USE_PREVIEW_STORES } from '@/lib/runtime-mode';
import { applyCalendarDiff, fetchCalendarEvents } from './calendar-api';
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

const EMPTY_CALENDAR: CalendarData = { events: [] };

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

/** Preview store writer shared by shopping purchase/revert flows in test mode. */
export function writePreviewCalendarData(userId: string, data: CalendarData): void {
  saveCalendarData(userId, data);
  notifyCalendarChange();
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

interface CalendarSyncState {
  /** Last confirmed server snapshot (diff baseline). */
  confirmed: CalendarData | null;
  /** Local id → server id map for records created by queued optimistic saves. */
  idMap: Map<string, string>;
  epoch: number;
  lastError: unknown;
  queue: Promise<unknown>;
  pending: number;
}

function getSyncState(states: Map<string, CalendarSyncState>, userId: string): CalendarSyncState {
  let state = states.get(userId);
  if (!state) {
    state = {
      confirmed: null,
      idMap: new Map(),
      epoch: 0,
      lastError: null,
      queue: Promise.resolve(),
      pending: 0,
    };
    states.set(userId, state);
  }
  return state;
}

interface UseCalendarResult {
  data: CalendarData;
  userId: string;
  isLoading: boolean;
  loadError: string | null;
  retry: () => void;
  /** Persists the snapshot; returns the canonical server state. Rejects on API failures. */
  save: (next: CalendarData) => Promise<CalendarData>;
  /** Re-reads calendar state from the API (used after server-side side effects). */
  refresh: () => Promise<void>;
}

/**
 * Calendar data source.
 *
 * - Dev/build: TanStack Query loads events from the NestJS API; `save` writes
 *   the snapshot optimistically to the query cache, persists the diff against
 *   the last confirmed server snapshot, then reconciles with the canonical
 *   server state. Saves are serialized so follow-up edits build on the
 *   previous canonical ids.
 * - Unit tests (`USE_PREVIEW_STORES`): per-user localStorage preview store.
 */
export function useCalendar(): UseCalendarResult {
  const { user } = useAuth();
  const userId = user?.id ?? 'preview-guest';
  const timeZone = user?.timezone ?? DEFAULT_TIMEZONE;
  const queryClient = useQueryClient();
  const syncStatesRef = useRef<Map<string, CalendarSyncState>>(new Map());

  // Preview store (always subscribed so hooks order stays stable).
  const previewData = useSyncExternalStore(
    subscribeToCalendar,
    () => readSnapshot(userId),
    () => readSnapshot(userId),
  );

  const queryKey = useMemo(() => ['calendar', userId, timeZone] as const, [timeZone, userId]);
  const query = useQuery({
    queryKey,
    queryFn: () => fetchCalendarEvents(timeZone),
    enabled: !USE_PREVIEW_STORES && Boolean(user),
    staleTime: 15_000,
  });

  // Track the latest server snapshot as the diff baseline while no save is in
  // flight (external refetches, post-purchase invalidations, first load).
  useEffect(() => {
    if (USE_PREVIEW_STORES || !query.data) return;
    const state = getSyncState(syncStatesRef.current, userId);
    if (state.pending === 0) state.confirmed = query.data;
  }, [query.data, userId]);

  const save = useCallback(
    (next: CalendarData): Promise<CalendarData> => {
      if (USE_PREVIEW_STORES) {
        writePreviewCalendarData(userId, next);
        return Promise.resolve(next);
      }

      const state = getSyncState(syncStatesRef.current, userId);
      state.pending += 1;
      queryClient.setQueryData(queryKey, next);
      const epochAtCall = state.epoch;

      const task = async (): Promise<CalendarData> => {
        if (state.epoch !== epochAtCall) {
          throw state.lastError ?? new Error('Calendar sync was cancelled.');
        }
        const base = state.confirmed;
        if (!base) throw new Error('Calendar data is not ready yet.');
        try {
          await applyCalendarDiff(base, next, timeZone, state.idMap);
          const canonical = await fetchCalendarEvents(timeZone);
          if (state.epoch !== epochAtCall) {
            throw new Error('Calendar sync was cancelled.');
          }
          state.confirmed = canonical;
          state.lastError = null;
          if (state.pending <= 1) {
            queryClient.setQueryData(queryKey, canonical);
          }
          return canonical;
        } catch (error) {
          if (state.epoch !== epochAtCall) throw error;
          state.lastError = error;
          state.epoch += 1;
          state.idMap = new Map();
          // Reconcile with whatever the server actually persisted.
          try {
            const canonical = await fetchCalendarEvents(timeZone);
            if (state.epoch === epochAtCall + 1) {
              state.confirmed = canonical;
              queryClient.setQueryData(queryKey, canonical);
            }
          } catch {
            // Keep the last confirmed snapshot if the refresh also fails.
            if (state.epoch === epochAtCall + 1 && base) {
              state.confirmed = base;
              queryClient.setQueryData(queryKey, base);
            }
          }
          throw error;
        }
      };

      const result = state.queue.then(task, task);
      state.queue = result.then(
        () => undefined,
        () => undefined,
      );
      return result.finally(() => {
        state.pending = Math.max(0, state.pending - 1);
        // Adding/removing events changes which holidays show as already added.
        for (const key of [['calendar-holidays'], ['upcoming-holidays']]) {
          void queryClient.invalidateQueries({ queryKey: key });
        }
      });
    },
    [queryClient, queryKey, timeZone, userId],
  );

  const refresh = useCallback(async (): Promise<void> => {
    if (USE_PREVIEW_STORES) {
      notifyCalendarChange();
      return;
    }
    const state = getSyncState(syncStatesRef.current, userId);
    const epochAtCall = state.epoch;
    const canonical = await fetchCalendarEvents(timeZone);
    if (state.epoch !== epochAtCall) return;
    state.confirmed = canonical;
    if (state.pending === 0) {
      queryClient.setQueryData(queryKey, canonical);
    }
  }, [queryClient, queryKey, timeZone, userId]);

  const retry = useCallback(() => {
    void query.refetch();
  }, [query]);

  if (USE_PREVIEW_STORES) {
    return {
      data: previewData,
      userId,
      isLoading: false,
      loadError: null,
      retry,
      save,
      refresh,
    };
  }

  const hasData = query.data !== undefined;
  const data = query.data ?? EMPTY_CALENDAR;
  const isLoading = !hasData && query.isLoading;
  const loadError =
    !hasData && query.isError
      ? getApiErrorMessage(query.error, tr('Không thể tải lịch và sự kiện. Vui lòng thử lại.'))
      : null;

  return { data, userId, isLoading, loadError, retry, save, refresh };
}
