import { z } from 'zod';
import type { AnnualGoalDto, SavingsGoalDto } from './goals';
import { nonNegativeMoneyInputSchema, moneyInputSchema, positiveMoneyInputSchema } from './money';

/** Dashboard, reports and forecast contracts (docs/API_SPECIFICATION.md §12–14). */

const yearSchema = z.coerce.number().int().min(2000).max(2100);
const monthSchema = z.coerce.number().int().min(1).max(12);

export const periodQuerySchema = z.object({
  year: yearSchema,
  month: monthSchema,
});
export type PeriodQuery = z.infer<typeof periodQuerySchema>;

export const annualPeriodQuerySchema = z.object({
  year: yearSchema,
});
export type AnnualPeriodQuery = z.infer<typeof annualPeriodQuerySchema>;

export const exportFormatSchema = z.enum(['xlsx', 'pdf']);

export const monthlyExportQuerySchema = z.object({
  year: yearSchema,
  month: monthSchema,
  format: exportFormatSchema,
});

export const annualExportQuerySchema = z.object({
  year: yearSchema,
  format: exportFormatSchema,
});

export interface DashboardBudgetKpiDto {
  planned: string;
  actual: string;
  remaining: string;
  utilizationPercent: string | null;
  status: string;
}

export interface SafeToSpendDto {
  amount: string;
  inputs: {
    remainingBudget: string | null;
    liquidBalances: string;
    plannedOutflowsRemainingThisMonth: string;
  };
}

export interface DashboardAnnualSavingsDto {
  year: number;
  actualSavings: string;
  target: string;
  progressPercent: string | null;
  projectedYearEndSavings: string | null;
  projectedAttainmentPercent: string | null;
}

export interface DashboardAlertDto {
  id: string;
  type: string;
  severity: 'INFO' | 'WARNING' | 'DANGER';
  title: string;
  message: string;
  linkPath: string;
}

export interface DashboardUpcomingEventDto {
  id: string;
  title: string;
  category: string;
  startAt: string;
  endAt: string;
  allDay: boolean;
  location: string | null;
  status: string;
}

export interface DashboardUpcomingShoppingDto {
  id: string;
  name: string;
  estimatedPrice: string | null;
  priority: string;
  plannedPurchaseDate: string | null;
  eventId: string | null;
}

export interface ActivityItemDto {
  id: string;
  actor: { userId: string; displayName: string } | null;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface DashboardDto {
  period: { year: number; month: number };
  currency: 'VND';
  generatedAt: string;
  kpis: {
    income: string;
    grossExpenses: string;
    refunds: string;
    netExpenses: string;
    netCashFlow: string;
    actualSavings: string;
    savingsGoalBalance: string;
    budget: DashboardBudgetKpiDto | null;
    safeToSpend: SafeToSpendDto | null;
    annualSavings: DashboardAnnualSavingsDto;
  };
  incomeVsExpenses: Array<{ month: number; income: string; netExpenses: string }>;
  spendingByCategory: Array<{
    category: { id: string; name: string; icon: string | null; color: string | null };
    netAmount: string;
    sharePercent: string;
  }>;
  netRefundCategories: Array<{
    category: { id: string; name: string; icon: string | null; color: string | null };
    netAmount: string;
  }>;
  budgets: Array<{
    id: string;
    planned: string;
    actual: string;
    remaining: string;
    utilizationPercent: string | null;
    status: string;
  }>;
  upcomingEvents: DashboardUpcomingEventDto[];
  upcomingShopping: DashboardUpcomingShoppingDto[];
  alerts: DashboardAlertDto[];
  recentActivity: ActivityItemDto[];
}

export interface MonthlyReportDto {
  period: { year: number; month: number; from: string; to: string };
  currency: 'VND';
  summary: {
    income: string;
    grossExpenses: string;
    refunds: string;
    netExpenses: string;
    netCashFlow: string;
    actualSavings: string;
    plannedSavings: string;
    savingsVariance: string;
    transactionCount: number;
  };
  unbudgetedNetExpenses: string;
  budgetTotals: {
    planned: string;
    actual: string;
    remaining: string;
    utilizationPercent: string | null;
    status: string;
  } | null;
  budgets: DashboardDto['budgets'];
  categories: Array<{
    category: { id: string; name: string; icon: string | null; color: string | null };
    grossExpenses: string;
    refunds: string;
    netExpenses: string;
    sharePercent: string | null;
  }>;
}

export interface AnnualReportDto {
  period: { year: number; from: string; to: string };
  currency: 'VND';
  summary: {
    income: string;
    grossExpenses: string;
    refunds: string;
    netExpenses: string;
    netCashFlow: string;
    actualSavings: string;
    plannedSavings: string;
    savingsVariance: string;
    annualSavingsTarget: string;
    annualSavingsProgressPercent: string | null;
    targetVariance: string | null;
    transactionCount: number;
  };
  monthly: Array<{
    month: number;
    income: string;
    grossExpenses: string;
    refunds: string;
    netExpenses: string;
    netCashFlow: string;
    actualSavings: string;
    plannedSavings: string;
    budgetPlanned: string;
    budgetActual: string;
  }>;
  categories: MonthlyReportDto['categories'];
  unbudgetedNetExpenses: string;
  bestMonth: { month: number; netCashFlow: string } | null;
  worstMonth: { month: number; netCashFlow: string } | null;
  annualGoals: AnnualGoalDto[];
  savingsGoals: SavingsGoalDto[];
}

// ---------------------------------------------------------------------------
// Forecast
// ---------------------------------------------------------------------------

export const FORECAST_BASELINE_MODES = ['TRAILING_3_MONTHS', 'CUSTOM'] as const;
export type ForecastBaselineMode = (typeof FORECAST_BASELINE_MODES)[number];
export const forecastBaselineModeSchema = z.enum(FORECAST_BASELINE_MODES);

export const FORECAST_ADJUSTMENT_DIRECTIONS = ['INCOME', 'EXPENSE'] as const;
export type ForecastAdjustmentDirection = (typeof FORECAST_ADJUSTMENT_DIRECTIONS)[number];
export const forecastAdjustmentDirectionSchema = z.enum(FORECAST_ADJUSTMENT_DIRECTIONS);

const monthKeySchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Expected YYYY-MM month key');

const forecastAdjustmentSchema = z
  .object({
    label: z.string().trim().min(1).max(80),
    direction: forecastAdjustmentDirectionSchema,
    amount: positiveMoneyInputSchema,
    startMonth: monthKeySchema,
    endMonth: monthKeySchema.nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.endMonth && value.endMonth < value.startMonth) {
      ctx.addIssue({
        code: 'custom',
        path: ['endMonth'],
        message: 'endMonth must be on or after startMonth.',
      });
    }
  });

export const forecastSimulateSchema = z
  .object({
    horizonMonths: z.coerce.number().int().min(1).max(24).default(12),
    baselineMode: forecastBaselineModeSchema.default('TRAILING_3_MONTHS'),
    customMonthlyIncome: nonNegativeMoneyInputSchema.nullable().optional(),
    customMonthlyExpenses: nonNegativeMoneyInputSchema.nullable().optional(),
    openingLiquidBalance: moneyInputSchema.nullable().optional(),
    includePlannedShopping: z.boolean().default(true),
    includePlannedEvents: z.boolean().default(true),
    safetyBuffer: nonNegativeMoneyInputSchema.default('0.00'),
    adjustments: z.array(forecastAdjustmentSchema).max(20).default([]),
  })
  .superRefine((value, ctx) => {
    if (value.baselineMode === 'CUSTOM') {
      if (value.customMonthlyIncome === undefined || value.customMonthlyIncome === null) {
        ctx.addIssue({
          code: 'custom',
          path: ['customMonthlyIncome'],
          message: 'customMonthlyIncome is required for CUSTOM baseline.',
        });
      }
      if (value.customMonthlyExpenses === undefined || value.customMonthlyExpenses === null) {
        ctx.addIssue({
          code: 'custom',
          path: ['customMonthlyExpenses'],
          message: 'customMonthlyExpenses is required for CUSTOM baseline.',
        });
      }
    } else if (
      (value.customMonthlyIncome !== undefined && value.customMonthlyIncome !== null) ||
      (value.customMonthlyExpenses !== undefined && value.customMonthlyExpenses !== null)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['baselineMode'],
        message: 'Custom baseline fields are only allowed with CUSTOM mode.',
      });
    }
  });
export type ForecastSimulateInput = z.infer<typeof forecastSimulateSchema>;

export interface ForecastMonthDto {
  month: string;
  openingLiquidBalance: string;
  baselineIncome: string;
  baselineExpenses: string;
  plannedShopping: string;
  plannedEvents: string;
  adjustmentIncome: string;
  adjustmentExpenses: string;
  totalIncome: string;
  totalExpenses: string;
  netCashFlow: string;
  closingLiquidBalance: string;
  negativeCashFlow: boolean;
}

export interface ForecastWarningDto {
  code: 'NEGATIVE_CASH_FLOW' | 'NEGATIVE_BALANCE' | 'BUFFER_BREACH';
  month: string;
  message: string;
}

export interface ForecastResponseDto {
  currency: 'VND';
  horizon: { startMonth: string; horizonMonths: number; startDate: string; endDate: string };
  assumptions: {
    baselineMode: ForecastBaselineMode;
    trailingMonths: string[];
    monthlyIncome: string;
    monthlyExpenses: string;
    openingLiquidBalance: string;
    openingLiquidBalanceSource: 'PROVIDED' | 'DERIVED_CURRENT';
    includePlannedShopping: boolean;
    includePlannedEvents: boolean;
    safetyBuffer: string;
  };
  months: ForecastMonthDto[];
  totals: {
    income: string;
    expenses: string;
    netCashFlow: string;
    plannedShopping: string;
    plannedEvents: string;
    adjustmentIncome: string;
    adjustmentExpenses: string;
    endingLiquidBalance: string;
    minimumLiquidBalance: string;
    negativeCashFlowMonths: string[];
  };
  annualAssessment: Array<{
    year: number;
    annualSavingsTarget: string;
    projectedAnnualSavings: string;
    attainmentPercent: string | null;
    variance: string;
    complete: boolean;
  }>;
  unscheduledShoppingTotal: string;
  warnings: ForecastWarningDto[];
}

// ---------------------------------------------------------------------------
// Milo AI insights (POST /reports/ai-insights) — deterministic numbers, LLM
// only writes the narrative; cached per (userId, month, dataHash).
// ---------------------------------------------------------------------------

/** Body of `POST /reports/ai-insights`: month `YYYY-MM`, default current month. */
export const aiInsightsRequestSchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Expected a month in YYYY-MM format')
    .optional(),
});
export type AiInsightsRequest = z.infer<typeof aiInsightsRequestSchema>;

/** Zod shape of the JSON the LLM returns for a monthly insight. */
export const aiInsightsAiResponseSchema = z.object({
  headline: z.string().trim().min(1).max(300),
  highlights: z.array(z.string().trim().min(1).max(300)).min(3).max(4),
  actionableTips: z.array(z.string().trim().min(1).max(300)).min(2).max(3),
  miloMood: z.enum(['happy', 'encouragement', 'warning', 'sad']),
});
export type AiInsightsAiResponse = z.infer<typeof aiInsightsAiResponseSchema>;

export interface AiInsightsResponse {
  month: string;
  /** SHA-256 of the deterministic numbers the narrative was written from. */
  dataHash: string;
  /** True when served from the cache (no LLM call this request). */
  cached: boolean;
  headline: string;
  highlights: string[];
  actionableTips: string[];
  miloMood: 'happy' | 'encouragement' | 'warning' | 'sad';
  /** Deterministic numbers behind the narrative (never LLM-generated). */
  metrics: {
    totalIncome: string;
    totalExpense: string;
    netSavings: string;
    savingsRatePercent: string | null;
    burnRatePerDay: string;
    projectedMonthEndExpense: string;
    daysElapsed: number;
    daysInMonth: number;
    previousMonthExpense: string | null;
    expenseChangePercent: string | null;
    topCategories: Array<{ name: string; amount: string; sharePercent: string | null }>;
    spikes: Array<{ name: string; amount: string; average3m: string; increasePercent: string }>;
  };
}
