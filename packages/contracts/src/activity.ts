import { z } from 'zod';
import type { ActivityItemDto } from './reporting';

/** Activity feed contracts (docs/API_SPECIFICATION.md §17). */

export const ACTIVITY_ENTITY_TYPES = [
  'transaction',
  'transfer',
  'account',
  'category',
  'budget',
  'annual_goal',
  'savings_goal',
  'savings_contribution',
  'event',
  'event_expense',
  'shopping_item',
  'recurring_rule',
  'assistant_capture',
  'assistant_event_draft',
  'notification_preference',
  'web_push_subscription',
  'zalo_link',
] as const;
export type ActivityEntityType = (typeof ACTIVITY_ENTITY_TYPES)[number];

export const activityQuerySchema = z.object({
  cursor: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.string().regex(/^\d+$/).optional(),
  ),
  limit: z.preprocess(
    (value) => (value === '' || value === undefined ? undefined : value),
    z.coerce.number().int().min(1).max(100).default(30),
  ),
  entityType: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.enum(ACTIVITY_ENTITY_TYPES).optional(),
  ),
  action: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.string().trim().min(1).max(80).optional(),
  ),
});
export type ActivityQuery = z.infer<typeof activityQuerySchema>;

export interface ActivityListResponse {
  data: ActivityItemDto[];
  pageInfo: { nextCursor: string | null; hasMore: boolean };
}
