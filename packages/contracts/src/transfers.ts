import { z } from 'zod';
import { paginationQueryShape } from './common';
import { dateOnlySchema } from './dates';
import { positiveMoneyInputSchema } from './money';

/** Account transfers (docs/API_SPECIFICATION.md §4.2). */

export const TRANSFER_PURPOSES = ['GENERAL', 'SAVINGS_CONTRIBUTION', 'SAVINGS_WITHDRAWAL'] as const;
export type TransferPurpose = (typeof TRANSFER_PURPOSES)[number];
export const transferPurposeSchema = z.enum(TRANSFER_PURPOSES);

const transferDescriptionSchema = z.string().trim().max(200);

export const createTransferSchema = z.object({
  fromAccountId: z.uuid(),
  toAccountId: z.uuid(),
  amount: positiveMoneyInputSchema,
  transferDate: dateOnlySchema,
  description: transferDescriptionSchema.nullable().optional(),
});
export type CreateTransferInput = z.infer<typeof createTransferSchema>;

export const updateTransferSchema = z.strictObject({
  amount: positiveMoneyInputSchema.optional(),
  transferDate: dateOnlySchema.optional(),
  description: transferDescriptionSchema.nullable().optional(),
  fromAccountId: z.uuid().optional(),
  toAccountId: z.uuid().optional(),
});
export type UpdateTransferInput = z.infer<typeof updateTransferSchema>;

export const transferListQuerySchema = z.object({
  accountId: z.preprocess((value) => (value === '' ? undefined : value), z.uuid().optional()),
  from: z.preprocess((value) => (value === '' ? undefined : value), dateOnlySchema.optional()),
  to: z.preprocess((value) => (value === '' ? undefined : value), dateOnlySchema.optional()),
  ...paginationQueryShape,
});
export type TransferListQuery = z.infer<typeof transferListQuerySchema>;

export interface TransferAccountRefDto {
  id: string;
  name: string;
  type: string;
}

export interface TransferDto {
  id: string;
  amount: string;
  currency: 'VND';
  transferDate: string;
  description: string | null;
  purpose: TransferPurpose;
  fromAccount: TransferAccountRefDto;
  toAccount: TransferAccountRefDto;
  createdAt: string;
  updatedAt: string;
}
