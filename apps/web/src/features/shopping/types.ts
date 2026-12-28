import { tr } from '@/lib/i18n';
/**
 * Preview data model for the Shopping Planner (docs/PRD.md §6.9).
 *
 * Planned purchases never affect balances or reports until marked purchased.
 * In this browser preview a purchase only updates the item; wiring to the API
 * will additionally create exactly one EXPENSE transaction and an event cost
 * line when the item is event-linked.
 */

export type ShoppingPriority = 'LOW' | 'MEDIUM' | 'HIGH';

export type ShoppingStatus = 'PLANNED' | 'PURCHASED' | 'CANCELLED';

export type ShoppingSort = 'DATE_ASC' | 'PRIORITY' | 'PRICE_DESC';

export interface ShoppingItem {
  id: string;
  name: string;
  url?: string;
  estimatedPrice: number;
  /** Present only while `status === 'PURCHASED'`. */
  actualPrice: number | null;
  /** Optional planned purchase date as `YYYY-MM-DD`. */
  plannedDate: string | null;
  priority: ShoppingPriority;
  eventId: string | null;
  savingsGoalId: string | null;
  notes?: string;
  status: ShoppingStatus;
  /** Purchase date as `YYYY-MM-DD` while purchased. */
  purchasedAt: string | null;
  /**
   * Preview-only link to the auto-created event cost line for an event-linked
   * purchase, so reverting can remove exactly that line.
   */
  eventCostLineId?: string | null;
  createdAt: string;
}

export interface ShoppingData {
  items: ShoppingItem[];
}

export const SHOPPING_PRIORITY_LABELS: Record<ShoppingPriority, string> = {
  LOW: tr('Thấp'),
  MEDIUM: tr('Trung bình'),
  HIGH: tr('Cao'),
};

export const SHOPPING_PRIORITY_OPTIONS: ReadonlyArray<{
  value: ShoppingPriority;
  label: string;
}> = (Object.keys(SHOPPING_PRIORITY_LABELS) as ShoppingPriority[]).map((value) => ({
  value,
  label: SHOPPING_PRIORITY_LABELS[value],
}));

export const SHOPPING_STATUS_LABELS: Record<ShoppingStatus, string> = {
  PLANNED: tr('Đang lên kế hoạch'),
  PURCHASED: tr('Đã mua'),
  CANCELLED: tr('Đã huỷ'),
};

export const SHOPPING_STATUS_OPTIONS: ReadonlyArray<{ value: ShoppingStatus; label: string }> = (
  Object.keys(SHOPPING_STATUS_LABELS) as ShoppingStatus[]
).map((value) => ({ value, label: SHOPPING_STATUS_LABELS[value] }));

export const SHOPPING_SORT_OPTIONS: ReadonlyArray<{ value: ShoppingSort; label: string }> = [
  { value: 'DATE_ASC', label: tr('Ngày dự kiến gần nhất') },
  { value: 'PRIORITY', label: tr('Ưu tiên cao trước') },
  { value: 'PRICE_DESC', label: tr('Giá cao trước') },
];
