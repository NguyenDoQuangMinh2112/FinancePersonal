import { z } from 'zod';
import { dateOnlySchema } from './dates';
import { nonNegativeMoneyInputSchema, positiveMoneyInputSchema } from './money';

/** Calendar events, cost lines, schedule items and checklist (API §9). */

export const EVENT_CATEGORIES = [
  'HOLIDAY',
  'BIRTHDAY',
  'ANNIVERSARY',
  'TRAVEL',
  'APPOINTMENT',
  'DEADLINE',
  'PERSONAL',
  'OTHER',
] as const;
export type EventCategory = (typeof EVENT_CATEGORIES)[number];
export const eventCategorySchema = z.enum(EVENT_CATEGORIES);

export const EVENT_STATUSES = [
  'PLANNED',
  'CONFIRMED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];
export const eventStatusSchema = z.enum(EVENT_STATUSES);

export const EVENT_REMINDER_MINUTES = [0, 15, 60, 1440, 10080] as const;
export const eventReminderMinutesSchema = z
  .union([z.literal(0), z.literal(15), z.literal(60), z.literal(1440), z.literal(10080)])
  .nullable();

export const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

/** ISO-8601 UTC/offset timestamp, e.g. 2027-01-15T00:00:00.000Z. */
export const isoTimestampSchema = z
  .string()
  .regex(ISO_TIMESTAMP_PATTERN, 'Expected an ISO-8601 timestamp with timezone')
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Expected a valid timestamp');

const eventTitleSchema = z.string().trim().min(1).max(120);
const eventDescriptionSchema = z.string().max(2000);
const eventLocationSchema = z.string().trim().max(120);
const eventNotesSchema = z.string().max(2000);

export const eventTitleMax = 120;
export const costLineTitleSchema = z.string().trim().min(1).max(120);
export const costLineNotesSchema = z.string().max(300);
export const scheduleTitleSchema = z.string().trim().min(1).max(160);
export const checklistTitleSchema = z.string().trim().min(1).max(160);

const createEventCostLineSchema = z.object({
  title: costLineTitleSchema,
  categoryId: z.uuid().nullable().optional(),
  plannedAmount: nonNegativeMoneyInputSchema,
  notes: costLineNotesSchema.nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).optional(),
});

export const createEventSchema = z
  .object({
    title: eventTitleSchema,
    description: eventDescriptionSchema.nullable().optional(),
    location: eventLocationSchema.nullable().optional(),
    category: eventCategorySchema.default('OTHER'),
    startAt: isoTimestampSchema,
    endAt: isoTimestampSchema,
    allDay: z.boolean().default(false),
    status: eventStatusSchema.default('PLANNED'),
    reminderMinutesBefore: eventReminderMinutesSchema.optional(),
    notes: eventNotesSchema.nullable().optional(),
    costLines: z.array(createEventCostLineSchema).max(50).optional(),
    estimatedBudget: nonNegativeMoneyInputSchema.optional(),
  })
  .superRefine((value, ctx) => {
    if (value.costLines !== undefined && value.estimatedBudget !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['costLines'],
        message: 'Provide either costLines or estimatedBudget, not both',
      });
    }
  });
export type CreateEventInput = z.infer<typeof createEventSchema>;

export const updateEventSchema = z.object({
  title: eventTitleSchema.optional(),
  description: eventDescriptionSchema.nullable().optional(),
  location: eventLocationSchema.nullable().optional(),
  category: eventCategorySchema.optional(),
  startAt: isoTimestampSchema.optional(),
  endAt: isoTimestampSchema.optional(),
  allDay: z.boolean().optional(),
  status: eventStatusSchema.optional(),
  reminderMinutesBefore: eventReminderMinutesSchema.optional(),
  notes: eventNotesSchema.nullable().optional(),
});
export type UpdateEventInput = z.infer<typeof updateEventSchema>;

export const eventListQuerySchema = z.object({
  from: z.preprocess((value) => (value === '' ? undefined : value), isoTimestampSchema.optional()),
  to: z.preprocess((value) => (value === '' ? undefined : value), isoTimestampSchema.optional()),
  category: z.preprocess((value) => (value === '' ? undefined : value), eventCategorySchema.optional()),
  status: z.preprocess((value) => (value === '' ? undefined : value), eventStatusSchema.optional()),
  q: z.preprocess((value) => (value === '' ? undefined : value), z.string().trim().max(120).optional()),
});
export type EventListQuery = z.infer<typeof eventListQuerySchema>;

export const createEventExpenseSchema = z.object({
  title: costLineTitleSchema,
  categoryId: z.uuid().nullable().optional(),
  plannedAmount: nonNegativeMoneyInputSchema,
  notes: costLineNotesSchema.nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).optional(),
});
export type CreateEventExpenseInput = z.infer<typeof createEventExpenseSchema>;

export const updateEventExpenseSchema = z.object({
  title: costLineTitleSchema.optional(),
  categoryId: z.uuid().nullable().optional(),
  plannedAmount: nonNegativeMoneyInputSchema.optional(),
  notes: costLineNotesSchema.nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).optional(),
});
export type UpdateEventExpenseInput = z.infer<typeof updateEventExpenseSchema>;

export const linkTransactionSchema = z.object({
  transactionId: z.uuid(),
});

export const createExpenseFromLineSchema = z.object({
  amount: positiveMoneyInputSchema,
  categoryId: z.uuid().optional(),
  accountId: z.uuid(),
  transactionDate: dateOnlySchema,
  description: z.string().trim().min(1).max(200).optional(),
  notes: z.string().max(2000).nullable().optional(),
});
export type CreateExpenseFromLineInput = z.infer<typeof createExpenseFromLineSchema>;

export const createScheduleItemSchema = z.object({
  title: scheduleTitleSchema,
  startAt: isoTimestampSchema,
  endAt: isoTimestampSchema.nullable().optional(),
  location: z.string().trim().max(200).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).optional(),
});
export type CreateScheduleItemInput = z.infer<typeof createScheduleItemSchema>;

export const updateScheduleItemSchema = z.object({
  title: scheduleTitleSchema.optional(),
  startAt: isoTimestampSchema.optional(),
  endAt: isoTimestampSchema.nullable().optional(),
  location: z.string().trim().max(200).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).optional(),
});
export type UpdateScheduleItemInput = z.infer<typeof updateScheduleItemSchema>;

export const createChecklistItemSchema = z.object({
  title: checklistTitleSchema,
  dueDate: dateOnlySchema.nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).optional(),
});
export type CreateChecklistItemInput = z.infer<typeof createChecklistItemSchema>;

export const updateChecklistItemSchema = z.object({
  title: checklistTitleSchema.optional(),
  isDone: z.boolean().optional(),
  dueDate: dateOnlySchema.nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).optional(),
});
export type UpdateChecklistItemInput = z.infer<typeof updateChecklistItemSchema>;

export interface EventDto {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  category: EventCategory;
  startAt: string;
  endAt: string;
  allDay: boolean;
  status: EventStatus;
  reminderMinutesBefore: number | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EventSummaryDto extends EventDto {
  estimatedCost: string;
  actualCost: string;
  checklist: { done: number; total: number };
  shoppingCount: number;
}

export interface EventCostLineDto {
  id: string;
  title: string;
  category: { id: string; name: string; icon: string | null; color: string | null } | null;
  plannedAmount: string;
  actualAmount: string;
  variance: string;
  transaction: {
    id: string;
    type: string;
    amount: string;
    refundedAmount: string;
    transactionDate: string;
    description: string;
    account: { id: string; name: string };
  } | null;
  notes: string | null;
  sortOrder: number;
}

export interface EventScheduleItemDto {
  id: string;
  title: string;
  startAt: string;
  endAt: string | null;
  location: string | null;
  notes: string | null;
  sortOrder: number;
}

export interface EventChecklistItemDto {
  id: string;
  title: string;
  isDone: boolean;
  dueDate: string | null;
  sortOrder: number;
}

export interface EventShoppingItemDto {
  id: string;
  name: string;
  status: string;
  estimatedPrice: string | null;
  actualPrice: string | null;
  plannedPurchaseDate: string | null;
  priority: string;
}

export interface EventDetailDto extends EventSummaryDto {
  costLines: EventCostLineDto[];
  totals: {
    estimatedCost: string;
    actualCost: string;
    variance: string;
    utilizationPercent: string | null;
  };
  scheduleItems: EventScheduleItemDto[];
  checklistItems: EventChecklistItemDto[];
  shoppingItems: EventShoppingItemDto[];
  attachments: Array<{
    id: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    createdAt: string;
  }>;
}

export interface EventListResponse {
  data: EventSummaryDto[];
}
