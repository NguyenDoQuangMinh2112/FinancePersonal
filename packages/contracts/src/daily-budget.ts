import { z } from 'zod';
import { dateOnlySchema } from './dates';
import { positiveMoneyInputSchema } from './money';

/**
 * The web "hạn mức chi tiêu mỗi ngày" (daily spending allowance) settings —
 * one row per user, distinct from the monthly per-category `Budget` model.
 */

export const MAX_DAILY_BUDGET_DAYS = 366;

export const upsertDailyBudgetConfigSchema = z.object({
  enabled: z.boolean(),
  totalAmount: positiveMoneyInputSchema,
  startDate: dateOnlySchema,
  days: z.coerce.number().int().min(1).max(MAX_DAILY_BUDGET_DAYS),
  includedCategoryIds: z.array(z.uuid()).max(50),
});
export type UpsertDailyBudgetConfigInput = z.infer<typeof upsertDailyBudgetConfigSchema>;

export interface DailyBudgetConfigDto {
  enabled: boolean;
  totalAmount: string;
  startDate: string;
  days: number;
  includedCategoryIds: string[];
  updatedAt: string;
}
