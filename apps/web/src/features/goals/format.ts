import { tr } from '@/lib/i18n';
import type {
  AnnualGoalCategory,
  AnnualGoalStatus,
  SavingsDirection,
  SavingsGoalDto,
  SavingsGoalStatus,
  SavingsGoalType,
} from '@finmate/contracts';
import { formatVndMoney, isPositiveMoney } from '@/features/transactions/format';
import type { ContributionResult } from './goals-api';

export const ANNUAL_GOAL_CATEGORY_LABELS: Record<AnnualGoalCategory, string> = {
  SAVINGS: tr('Tiết kiệm'),
  TRAVEL: tr('Du lịch'),
  PURCHASE: tr('Mua sắm'),
  EDUCATION: tr('Học tập'),
  HEALTH: tr('Sức khỏe'),
  OTHER: tr('Khác'),
};

export const ANNUAL_GOAL_STATUS_LABELS: Record<AnnualGoalStatus, string> = {
  ACTIVE: tr('Đang thực hiện'),
  ACHIEVED: tr('Đã đạt'),
  MISSED: tr('Không đạt'),
  CANCELLED: tr('Đã huỷ'),
};

export const SAVINGS_GOAL_TYPE_LABELS: Record<SavingsGoalType, string> = {
  EMERGENCY: tr('Quỹ khẩn cấp'),
  VACATION: tr('Du lịch'),
  EDUCATION: tr('Học tập'),
  HOME: tr('Nhà cửa'),
  RETIREMENT: tr('Hưu trí'),
  GADGET: tr('Mua sắm thiết bị'),
  OTHER: tr('Khác'),
};

export const SAVINGS_GOAL_STATUS_LABELS: Record<SavingsGoalStatus, string> = {
  ACTIVE: tr('Đang tích luỹ'),
  ACHIEVED: tr('Đã đạt mục tiêu'),
  PAUSED: tr('Tạm dừng'),
  CANCELLED: tr('Đã đóng'),
};

/** Badge colours shared by annual-goal and savings-goal statuses. */
export function statusBadgeClass(status: AnnualGoalStatus | SavingsGoalStatus): string {
  switch (status) {
    case 'ACHIEVED':
      return 'border-success/30 bg-success-bg text-success-text';
    case 'PAUSED':
    case 'MISSED':
      return 'border-warning/30 bg-warning-bg text-warning-text';
    case 'CANCELLED':
      return 'border-border bg-surface-subtle text-text-secondary';
    default:
      return 'border-info/25 bg-info-bg text-info-text';
  }
}

/** Server percent string ("104.0", "33.3") → "104%" / "33,3%"; null → "Chưa có". */
export function formatPercent(value: string | null): string {
  if (value === null) return tr('Chưa có');
  return `${value.replace(/\.0$/, '').replace('.', ',')}%`;
}

/** Progress-bar width from a server percent, clamped to 0–100 (the label keeps the real value). */
export function barPercent(value: string | null): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(100, Math.max(0, Math.round(parsed))) : 0;
}

/** Toast after a contribution/withdrawal, including the API's overdraft warning. */
export function contributionToast(direction: SavingsDirection, result: ContributionResult): string {
  const amount = formatVndMoney(result.contribution.amount);
  const message =
    direction === 'CONTRIBUTE'
      ? tr('Đã nạp {0} vào quỹ.', amount)
      : tr('Đã rút {0} khỏi quỹ.', amount);
  if (!result.warnings?.length) return message;
  const external =
    direction === 'CONTRIBUTE' ? result.contribution.fromAccount : result.contribution.toAccount;
  return tr('{0} Lưu ý: số dư tài khoản {1} đang âm.', message, external.name);
}

/** True when this contribution took the fund from below its target to reaching it. */
export function reachedTarget(
  before: Pick<SavingsGoalDto, 'remainingAmount'>,
  result: ContributionResult,
): boolean {
  return isPositiveMoney(before.remainingAmount) && !isPositiveMoney(result.goal.remainingAmount);
}

function dayNumber(dateKey: string): number {
  const [year = 0, month = 1, day = 1] = dateKey.split('-').map(Number);
  return Date.UTC(year, month - 1, day) / 86_400_000;
}

/** Short Vietnamese deadline hint relative to today (both `YYYY-MM-DD`). */
export function formatDeadlineHint(deadline: string, today: string): string {
  const days = dayNumber(deadline) - dayNumber(today);
  if (days < 0) return tr('Đã quá hạn {0} ngày', Math.abs(days));
  if (days === 0) return tr('Hạn hôm nay');
  if (days <= 60) return tr('Còn {0} ngày', days);
  return tr('Còn {0} tháng', Math.ceil(days / 30));
}
