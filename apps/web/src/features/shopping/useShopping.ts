import { useCallback, useSyncExternalStore } from 'react';
import { useAuth } from '@/features/auth/auth-context';
import {
  SHOPPING_UPDATED_EVENT,
  loadShoppingData,
  saveShoppingData,
  shoppingStorageKey,
} from './shopping-storage';
import type { ShoppingData } from './types';

interface CachedSnapshot {
  raw: string | null;
  data: ShoppingData;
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

interface UseShoppingResult {
  data: ShoppingData;
  userId: string;
  save: (next: ShoppingData) => void;
}

/** Per-user preview store for shopping planner items. */
export function useShopping(): UseShoppingResult {
  const { user } = useAuth();
  const userId = user?.id ?? 'preview-guest';

  const data = useSyncExternalStore(
    subscribeToShopping,
    () => readSnapshot(userId),
    () => readSnapshot(userId),
  );

  const save = useCallback(
    (next: ShoppingData) => {
      saveShoppingData(userId, next);
      notifyShoppingChange();
    },
    [userId],
  );

  return { data, userId, save };
}
