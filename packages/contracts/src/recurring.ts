import { z } from 'zod';
import { paginationQueryShape } from './common';
import { dateOnlySchema } from './dates';
import { positiveMoneyInputSchema } from './money';

/** Recurring transaction templates (docs/API_SPECIFICATION.md §11). */

export const RECURRING_FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'] as const;
export type RecurringFrequency = (typeof RECURRING_FREQUENCIES)[number];
export const recurringFrequencySchema = z.enum(RECURRING_FREQUENCIES);

export const RECURRING_TYPES = ['INCOME', 'EXPENSE'] as const;
export type RecurringType = (typeof RECURRING_TYPES)[number];
export const recurringTypeSchema = z.enum(RECURRING_TYPES);

const intervalSchema = z.coerce.number().int().min(1).max(12);
const descriptionSchema = z.string().trim().min(1).max(200);
const notesSchema = z.string().max(2000);

export const createRecurringSchema = z.object({
  type: recurringTypeSchema,
  amount: positiveMoneyInputSchema,
  categoryId: z.uuid(),
  accountId: z.uuid(),
  description: descriptionSchema,
  notes: notesSchema.nullable().optional(),
  frequency: recurringFrequencySchema,
  interval: intervalSchema.default(1),
  startDate: dateOnlySchema,
  endDate: dateOnlySchema.nullable().optional(),
});
export type CreateRecurringInput = z.infer<typeof createRecurringSchema>;

export const updateRecurringSchema = z.strictObject({
  amount: positiveMoneyInputSchema.optional(),
  categoryId: z.uuid().optional(),
  accountId: z.uuid().optional(),
  description: descriptionSchema.optional(),
  notes: notesSchema.nullable().optional(),
  endDate: dateOnlySchema.nullable().optional(),
  frequency: recurringFrequencySchema.optional(),
  interval: intervalSchema.optional(),
  startDate: dateOnlySchema.optional(),
});
export type UpdateRecurringInput = z.infer<typeof updateRecurringSchema>;

export const recurringListQuerySchema = z.object({
  includeInactive: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
  type: z.preprocess((value) => (value === '' ? undefined : value), recurringTypeSchema.optional()),
});
export type RecurringListQuery = z.infer<typeof recurringListQuerySchema>;

export const recurringOccurrencesQuerySchema = z.object({
  ...paginationQueryShape,
});
export type RecurringOccurrencesQuery = z.infer<typeof recurringOccurrencesQuerySchema>;

export interface RecurringCategoryRefDto {
  id: string;
  name: string;
  kind: string;
}

export interface RecurringAccountRefDto {
  id: string;
  name: string;
  type: string;
}

export interface RecurringRuleDto {
  id: string;
  type: RecurringType;
  amount: string;
  currency: 'VND';
  category: RecurringCategoryRefDto;
  account: RecurringAccountRefDto;
  description: string;
  notes: string | null;
  frequency: RecurringFrequency;
  interval: number;
  startDate: string;
  endDate: string | null;
  nextOccurrenceDate: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RecurringRuleDetailDto extends RecurringRuleDto {
  occurrencesCount: number;
}

export interface RecurringRuleListResponse {
  data: RecurringRuleDto[];
}

export interface RecurringOccurrenceTransactionDto {
  id: string;
  type: string;
  amount: string;
  transactionDate: string;
  description: string;
  accountId: string;
  categoryId: string;
  deletedAt: string | null;
}

export interface RecurringOccurrenceDto {
  occurrenceDate: string;
  transactionId: string;
  generatedAt: string;
  transactionSummary: RecurringOccurrenceTransactionDto | null;
}

export interface RecurringOccurrenceListResponse {
  data: RecurringOccurrenceDto[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}
