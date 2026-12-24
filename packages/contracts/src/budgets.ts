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

// ---------------------------------------------------------------------------
// Milo AI budget suggestion (POST /budgets/ai-suggest) — deterministic
// averages per category, LLM only explains the allocation. Never writes.
// ---------------------------------------------------------------------------

export const aiBudgetSuggestRequestSchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Expected a month in YYYY-MM format')
    .optional(),
});
export type AiBudgetSuggestRequest = z.infer<typeof aiBudgetSuggestRequestSchema>;

export interface AiBudgetSuggestionItem {
  categoryId: string;
  categoryName: string;
  /** Average monthly spend over the trailing months (canonical money). */
  averageSpend: string;
  /** Suggested limit, rounded to a tidy VND amount (canonical money). */
  suggestedAmount: string;
  /** 1–2 sentence explanation from Milo (or the deterministic fallback). */
  reason: string;
}

export interface AiBudgetSuggestResponse {
  month: string;
  /** True when served from the cache (no LLM call this request). */
  cached: boolean;
  items: AiBudgetSuggestionItem[];
  summary: string;
  miloMood: 'happy' | 'encouragement' | 'warning' | 'sad';
  /** Deterministic context behind the suggestion. */
  context: {
    monthsUsed: string[];
    totalIncome: string | null;
    totalSuggested: string;
    trimmed: boolean;
  };
}
