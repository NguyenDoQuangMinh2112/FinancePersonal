import type { ShoppingItem, ShoppingSort, ShoppingStatus } from './types';

export interface ShoppingSummary {
  totalItems: number;
  plannedItems: number;
  purchasedItems: number;
  cancelledItems: number;
  /** Sum of estimated prices for items still `PLANNED`. */
  plannedTotal: number;
  overdueCount: number;
  /** Actual amount spent this calendar month on `PURCHASED` items. */
  purchasedThisMonth: number;
  purchasedThisMonthCount: number;
  /** Difference between estimated and actual price on purchased items. */
  savingsOnPurchases: number;
  /** Share of active (non-cancelled) items already purchased. */
  purchasedSharePct: number;
}

export function isShoppingItemOverdue(item: ShoppingItem, today: string): boolean {
  return item.status === 'PLANNED' && item.plannedDate !== null && item.plannedDate < today;
}

function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

/** Case- and diacritic-insensitive search across an item's name, notes and URL. */
export function matchesShoppingSearch(item: ShoppingItem, query: string): boolean {
  const normalizedQuery = normalizeSearchText(query.trim());
  if (!normalizedQuery) return true;
  return [item.name, item.notes ?? '', item.url ?? ''].some((value) =>
    normalizeSearchText(value).includes(normalizedQuery),
  );
}

export function summarizeShopping(items: ShoppingItem[], today: string): ShoppingSummary {
  const monthPrefix = today.slice(0, 7);
  let plannedItems = 0;
  let purchasedItems = 0;
  let cancelledItems = 0;
  let plannedTotal = 0;
  let overdueCount = 0;
  let purchasedThisMonth = 0;
  let purchasedThisMonthCount = 0;
  let savingsOnPurchases = 0;

  for (const item of items) {
    if (item.status === 'PLANNED') {
      plannedItems += 1;
      plannedTotal += item.estimatedPrice;
      if (isShoppingItemOverdue(item, today)) overdueCount += 1;
    } else if (item.status === 'PURCHASED') {
      purchasedItems += 1;
      const actual = item.actualPrice ?? item.estimatedPrice;
      if (item.purchasedAt && item.purchasedAt.slice(0, 7) === monthPrefix) {
        purchasedThisMonth += actual;
        purchasedThisMonthCount += 1;
      }
      savingsOnPurchases += Math.max(0, item.estimatedPrice - actual);
    } else {
      cancelledItems += 1;
    }
  }

  const activeCount = plannedItems + purchasedItems;
  const purchasedSharePct = activeCount > 0 ? Math.round((purchasedItems / activeCount) * 100) : 0;

  return {
    totalItems: items.length,
    plannedItems,
    purchasedItems,
    cancelledItems,
    plannedTotal,
    overdueCount,
    purchasedThisMonth,
    purchasedThisMonthCount,
    savingsOnPurchases,
    purchasedSharePct,
  };
}

/**
 * `plannedTotal` (the "Tổng dự kiến" tile) once the item form is saved: the item's old estimate
 * leaves the total only if it was PLANNED, and the new estimate counts only while PLANNED.
 */
export function plannedTotalAfterSave(
  currentTotal: number,
  item: Pick<ShoppingItem, 'status' | 'estimatedPrice'> | null,
  nextStatus: ShoppingStatus,
  nextPrice: number,
): number {
  const before = item?.status === 'PLANNED' ? item.estimatedPrice : 0;
  const after = nextStatus === 'PLANNED' ? nextPrice : 0;
  return currentTotal - before + after;
}

const PRIORITY_RANK: Record<ShoppingItem['priority'], number> = {
  HIGH: 0,
  MEDIUM: 1,
  LOW: 2,
};

function plannedDateSortKey(item: ShoppingItem): string {
  return item.plannedDate ?? '9999-12-31';
}

function statusRank(item: ShoppingItem): number {
  if (item.status === 'PLANNED') return 0;
  if (item.status === 'PURCHASED') return 1;
  return 2;
}

export function sortShoppingItems(items: ShoppingItem[], sort: ShoppingSort): ShoppingItem[] {
  const list = items.slice();
  if (sort === 'PRIORITY') {
    return list.sort(
      (a, b) =>
        statusRank(a) - statusRank(b) ||
        PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
        plannedDateSortKey(a).localeCompare(plannedDateSortKey(b)) ||
        a.name.localeCompare(b.name),
    );
  }
  if (sort === 'PRICE_DESC') {
    return list.sort(
      (a, b) =>
        statusRank(a) - statusRank(b) ||
        b.estimatedPrice - a.estimatedPrice ||
        a.name.localeCompare(b.name),
    );
  }
  return list.sort(
    (a, b) =>
      plannedDateSortKey(a).localeCompare(plannedDateSortKey(b)) ||
      statusRank(a) - statusRank(b) ||
      PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
      a.name.localeCompare(b.name),
  );
}
