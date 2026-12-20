import { z } from 'zod';
import { paginationQueryShape, type PaginationMeta } from './common';
import { dateOnlySchema } from './dates';
import { moneyInputSchema, nonNegativeMoneySchema } from './money';

/** Account and transfer contracts (docs/API_SPECIFICATION.md §4). */

export const ACCOUNT_TYPES = ['CASH', 'BANK', 'E_WALLET', 'SAVINGS'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];
export const accountTypeSchema = z.enum(ACCOUNT_TYPES);

const accountNameSchema = z.string().trim().min(1).max(80);
const accountColorSchema = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Expected a #RRGGBB color');
const accountIconSchema = z.string().trim().min(1).max(40);
const accountNotesSchema = z.string().max(2000);

export const accountListQuerySchema = z.object({
  type: z.preprocess((value) => (value === '' ? undefined : value), accountTypeSchema.optional()),
  includeArchived: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});
export type AccountListQuery = z.infer<typeof accountListQuerySchema>;

export const createAccountSchema = z.object({
  name: accountNameSchema,
  type: accountTypeSchema,
  openingBalance: moneyInputSchema,
  color: accountColorSchema.nullable().optional(),
  icon: accountIconSchema.nullable().optional(),
  notes: accountNotesSchema.nullable().optional(),
});
export type CreateAccountInput = z.infer<typeof createAccountSchema>;

export const updateAccountSchema = z.object({
  name: accountNameSchema.optional(),
  color: accountColorSchema.nullable().optional(),
  icon: accountIconSchema.nullable().optional(),
  notes: accountNotesSchema.nullable().optional(),
  openingBalance: moneyInputSchema.optional(),
  isArchived: z.boolean().optional(),
});
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;

export const accountActivityQuerySchema = z.object({
  from: z.preprocess((value) => (value === '' ? undefined : value), dateOnlySchema.optional()),
  to: z.preprocess((value) => (value === '' ? undefined : value), dateOnlySchema.optional()),
  ...paginationQueryShape,
});
export type AccountActivityQuery = z.infer<typeof accountActivityQuerySchema>;

export interface AccountDto {
  id: string;
  name: string;
  type: AccountType;
  openingBalance: string;
  currency: 'VND';
  balance: string;
  color: string | null;
  icon: string | null;
  notes: string | null;
  isArchived: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AccountCompositionDto {
  openingBalance: string;
  income: string;
  refunds: string;
  expenses: string;
  transfersIn: string;
  transfersOut: string;
  currentBalance: string;
}

export interface AccountDetailDto extends AccountDto {
  composition: AccountCompositionDto;
  activityCount: number;
}

export interface AccountSummaryDto {
  totalBalance: string;
  liquidBalance: string;
}

export interface AccountListResponse {
  data: AccountDto[];
  summary: AccountSummaryDto;
}

export interface AccountActivityItemDto {
  kind: 'TRANSACTION' | 'TRANSFER';
  id: string;
  businessDate: string;
  subtype: string;
  amount: string;
  direction: 'IN' | 'OUT';
  description: string;
  category: { id: string; name: string; icon: string | null; color: string | null } | null;
  transfer: null;
  counterpartyAccount: { id: string; name: string; type: AccountType } | null;
  counterpartyName: string | null;
  runningBalance: string;
  createdAt: string;
}

export interface AccountActivityResponse {
  data: AccountActivityItemDto[];
  meta: PaginationMeta;
}

/** Account reference used by transactions and events. */
export interface AccountRefDto {
  id: string;
  name: string;
  type: AccountType;
}

export const transferQuerySchema = z.object({
  accountId: z.preprocess((value) => (value === '' ? undefined : value), z.uuid().optional()),
  from: z.preprocess((value) => (value === '' ? undefined : value), dateOnlySchema.optional()),
  to: z.preprocess((value) => (value === '' ? undefined : value), dateOnlySchema.optional()),
  ...paginationQueryShape,
});

/** Keep non-negative money schema referenced for type-level consumers. */
export const accountBalanceMoneySchema = nonNegativeMoneySchema;
