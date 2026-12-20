import { isValidDateKey } from '@/features/calendar/date-utils';
import { createSeedShoppingData } from './seed-data';
import {
  SHOPPING_PRIORITY_OPTIONS,
  SHOPPING_STATUS_OPTIONS,
  type ShoppingData,
  type ShoppingItem,
  type ShoppingPriority,
  type ShoppingStatus,
} from './types';

const SHOPPING_STORAGE_PREFIX = 'finmate.preview.shopping.v1:';

/** Fired after this tab writes shopping data so mounted pages refresh immediately. */
export const SHOPPING_UPDATED_EVENT = 'finmate:preview-shopping-updated';

const MAX_MONEY = 1_000_000_000_000;
const PRIORITY_VALUES = SHOPPING_PRIORITY_OPTIONS.map((option) => option.value);
const STATUS_VALUES = SHOPPING_STATUS_OPTIONS.map((option) => option.value);

export function shoppingStorageKey(userId: string): string {
  return `${SHOPPING_STORAGE_PREFIX}${userId}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function optionalText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function positiveMoney(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > MAX_MONEY) {
    return null;
  }
  return Math.round(value);
}

function nullableId(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

function parseItem(value: unknown): ShoppingItem | null {
  if (!isRecord(value)) return null;
  const { id, name, createdAt } = value;
  if (typeof id !== 'string' || !id) return null;
  if (typeof name !== 'string' || !name.trim()) return null;
  if (typeof createdAt !== 'string') return null;
  if (
    typeof value.priority !== 'string' ||
    !PRIORITY_VALUES.includes(value.priority as ShoppingPriority)
  ) {
    return null;
  }
  if (typeof value.status !== 'string' || !STATUS_VALUES.includes(value.status as ShoppingStatus)) {
    return null;
  }
  const estimatedPrice = positiveMoney(value.estimatedPrice);
  if (estimatedPrice === null) return null;

  let plannedDate: string | null = null;
  if (typeof value.plannedDate === 'string' && value.plannedDate) {
    if (!isValidDateKey(value.plannedDate)) return null;
    plannedDate = value.plannedDate;
  }

  const status = value.status as ShoppingStatus;
  let actualPrice: number | null = null;
  let purchasedAt: string | null = null;
  if (status === 'PURCHASED') {
    actualPrice = positiveMoney(value.actualPrice);
    if (actualPrice === null) return null;
    if (typeof value.purchasedAt !== 'string' || !isValidDateKey(value.purchasedAt)) return null;
    purchasedAt = value.purchasedAt;
  }

  const url = optionalText(value.url);
  const notes = optionalText(value.notes);

  return {
    id,
    name,
    ...(url ? { url } : {}),
    estimatedPrice,
    actualPrice,
    plannedDate,
    priority: value.priority as ShoppingPriority,
    eventId: nullableId(value.eventId),
    savingsGoalId: nullableId(value.savingsGoalId),
    ...(notes ? { notes } : {}),
    status,
    purchasedAt,
    ...(nullableId(value.eventCostLineId)
      ? { eventCostLineId: nullableId(value.eventCostLineId) }
      : {}),
    createdAt,
  };
}

/** Loads per-user preview shopping items; missing or corrupt records start from the demo seed. */
export function loadShoppingData(userId: string): ShoppingData {
  const fallback = createSeedShoppingData();
  try {
    const raw = window.localStorage.getItem(shoppingStorageKey(userId));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed) || !Array.isArray(parsed.items)) return fallback;
    const items = parsed.items.flatMap((entry): ShoppingItem[] => {
      const item = parseItem(entry);
      return item ? [item] : [];
    });
    return { items };
  } catch {
    return fallback;
  }
}

export function saveShoppingData(userId: string, data: ShoppingData): void {
  try {
    window.localStorage.setItem(shoppingStorageKey(userId), JSON.stringify(data));
  } catch {
    // Storage may be unavailable (private mode/quota); the in-memory view still works.
  }
}
