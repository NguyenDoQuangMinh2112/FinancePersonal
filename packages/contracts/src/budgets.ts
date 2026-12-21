import { z } from 'zod';
import { positiveMoneyInputSchema } from './money';

/** Monthly budgets (docs/API_SPECIFICATION.md §6). */

export const BUDGET_STATUSES = ['OK', 'WARNING', 'OVER'] as const;
export type BudgetStatus = (typeof BUDGET_STATUSES)[number];

const yearSchema = z.coerce.number().int().min(2000).max(2100);
const monthSchema = z.coerce.number().int().min(1).max(12);
const budgetNotesSchema = z.string().max(500);

export const budgetQuerySchema = z.object({
  year: yearSchema,
  month: monthSchema,
});
export type BudgetQuery = z.infer<typeof budgetQuerySchema>;

export const budgetItemInputSchema = z.object({
  categoryId: z.uuid(),
  plannedAmount: positiveMoneyInputSchema,
});
export type BudgetItemInput = z.infer<typeof budgetItemInputSchema>;

function uniqueCategories(items: BudgetItemInput[], ctx: z.RefinementCtx) {
  const seen = new Set<string>();
  items.forEach((item, index) => {
    if (seen.has(item.categoryId)) {
      ctx.addIssue({
        code: 'custom',
        path: ['items', index, 'categoryId'],
        message: 'Duplicate category in budget items.',
      });
    }
    seen.add(item.categoryId);
  });
}

export const createBudgetSchema = z
  .object({
    year: yearSchema,
    month: monthSchema,
    notes: budgetNotesSchema.nullable().optional(),
    items: z.array(budgetItemInputSchema).min(1).max(100),
  })
  .superRefine((value, ctx) => uniqueCategories(value.items, ctx));
export type CreateBudgetInput = z.infer<typeof createBudgetSchema>;

export const updateBudgetSchema = z
  .strictObject({
    notes: budgetNotesSchema.nullable().optional(),
    items: z.array(budgetItemInputSchema).min(1).max(100).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.items) uniqueCategories(value.items, ctx);
  });
export type UpdateBudgetInput = z.infer<typeof updateBudgetSchema>;

export interface BudgetCategoryRefDto {
  id: string;
  name: string;
  icon: string | null;
  color: string | null;
}

export interface BudgetItemDto {
  id: string;
  category: BudgetCategoryRefDto;
  plannedAmount: string;
  actualAmount: string;
  remaining: string;
  utilizationPercent: string | null;
  status: BudgetStatus;
}

export interface BudgetTotalsDto {
  planned: string;
  actual: string;
  remaining: string;
  utilizationPercent: string | null;
  status: BudgetStatus;
}

export interface BudgetDto {
  id: string;
  year: number;
  month: number;
  currency: 'VND';
  notes: string | null;
  items: BudgetItemDto[];
  totals: BudgetTotalsDto;
  createdAt: string;
  updatedAt: string;
}

export interface BudgetMonthSummaryDto extends BudgetTotalsDto {
  unbudgetedNetExpenses: string;
}

export interface BudgetListResponse {
  data: BudgetDto[];
  summary: BudgetMonthSummaryDto | null;
}
