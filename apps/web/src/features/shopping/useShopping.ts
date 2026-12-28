import { tr } from '@/lib/i18n';
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { DEFAULT_TIMEZONE, type ShoppingItemDto } from '@finmate/contracts';
import { loadCalendarData } from '@/features/calendar/calendar-storage';
import { writePreviewCalendarData } from '@/features/calendar/useCalendar';
import { useAuth } from '@/features/auth/auth-context';
import { TRANSACTION_INVALIDATION_PREFIXES } from '@/features/transactions/api';
import { apiRequest, getApiErrorMessage } from '@/lib/api-client';
import { createPreviewId } from '@/lib/preview-id';
import { USE_PREVIEW_STORES } from '@/lib/runtime-mode';
import { PREVIEW_EXPENSE_CATEGORIES } from './purchase-options';
import { applyShoppingDiff, fetchShoppingData } from './shopping-api';
import {
  SHOPPING_UPDATED_EVENT,
  loadShoppingData,
  saveShoppingData,
  shoppingStorageKey,
} from './shopping-storage';
import type { ShoppingData, ShoppingItem } from './types';

/** Purchases create/delete an expense; shopping itself was just refreshed by the queue. */
function invalidatePurchaseQueries(queryClient: QueryClient): void {
  for (const queryKey of TRANSACTION_INVALIDATION_PREFIXES) {
    if (queryKey[0] !== 'shopping') void queryClient.invalidateQueries({ queryKey: [...queryKey] });
  }
}

interface CachedSnapshot {
  raw: string | null;
  data: ShoppingData;
}

const EMPTY_SHOPPING: ShoppingData = { items: [] };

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

function readSnapshot(userId: string): ShoppingData {
  const raw = safeGetItem(shoppingStorageKey(userId));
  const cached = snapshotCache.get(userId);
  if (cached && cached.raw === raw) return cached.data;
  const data = loadShoppingData(userId);
  snapshotCache.set(userId, { raw, data });
  return data;
}

function notifyShoppingChange(): void {
  for (const listener of listeners) listener();
}

function subscribeToShopping(listener: () => void): () => void {
  listeners.add(listener);

  if (!detachListeners) {
    const handleChange = () => notifyShoppingChange();
    window.addEventListener(SHOPPING_UPDATED_EVENT, handleChange);
    window.addEventListener('storage', handleChange);
    window.addEventListener('focus', handleChange);

    detachListeners = () => {
      window.removeEventListener(SHOPPING_UPDATED_EVENT, handleChange);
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

/** Purchase form values forwarded by the shopping page. */
export interface ShoppingPurchaseDetails {
  actualPrice: number;
  purchasedAt: string;
  fundingAccount: string;
  expenseCategory: string;
}

interface ShoppingSyncState {
  confirmed: ShoppingData | null;
  idMap: Map<string, string>;
  epoch: number;
  lastError: unknown;
  queue: Promise<unknown>;
  pending: number;
}

function getSyncState(states: Map<string, ShoppingSyncState>, userId: string): ShoppingSyncState {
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

interface UseShoppingResult {
  data: ShoppingData;
  userId: string;
  isLoading: boolean;
  loadError: string | null;
  retry: () => void;
  /** Persists the snapshot; returns the canonical server state. Rejects on API failures. */
  save: (next: ShoppingData) => Promise<ShoppingData>;
  /** Marks an item purchased (creates the matching EXPENSE ± event cost line). */
  markPurchased: (item: ShoppingItem, details: ShoppingPurchaseDetails) => Promise<ShoppingData>;
  /** Reverts a purchase and removes the auto-created event cost line/transaction. */
  revertPurchase: (item: ShoppingItem) => Promise<ShoppingData>;
  /** Re-reads shopping state from the API. */
  refresh: () => Promise<void>;
}

/**
 * Shopping Planner data source.
 *
 * - Dev/build: TanStack Query loads `/shopping-items`; edits are written
 *   optimistically to the query cache and persisted by diffing against the
 *   last confirmed server snapshot; purchase/revert use the dedicated atomic
 *   endpoints and invalidate the calendar so linked event cost lines refresh.
 * - Unit tests (`USE_PREVIEW_STORES`): per-user localStorage preview store whose
 *   purchases only update the local item and an event cost line copy.
 */
export function useShopping(): UseShoppingResult {
  const { user } = useAuth();
  const userId = user?.id ?? 'preview-guest';
  const timeZone = user?.timezone ?? DEFAULT_TIMEZONE;
  const queryClient = useQueryClient();
  const syncStatesRef = useRef<Map<string, ShoppingSyncState>>(new Map());

  const previewData = useSyncExternalStore(
    subscribeToShopping,
    () => readSnapshot(userId),
    () => readSnapshot(userId),
  );

  const queryKey = useMemo(() => ['shopping', userId, timeZone] as const, [timeZone, userId]);
  const query = useQuery({
    queryKey,
    queryFn: () => fetchShoppingData(timeZone),
    enabled: !USE_PREVIEW_STORES && Boolean(user),
    staleTime: 15_000,
  });

  useEffect(() => {
    if (USE_PREVIEW_STORES || !query.data) return;
    const state = getSyncState(syncStatesRef.current, userId);
    if (state.pending === 0) state.confirmed = query.data;
  }, [query.data, userId]);

  const runQueued = useCallback(
    <T>(
      userIdAtCall: string,
      run: () => Promise<{ canonical: ShoppingData; result: T }>,
      optimistic?: ShoppingData,
    ): Promise<T> => {
      const state = getSyncState(syncStatesRef.current, userIdAtCall);
      state.pending += 1;
      if (optimistic) queryClient.setQueryData(queryKey, optimistic);
      const epochAtCall = state.epoch;

      const task = async (): Promise<T> => {
        if (state.epoch !== epochAtCall) {
          throw state.lastError ?? new Error('Shopping sync was cancelled.');
        }
        try {
          const { canonical, result } = await run();
          if (state.epoch !== epochAtCall) {
            throw new Error('Shopping sync was cancelled.');
          }
          state.confirmed = canonical;
          state.lastError = null;
          if (state.pending <= 1) {
            queryClient.setQueryData(queryKey, canonical);
          }
          return result;
        } catch (error) {
          if (state.epoch !== epochAtCall) throw error;
          state.lastError = error;
          state.epoch += 1;
          state.idMap = new Map();
          try {
            const canonical = await fetchShoppingData(timeZone);
            if (state.epoch === epochAtCall + 1) {
              state.confirmed = canonical;
              queryClient.setQueryData(queryKey, canonical);
            }
          } catch {
            // Keep the last confirmed snapshot if the refresh also fails.
            if (state.epoch === epochAtCall + 1) {
              queryClient.setQueryData(queryKey, state.confirmed ?? EMPTY_SHOPPING);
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
      });
    },
    [queryClient, queryKey, timeZone],
  );

  const save = useCallback(
    (next: ShoppingData): Promise<ShoppingData> => {
      if (USE_PREVIEW_STORES) {
        saveShoppingData(userId, next);
        notifyShoppingChange();
        return Promise.resolve(next);
      }

      const state = getSyncState(syncStatesRef.current, userId);
      return runQueued(
        userId,
        async () => {
          const base = state.confirmed;
          if (!base) throw new Error('Shopping data is not ready yet.');
          await applyShoppingDiff(base, next, timeZone, state.idMap);
          const canonical = await fetchShoppingData(timeZone);
          return { canonical, result: canonical };
        },
        next,
      );
    },
    [runQueued, timeZone, userId],
  );

  const markPurchased = useCallback(
    async (item: ShoppingItem, details: ShoppingPurchaseDetails): Promise<ShoppingData> => {
      if (USE_PREVIEW_STORES) {
        return purchaseInPreview(userId, item, details);
      }
      const result = await runQueued(userId, async () => {
        await apiRequest<{ item: ShoppingItemDto; transaction: unknown }>(
          `/shopping-items/${item.id}/mark-purchased`,
          {
            method: 'POST',
            body: {
              actualPrice: String(Math.max(1, Math.round(details.actualPrice))),
              accountId: details.fundingAccount,
              categoryId: details.expenseCategory,
              purchaseDate: details.purchasedAt,
            },
          },
        );
        const canonical = await fetchShoppingData(timeZone);
        return { canonical, result: canonical };
      });
      invalidatePurchaseQueries(queryClient);
      return result;
    },
    [queryClient, runQueued, timeZone, userId],
  );

  const revertPurchase = useCallback(
    async (item: ShoppingItem): Promise<ShoppingData> => {
      if (USE_PREVIEW_STORES) {
        return revertInPreview(userId, item);
      }
      const result = await runQueued(userId, async () => {
        await apiRequest<{ item: ShoppingItemDto }>(`/shopping-items/${item.id}/revert-purchase`, {
          method: 'POST',
        });
        const canonical = await fetchShoppingData(timeZone);
        return { canonical, result: canonical };
      });
      invalidatePurchaseQueries(queryClient);
      return result;
    },
    [queryClient, runQueued, timeZone, userId],
  );

  const refresh = useCallback(async (): Promise<void> => {
    if (USE_PREVIEW_STORES) {
      notifyShoppingChange();
      return;
    }
    const state = getSyncState(syncStatesRef.current, userId);
    const epochAtCall = state.epoch;
    const canonical = await fetchShoppingData(timeZone);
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
      markPurchased,
      revertPurchase,
      refresh,
    };
  }

  const hasData = query.data !== undefined;
  const data = query.data ?? EMPTY_SHOPPING;
  const isLoading = !hasData && query.isLoading;
  const loadError =
    !hasData && query.isError
      ? getApiErrorMessage(query.error, tr('Không thể tải kế hoạch mua sắm. Vui lòng thử lại.'))
      : null;

  return {
    data,
    userId,
    isLoading,
    loadError,
    retry,
    save,
    markPurchased,
    revertPurchase,
    refresh,
  };
}

/** Preview-only purchase: updates the item and adds a local event cost line. */
function purchaseInPreview(
  userId: string,
  item: ShoppingItem,
  details: ShoppingPurchaseDetails,
): Promise<ShoppingData> {
  const current = readSnapshot(userId);
  let eventCostLineId: string | null = null;

  if (item.eventId) {
    const calendar = loadCalendarData(userId);
    const linkedEvent = calendar.events.find((event) => event.id === item.eventId);
    if (linkedEvent) {
      eventCostLineId = createPreviewId('ev-cost');
      const categoryLabel = PREVIEW_EXPENSE_CATEGORIES.find(
        (option) => option.value === details.expenseCategory,
      )?.label;
      writePreviewCalendarData(userId, {
        events: calendar.events.map((event) =>
          event.id === linkedEvent.id
            ? {
                ...event,
                costLines: [
                  ...event.costLines,
                  {
                    id: eventCostLineId as string,
                    title: item.name,
                    ...(categoryLabel ? { category: categoryLabel } : {}),
                    plannedAmount: item.estimatedPrice,
                    actualAmount: details.actualPrice,
                  },
                ],
              }
            : event,
        ),
      });
    }
  }

  const next: ShoppingData = {
    items: current.items.map((entry) =>
      entry.id === item.id
        ? {
            ...entry,
            status: 'PURCHASED' as const,
            actualPrice: details.actualPrice,
            purchasedAt: details.purchasedAt,
            ...(eventCostLineId ? { eventCostLineId } : {}),
          }
        : entry,
    ),
  };
  saveShoppingData(userId, next);
  notifyShoppingChange();
  return Promise.resolve(next);
}

/** Preview-only revert: resets the item and removes the local event cost line. */
function revertInPreview(userId: string, item: ShoppingItem): Promise<ShoppingData> {
  const current = readSnapshot(userId);

  if (item.eventId && item.eventCostLineId) {
    const calendar = loadCalendarData(userId);
    if (calendar.events.some((event) => event.id === item.eventId)) {
      writePreviewCalendarData(userId, {
        events: calendar.events.map((event) =>
          event.id === item.eventId
            ? {
                ...event,
                costLines: event.costLines.filter((line) => line.id !== item.eventCostLineId),
              }
            : event,
        ),
      });
    }
  }

  const next: ShoppingData = {
    items: current.items.map((entry) =>
      entry.id === item.id
        ? {
            ...entry,
            status: 'PLANNED' as const,
            actualPrice: null,
            purchasedAt: null,
            eventCostLineId: null,
          }
        : entry,
    ),
  };
  saveShoppingData(userId, next);
  notifyShoppingChange();
  return Promise.resolve(next);
}
