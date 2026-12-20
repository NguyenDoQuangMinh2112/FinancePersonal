/**
 * Preview data model for annual goals and savings goals.
 *
 * Mirrors docs/PRD.md §6.7–6.8 in a deliberately small shape: annual `AMOUNT`
 * goals track net contributions of linked savings goals inside their dates,
 * `COUNT` goals track a manual count, and savings goals keep their own
 * contribution/withdrawal history. All money is whole VND.
 */

export type AnnualGoalKind = 'AMOUNT' | 'COUNT';

export type GoalCategory = 'savings' | 'travel' | 'purchase' | 'emergency' | 'personal' | 'other';

export type AnnualGoalStatus = 'ACTIVE' | 'ACHIEVED' | 'PAUSED' | 'CANCELLED';

export type SavingsGoalType = 'EMERGENCY' | 'TRAVEL' | 'PURCHASE' | 'GENERAL';

export type SavingsGoalStatus = 'ACTIVE' | 'ACHIEVED' | 'PAUSED' | 'CANCELLED';

export type SavingsEntryKind = 'CONTRIBUTE' | 'WITHDRAW';

interface AnnualGoalBase {
  id: string;
  /** Plan year the goal belongs to. */
  year: number;
  title: string;
  category: GoalCategory;
  /** Inclusive date range as YYYY-MM-DD. */
  startDate: string;
  deadline: string;
  status: AnnualGoalStatus;
  notes?: string;
  createdAt: string;
}

export interface AmountAnnualGoal extends AnnualGoalBase {
  kind: 'AMOUNT';
  targetAmount: number;
  /** Stored override; when null FinMate divides the target across the goal months. */
  monthlyAllocationOverride: number | null;
  linkedSavingsGoalIds: string[];
}

export interface CountAnnualGoal extends AnnualGoalBase {
  kind: 'COUNT';
  targetCount: number;
  currentCount: number;
}

export type AnnualGoal = AmountAnnualGoal | CountAnnualGoal;

export interface SavingsGoal {
  id: string;
  name: string;
  type: SavingsGoalType;
  targetAmount: number;
  startDate: string;
  /** Optional deadline as YYYY-MM-DD. */
  deadline: string | null;
  status: SavingsGoalStatus;
  linkedAnnualGoalId: string | null;
  notes?: string;
  createdAt: string;
}

export interface SavingsEntry {
  id: string;
  goalId: string;
  kind: SavingsEntryKind;
  amount: number;
  date: string;
  note?: string;
  createdAt: string;
}

export interface GoalsData {
  annualGoals: AnnualGoal[];
  savingsGoals: SavingsGoal[];
  entries: SavingsEntry[];
}

/** Demo plan year used by the Dashboard preview (docs/D16 reference). */
export const PREVIEW_PLAN_YEAR = 2027;

/** Years offered by the annual-goal year selector. */
export const PLAN_YEARS: ReadonlyArray<number> = [2026, 2027, 2028];

export const GOAL_CATEGORY_LABELS: Record<GoalCategory, string> = {
  savings: 'Tiết kiệm',
  travel: 'Du lịch',
  purchase: 'Mua sắm',
  emergency: 'Quỹ khẩn cấp',
  personal: 'Cá nhân',
  other: 'Khác',
};

export const GOAL_CATEGORY_OPTIONS: ReadonlyArray<{ value: GoalCategory; label: string }> = (
  Object.keys(GOAL_CATEGORY_LABELS) as GoalCategory[]
).map((value) => ({ value, label: GOAL_CATEGORY_LABELS[value] }));

export const ANNUAL_GOAL_STATUS_LABELS: Record<AnnualGoalStatus, string> = {
  ACTIVE: 'Đang thực hiện',
  ACHIEVED: 'Đã đạt',
  PAUSED: 'Tạm dừng',
  CANCELLED: 'Đã huỷ',
};

export const SAVINGS_GOAL_TYPE_LABELS: Record<SavingsGoalType, string> = {
  EMERGENCY: 'Quỹ khẩn cấp',
  TRAVEL: 'Quỹ du lịch',
  PURCHASE: 'Quỹ mua sắm',
  GENERAL: 'Quỹ chung',
};

export const SAVINGS_GOAL_TYPE_OPTIONS: ReadonlyArray<{ value: SavingsGoalType; label: string }> = (
  Object.keys(SAVINGS_GOAL_TYPE_LABELS) as SavingsGoalType[]
).map((value) => ({ value, label: SAVINGS_GOAL_TYPE_LABELS[value] }));

export const SAVINGS_GOAL_STATUS_LABELS: Record<SavingsGoalStatus, string> = {
  ACTIVE: 'Đang tích luỹ',
  ACHIEVED: 'Đã đạt mục tiêu',
  PAUSED: 'Tạm dừng',
  CANCELLED: 'Đã đóng',
};

export const SAVINGS_GOAL_STATUS_OPTIONS: ReadonlyArray<{
  value: SavingsGoalStatus;
  label: string;
}> = (Object.keys(SAVINGS_GOAL_STATUS_LABELS) as SavingsGoalStatus[]).map((value) => ({
  value,
  label: SAVINGS_GOAL_STATUS_LABELS[value],
}));

export const ANNUAL_GOAL_STATUS_OPTIONS: ReadonlyArray<{
  value: AnnualGoalStatus;
  label: string;
}> = (Object.keys(ANNUAL_GOAL_STATUS_LABELS) as AnnualGoalStatus[]).map((value) => ({
  value,
  label: ANNUAL_GOAL_STATUS_LABELS[value],
}));

/** Statuses that count toward the annual savings target (PRD BR-21). */
export function countsTowardAnnualTarget(status: AnnualGoalStatus): boolean {
  return status === 'ACTIVE' || status === 'ACHIEVED';
}
