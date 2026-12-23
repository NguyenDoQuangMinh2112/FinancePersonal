import { z } from 'zod';
import { paginationQueryShape } from './common';
import { dateOnlySchema } from './dates';
import { moneyInputSchema, positiveMoneyInputSchema } from './money';

/** Ledger transactions and refunds (docs/API_SPECIFICATION.md §5). */

export const TRANSACTION_TYPES = ['INCOME', 'EXPENSE', 'REFUND'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];
export const transactionTypeSchema = z.enum(TRANSACTION_TYPES);

export const TRANSACTION_CREATE_TYPES = ['INCOME', 'EXPENSE'] as const;
export type TransactionCreateType = (typeof TRANSACTION_CREATE_TYPES)[number];
export const transactionCreateTypeSchema = z.enum(TRANSACTION_CREATE_TYPES);

export const TRANSACTION_SORTS = ['date_desc', 'date_asc', 'amount_desc', 'amount_asc'] as const;
export type TransactionSort = (typeof TRANSACTION_SORTS)[number];
export const transactionSortSchema = z.enum(TRANSACTION_SORTS);

const descriptionSchema = z.string().trim().min(1).max(200);
const notesSchema = z.string().max(2000);

export const transactionListQuerySchema = z.object({
  from: z.preprocess((value) => (value === '' ? undefined : value), dateOnlySchema.optional()),
  to: z.preprocess((value) => (value === '' ? undefined : value), dateOnlySchema.optional()),
  type: z.preprocess(
    (value) => (value === '' ? undefined : value),
    transactionTypeSchema.optional(),
  ),
  categoryId: z.preprocess((value) => (value === '' ? undefined : value), z.uuid().optional()),
  accountId: z.preprocess((value) => (value === '' ? undefined : value), z.uuid().optional()),
  minAmount: z.preprocess(
    (value) => (value === '' ? undefined : value),
    moneyInputSchema.optional(),
  ),
  maxAmount: z.preprocess(
    (value) => (value === '' ? undefined : value),
    moneyInputSchema.optional(),
  ),
  search: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.string().trim().min(2).max(200).optional(),
  ),
  linkedEventId: z.preprocess((value) => (value === '' ? undefined : value), z.uuid().optional()),
  sort: z.preprocess(
    (value) => (value === '' ? undefined : value),
    transactionSortSchema.default('date_desc'),
  ),
  ...paginationQueryShape,
});
export type TransactionListQuery = z.infer<typeof transactionListQuerySchema>;

export const createTransactionSchema = z.object({
  type: transactionCreateTypeSchema,
  amount: positiveMoneyInputSchema,
  categoryId: z.uuid(),
  transactionDate: dateOnlySchema,
  accountId: z.uuid(),
  description: descriptionSchema,
  notes: notesSchema.nullable().optional(),
});
export type CreateTransactionInput = z.infer<typeof createTransactionSchema>;

export const updateTransactionSchema = z.strictObject({
  amount: positiveMoneyInputSchema.optional(),
  categoryId: z.uuid().optional(),
  transactionDate: dateOnlySchema.optional(),
  description: descriptionSchema.optional(),
  notes: notesSchema.nullable().optional(),
});
export type UpdateTransactionInput = z.infer<typeof updateTransactionSchema>;

export const createRefundSchema = z.object({
  amount: positiveMoneyInputSchema,
  transactionDate: dateOnlySchema,
  description: descriptionSchema.nullable().optional(),
});
export type CreateRefundInput = z.infer<typeof createRefundSchema>;

export const transactionDryRunQuerySchema = z.object({
  dryRun: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});

export interface TransactionLinksDto {
  originalTransactionId: string | null;
  recurringRuleId: string | null;
  eventId: string | null;
  shoppingItemId: string | null;
}

export interface TransactionListItemDto {
  id: string;
  type: TransactionType;
  amount: string;
  currency: 'VND';
  transactionDate: string;
  description: string;
  account: { id: string; name: string; type: string };
  category: { id: string; name: string; kind: string; icon: string | null; color: string | null };
  refundedAmount: string | null;
  remainingRefundable: string | null;
  attachmentsCount: number;
  createdBy: { userId: string; displayName: string };
  createdAt: string;
  updatedAt: string;
  links: TransactionLinksDto;
}

export interface TransactionRefundSummaryDto {
  id: string;
  amount: string;
  transactionDate: string;
  description: string;
  createdAt: string;
}

export interface TransactionDetailDto {
  id: string;
  type: TransactionType;
  amount: string;
  currency: 'VND';
  transactionDate: string;
  description: string;
  notes: string | null;
  account: { id: string; name: string; type: string; isArchived: boolean };
  category: { id: string; name: string; kind: string; icon: string | null; color: string | null };
  refundedAmount: string | null;
  remainingRefundable: string | null;
  refunds: TransactionRefundSummaryDto[];
  attachments: Array<{
    id: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    createdAt: string;
  }>;
  links: {
    originalTransaction: {
      id: string;
      description: string;
      amount: string;
      transactionDate: string;
    } | null;
    recurring: null;
    event: { id: string; title: string; expenseLineId: string } | null;
    shoppingItem: { id: string; name: string } | null;
    assistantCapture: null;
  };
  createdBy: { userId: string; displayName: string };
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  warnings?: TransactionWarningDto[];
}

export interface TransactionWarningDto {
  code: 'ACCOUNT_NEGATIVE';
  message: string;
  projectedBalance: string;
}

export interface TransactionDryRunResponse {
  valid: true;
  warnings: TransactionWarningDto[];
  projectedAccountBalance: string;
}

export interface RefundCreateResponse {
  refund: {
    id: string;
    amount: string;
    currency: 'VND';
    transactionDate: string;
    description: string;
    category: { id: string; name: string; kind: string; icon: string | null; color: string | null };
    account: { id: string; name: string; type: string };
    links: { originalTransaction: { id: string; description: string } };
  };
  original: {
    id: string;
    amount: string;
    refundedAmount: string;
    remainingRefundable: string;
  };
}
