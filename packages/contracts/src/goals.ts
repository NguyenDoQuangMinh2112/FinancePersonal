import { z } from 'zod';
import { paginationQueryShape } from './common';
import { dateOnlySchema } from './dates';
import { nonNegativeMoneyInputSchema, positiveMoneyInputSchema } from './money';

/** Annual goals, savings goals and contributions (docs/API_SPECIFICATION.md §7–8). */

export const ANNUAL_GOAL_CATEGORIES = [
  'SAVINGS',
  'TRAVEL',
  'PURCHASE',
  'EDUCATION',
  'HEALTH',
  'OTHER',
] as const;
export type AnnualGoalCategory = (typeof ANNUAL_GOAL_CATEGORIES)[number];
export const annualGoalCategorySchema = z.enum(ANNUAL_GOAL_CATEGORIES);

export const ANNUAL_GOAL_METRICS = ['AMOUNT', 'COUNT'] as const;
export type AnnualGoalMetric = (typeof ANNUAL_GOAL_METRICS)[number];
export const annualGoalMetricSchema = z.enum(ANNUAL_GOAL_METRICS);

export const ANNUAL_GOAL_STATUSES = ['ACTIVE', 'ACHIEVED', 'MISSED', 'CANCELLED'] as const;
export type AnnualGoalStatus = (typeof ANNUAL_GOAL_STATUSES)[number];
export const annualGoalStatusSchema = z.enum(ANNUAL_GOAL_STATUSES);

export const SAVINGS_GOAL_TYPES = [
  'EMERGENCY',
  'VACATION',
  'EDUCATION',
  'HOME',
  'RETIREMENT',
  'GADGET',
  'OTHER',
] as const;
export type SavingsGoalType = (typeof SAVINGS_GOAL_TYPES)[number];
export const savingsGoalTypeSchema = z.enum(SAVINGS_GOAL_TYPES);

export const SAVINGS_GOAL_STATUSES = ['ACTIVE', 'ACHIEVED', 'PAUSED', 'CANCELLED'] as const;
export type SavingsGoalStatus = (typeof SAVINGS_GOAL_STATUSES)[number];
export const savingsGoalStatusSchema = z.enum(SAVINGS_GOAL_STATUSES);

export const SAVINGS_DIRECTIONS = ['CONTRIBUTE', 'WITHDRAW'] as const;
export type SavingsDirection = (typeof SAVINGS_DIRECTIONS)[number];
export const savingsDirectionSchema = z.enum(SAVINGS_DIRECTIONS);

const yearSchema = z.coerce.number().int().min(2000).max(2100);
const titleSchema = z.string().trim().min(1).max(120);
const descriptionSchema = z.string().max(2000);
const goalNameSchema = z.string().trim().min(1).max(120);
const savingsNotesSchema = z.string().max(2000);

// ---------------------------------------------------------------------------
// Annual goals
// ---------------------------------------------------------------------------

const createAnnualGoalBase = z.object({
  planYear: yearSchema,
  title: titleSchema,
  description: descriptionSchema.nullable().optional(),
  category: annualGoalCategorySchema.default('SAVINGS'),
  metric: annualGoalMetricSchema.default('AMOUNT'),
  targetAmount: positiveMoneyInputSchema.nullable().optional(),
  targetCount: z.coerce.number().int().min(1).max(1_000_000).nullable().optional(),
  startDate: dateOnlySchema,
  deadline: dateOnlySchema,
  monthlyAllocationAmount: positiveMoneyInputSchema.nullable().optional(),
  status: annualGoalStatusSchema.default('ACTIVE'),
  savingsGoalIds: z.array(z.uuid()).max(50).optional(),
});

export const createAnnualGoalSchema = createAnnualGoalBase.superRefine((value, ctx) => {
  if (value.metric === 'AMOUNT') {
    if (!value.targetAmount) {
      ctx.addIssue({
        code: 'custom',
        path: ['targetAmount'],
        message: 'targetAmount is required for AMOUNT goals.',
      });
    }
    if (value.targetCount !== undefined && value.targetCount !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['targetCount'],
        message: 'targetCount must be omitted for AMOUNT goals.',
      });
    }
  } else {
    if (!value.targetCount) {
      ctx.addIssue({
        code: 'custom',
        path: ['targetCount'],
        message: 'targetCount is required for COUNT goals.',
      });
    }
    if (value.targetAmount !== undefined && value.targetAmount !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['targetAmount'],
        message: 'targetAmount must be omitted for COUNT goals.',
      });
    }
    if (value.monthlyAllocationAmount !== undefined && value.monthlyAllocationAmount !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['monthlyAllocationAmount'],
        message: 'monthlyAllocationAmount is not allowed for COUNT goals.',
      });
    }
    if (value.savingsGoalIds && value.savingsGoalIds.length > 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['savingsGoalIds'],
        message: 'savingsGoalIds is not allowed for COUNT goals.',
      });
    }
  }
});
export type CreateAnnualGoalInput = z.infer<typeof createAnnualGoalSchema>;

export const updateAnnualGoalSchema = z.strictObject({
  planYear: yearSchema.optional(),
  title: titleSchema.optional(),
  description: descriptionSchema.nullable().optional(),
  category: annualGoalCategorySchema.optional(),
  targetAmount: positiveMoneyInputSchema.nullable().optional(),
  targetCount: z.coerce.number().int().min(1).max(1_000_000).nullable().optional(),
  currentCount: z.coerce.number().int().min(0).nullable().optional(),
  startDate: dateOnlySchema.optional(),
  deadline: dateOnlySchema.optional(),
  monthlyAllocationAmount: positiveMoneyInputSchema.nullable().optional(),
  status: annualGoalStatusSchema.optional(),
  savingsGoalIds: z.array(z.uuid()).max(50).optional(),
});
export type UpdateAnnualGoalInput = z.infer<typeof updateAnnualGoalSchema>;

export const annualGoalListQuerySchema = z.object({
  year: z.preprocess(
    (value) => (value === '' || value === undefined ? undefined : value),
    yearSchema.optional(),
  ),
  status: z.preprocess(
    (value) => (value === '' ? undefined : value),
    annualGoalStatusSchema.optional(),
  ),
  metric: z.preprocess(
    (value) => (value === '' ? undefined : value),
    annualGoalMetricSchema.optional(),
  ),
});
export type AnnualGoalListQuery = z.infer<typeof annualGoalListQuerySchema>;

export const countProgressSchema = z.object({
  currentCount: z.coerce.number().int().min(0),
  note: z.string().max(300).optional(),
});
export type CountProgressInput = z.infer<typeof countProgressSchema>;

export interface AnnualGoalLinkedSavingsDto {
  id: string;
  name: string;
  targetAmount: string;
  currentBalance: string;
}

export interface AnnualGoalDto {
  id: string;
  planYear: number;
  title: string;
  description: string | null;
  category: AnnualGoalCategory;
  metric: AnnualGoalMetric;
  targetAmount: string | null;
  targetCount: number | null;
  currentCount: number;
  currentAmount: string | null;
  progressPercent: string | null;
  startDate: string;
  deadline: string;
  monthlyAllocationAmount: string | null;
  effectiveMonthlyAllocation: string | null;
  requiredMonthlyAmount: string | null;
  status: AnnualGoalStatus;
  linkedSavingsGoals: AnnualGoalLinkedSavingsDto[];
  createdAt: string;
  updatedAt: string;
}

export interface AnnualGoalContributionSummaryDto {
  date: string;
  goalId: string;
  goalName: string;
  direction: SavingsDirection;
  amount: string;
  runningBalance: string;
}

export interface AnnualGoalDetailDto extends AnnualGoalDto {
  linkedContributions: AnnualGoalContributionSummaryDto[];
}

export interface AnnualGoalSummaryDto {
  annualSavingsTarget: string;
  actualAnnualSavings: string;
  annualSavingsProgressPercent: string | null;
  goalCount: number;
}

export interface AnnualGoalListResponse {
  data: AnnualGoalDto[];
  summary: AnnualGoalSummaryDto;
}

// ---------------------------------------------------------------------------
// Savings goals and contributions
// ---------------------------------------------------------------------------

export const savingsGoalListQuerySchema = z.object({
  status: z.preprocess(
    (value) => (value === '' ? undefined : value),
    savingsGoalStatusSchema.optional(),
  ),
  annualGoalId: z.preprocess((value) => (value === '' ? undefined : value), z.uuid().optional()),
});
export type SavingsGoalListQuery = z.infer<typeof savingsGoalListQuerySchema>;

export const createSavingsGoalSchema = z
  .object({
    name: goalNameSchema,
    type: savingsGoalTypeSchema,
    targetAmount: positiveMoneyInputSchema,
    startDate: dateOnlySchema,
    deadline: dateOnlySchema.nullable().optional(),
    annualGoalId: z.uuid().nullable().optional(),
    notes: savingsNotesSchema.nullable().optional(),
    accountId: z.uuid().nullable().optional(),
    newAccountName: z.string().trim().min(1).max(60).nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.accountId && value.newAccountName) {
      ctx.addIssue({
        code: 'custom',
        path: ['newAccountName'],
        message: 'Provide either accountId or newAccountName, not both.',
      });
    }
    if (value.deadline && value.deadline < value.startDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['deadline'],
        message: 'deadline must be on or after startDate.',
      });
    }
  });
export type CreateSavingsGoalInput = z.infer<typeof createSavingsGoalSchema>;

export const updateSavingsGoalSchema = z
  .strictObject({
    name: goalNameSchema.optional(),
    type: savingsGoalTypeSchema.optional(),
    targetAmount: positiveMoneyInputSchema.optional(),
    startDate: dateOnlySchema.optional(),
    deadline: dateOnlySchema.nullable().optional(),
    status: savingsGoalStatusSchema.optional(),
    notes: savingsNotesSchema.nullable().optional(),
    annualGoalId: z.uuid().nullable().optional(),
    accountId: z.uuid().nullable().optional(),
    newAccountName: z.string().trim().min(1).max(60).nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.accountId && value.newAccountName) {
      ctx.addIssue({
        code: 'custom',
        path: ['newAccountName'],
        message: 'Provide either accountId or newAccountName, not both.',
      });
    }
  });
export type UpdateSavingsGoalInput = z.infer<typeof updateSavingsGoalSchema>;

export const createContributionSchema = z
  .object({
    direction: savingsDirectionSchema,
    amount: positiveMoneyInputSchema,
    contributionDate: dateOnlySchema,
    note: z.string().max(200).nullable().optional(),
    fromAccountId: z.uuid().nullable().optional(),
    toAccountId: z.uuid().nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.direction === 'CONTRIBUTE') {
      if (!value.fromAccountId) {
        ctx.addIssue({
          code: 'custom',
          path: ['fromAccountId'],
          message: 'fromAccountId is required for contributions.',
        });
      }
      if (value.toAccountId) {
        ctx.addIssue({
          code: 'custom',
          path: ['toAccountId'],
          message: 'toAccountId is not allowed for contributions.',
        });
      }
    } else {
      if (!value.toAccountId) {
        ctx.addIssue({
          code: 'custom',
          path: ['toAccountId'],
          message: 'toAccountId is required for withdrawals.',
        });
      }
      if (value.fromAccountId) {
        ctx.addIssue({
          code: 'custom',
          path: ['fromAccountId'],
          message: 'fromAccountId is not allowed for withdrawals.',
        });
      }
    }
  });
export type CreateContributionInput = z.infer<typeof createContributionSchema>;

export const updateContributionSchema = z.strictObject({
  amount: positiveMoneyInputSchema.optional(),
  contributionDate: dateOnlySchema.optional(),
  note: z.string().max(200).nullable().optional(),
  fromAccountId: z.uuid().optional(),
  toAccountId: z.uuid().optional(),
});
export type UpdateContributionInput = z.infer<typeof updateContributionSchema>;

export const contributionListQuerySchema = z.object({
  direction: z.preprocess(
    (value) => (value === '' ? undefined : value),
    savingsDirectionSchema.optional(),
  ),
  from: z.preprocess((value) => (value === '' ? undefined : value), dateOnlySchema.optional()),
  to: z.preprocess((value) => (value === '' ? undefined : value), dateOnlySchema.optional()),
  ...paginationQueryShape,
});
export type ContributionListQuery = z.infer<typeof contributionListQuerySchema>;

export interface SavingsGoalAccountRefDto {
  id: string;
  name: string;
  type: 'SAVINGS';
  balance: string;
  isArchived: boolean;
}

export interface SavingsGoalAnnualGoalRefDto {
  id: string;
  title: string;
  planYear: number;
}

export interface SavingsGoalDto {
  id: string;
  name: string;
  type: SavingsGoalType;
  targetAmount: string;
  currency: 'VND';
  currentBalance: string;
  remainingAmount: string;
  progressPercent: string;
  startDate: string;
  deadline: string | null;
  monthlyNeeded: string | null;
  status: SavingsGoalStatus;
  account: SavingsGoalAccountRefDto;
  linkedAnnualGoal: SavingsGoalAnnualGoalRefDto | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SavingsContributionDto {
  id: string;
  goalId: string;
  direction: SavingsDirection;
  amount: string;
  contributionDate: string;
  note: string | null;
  fromAccount: { id: string; name: string; type: string };
  toAccount: { id: string; name: string; type: string };
  transferId: string;
  runningBalance: string;
  createdAt: string;
}

export interface SavingsGoalDetailDto extends SavingsGoalDto {
  linkedAccount: {
    id: string;
    name: string;
    type: string;
    openingBalance: string;
    balance: string;
    color: string | null;
    icon: string | null;
    notes: string | null;
    isArchived: boolean;
    archivedAt: string | null;
    createdAt: string;
    updatedAt: string;
  };
  recentContributions: SavingsContributionDto[];
  annualGoal: (SavingsGoalAnnualGoalRefDto & { category: string; deadline: string }) | null;
}

export interface SavingsGoalListResponse {
  data: SavingsGoalDto[];
  summary: { totalBalance: string; totalTarget: string; activeCount: number };
}

export interface ContributionGoalSummaryDto {
  id: string;
  currentBalance: string;
  progressPercent: string;
  remainingAmount: string;
}

export interface ContributionMutationResponse {
  contribution: SavingsContributionDto;
  goal: ContributionGoalSummaryDto;
}

export interface ContributionListResponse {
  data: SavingsContributionDto[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

/** Non-negative money helper retained for consumers. */
export const savingsZeroSchema = nonNegativeMoneyInputSchema;
