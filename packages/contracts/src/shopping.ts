import { z } from 'zod';
import { paginationQueryShape } from './common';
import { dateOnlySchema } from './dates';
import { nonNegativeMoneyInputSchema, positiveMoneyInputSchema } from './money';

/** Shopping planner contracts (docs/API_SPECIFICATION.md §10). */

export const SHOPPING_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'] as const;
export type ShoppingPriority = (typeof SHOPPING_PRIORITIES)[number];
export const shoppingPrioritySchema = z.enum(SHOPPING_PRIORITIES);

export const SHOPPING_STATUSES = ['PLANNED', 'PURCHASED', 'CANCELLED'] as const;
export type ShoppingStatus = (typeof SHOPPING_STATUSES)[number];
export const shoppingStatusSchema = z.enum(SHOPPING_STATUSES);

export const SHOPPING_SORTS = ['planned_asc', 'priority_desc', 'price_desc'] as const;
export type ShoppingSort = (typeof SHOPPING_SORTS)[number];
export const shoppingSortSchema = z.enum(SHOPPING_SORTS);

const shoppingNameSchema = z.string().trim().min(1).max(140);
const shoppingUrlSchema = z.url().max(2048);

export const shoppingListQuerySchema = z.object({
  status: z.preprocess(
    (value) => (value === '' ? undefined : value),
    shoppingStatusSchema.optional(),
  ),
  priority: z.preprocess(
    (value) => (value === '' ? undefined : value),
    shoppingPrioritySchema.optional(),
  ),
  eventId: z.preprocess((value) => (value === '' ? undefined : value), z.uuid().optional()),
  savingsGoalId: z.preprocess((value) => (value === '' ? undefined : value), z.uuid().optional()),
  from: z.preprocess((value) => (value === '' ? undefined : value), dateOnlySchema.optional()),
  to: z.preprocess((value) => (value === '' ? undefined : value), dateOnlySchema.optional()),
  search: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.string().trim().min(1).max(140).optional(),
  ),
  sort: z.preprocess(
    (value) => (value === '' ? undefined : value),
    shoppingSortSchema.default('planned_asc'),
  ),
  ...paginationQueryShape,
});
export type ShoppingListQuery = z.infer<typeof shoppingListQuerySchema>;

export const createShoppingItemSchema = z.object({
  name: shoppingNameSchema,
  url: shoppingUrlSchema.nullable().optional(),
  estimatedPrice: nonNegativeMoneyInputSchema.nullable().optional(),
  plannedPurchaseDate: dateOnlySchema.nullable().optional(),
  priority: shoppingPrioritySchema.optional(),
  eventId: z.uuid().nullable().optional(),
  savingsGoalId: z.uuid().nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});
export type CreateShoppingItemInput = z.infer<typeof createShoppingItemSchema>;

export const updateShoppingItemSchema = z.object({
  name: shoppingNameSchema.optional(),
  url: shoppingUrlSchema.nullable().optional(),
  estimatedPrice: nonNegativeMoneyInputSchema.nullable().optional(),
  actualPrice: positiveMoneyInputSchema.optional(),
  plannedPurchaseDate: dateOnlySchema.nullable().optional(),
  priority: shoppingPrioritySchema.optional(),
  status: z.enum(['PLANNED', 'CANCELLED']).optional(),
  eventId: z.uuid().nullable().optional(),
  savingsGoalId: z.uuid().nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});
export type UpdateShoppingItemInput = z.infer<typeof updateShoppingItemSchema>;

export const markPurchasedSchema = z.object({
  actualPrice: positiveMoneyInputSchema,
  accountId: z.uuid(),
  categoryId: z.uuid(),
  purchaseDate: dateOnlySchema,
});
export type MarkPurchasedInput = z.infer<typeof markPurchasedSchema>;

export interface ShoppingItemDto {
  id: string;
  name: string;
  url: string | null;
  estimatedPrice: string | null;
  actualPrice: string | null;
  plannedPurchaseDate: string | null;
  priority: ShoppingPriority;
  status: ShoppingStatus;
  notes: string | null;
  event: { id: string; title: string } | null;
  savingsGoal: { id: string; name: string } | null;
  transactionId: string | null;
  purchasedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ShoppingSummaryDto {
  plannedEstimatedTotal: string;
  overdueCount: number;
  purchasedActualThisMonth: string;
}

export interface ShoppingListResponse {
  data: ShoppingItemDto[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
  summary: ShoppingSummaryDto;
}

// ---------------------------------------------------------------------------
// Milo purchase evaluation (POST /shopping-items/:id/ai-evaluate)
// ---------------------------------------------------------------------------

export const SHOPPING_VERDICTS = ['BUY_NOW', 'WAIT_NEXT_MONTH', 'SAVE_WEEKLY'] as const;
export type ShoppingVerdict = (typeof SHOPPING_VERDICTS)[number];

export interface ShoppingAiEvaluateResponse {
  itemId: string;
  verdict: ShoppingVerdict;
  /** Canonical money string when the verdict is SAVE_WEEKLY. */
  weeklySavingTarget?: string;
  impactSummary: {
    price: string;
    balanceAfterPurchase: string;
    balanceImpactPercent: string | null;
    budgetRemainingAfter: string | null;
    budgetImpactPercent: string | null;
    upcomingHoliday: { title: string; daysUntil: number } | null;
  };
  miloAdvice: string;
  miloMood: 'happy' | 'encouragement' | 'warning' | 'sad';
  cached: boolean;
}
