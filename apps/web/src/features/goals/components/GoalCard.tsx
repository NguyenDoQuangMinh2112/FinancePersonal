import { tr } from '@/lib/i18n';
import { useId } from 'react';
import { Check, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import type { AnnualGoalDto } from '@finmate/contracts';
import { Button } from '@/components/ui/button';
import { formatDateDisplay, formatVndMoney } from '@/features/transactions/format';
import { cn } from '@/lib/utils';
import {
  ANNUAL_GOAL_CATEGORY_LABELS,
  ANNUAL_GOAL_STATUS_LABELS,
  barPercent,
  formatDeadlineHint,
  formatPercent,
  statusBadgeClass,
} from '../format';

interface GoalCardProps {
  goal: AnnualGoalDto;
  today: string;
  busy: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onIncrement: () => void;
  onToggleAchieved: () => void;
}

/** One annual-goal card. Every number comes from the API DTO (no client-side money math). */
export function GoalCard({
  goal,
  today,
  busy,
  onEdit,
  onDelete,
  onIncrement,
  onToggleAchieved,
}: GoalCardProps) {
  const headingId = useId();
  const barPct = barPercent(goal.progressPercent);
  const isCount = goal.metric === 'COUNT';
  const reached = Number(goal.progressPercent ?? 0) >= 100;
  const canIncrement =
    isCount && goal.status === 'ACTIVE' && goal.currentCount < (goal.targetCount ?? 0);
  const muted = goal.status === 'MISSED' || goal.status === 'CANCELLED';

  return (
    <article
      aria-labelledby={headingId}
      className={cn(
        'flex flex-col rounded-card border border-border p-4',
        muted ? 'bg-surface-subtle' : 'bg-card',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <h2
          id={headingId}
          className="min-w-0 break-words font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
        >
          {goal.title}
        </h2>
        <span
          className={cn(
            'mt-0.5 shrink-0 rounded-control border px-2 py-0.5 text-[11px] font-semibold',
            statusBadgeClass(goal.status),
          )}
        >
          {ANNUAL_GOAL_STATUS_LABELS[goal.status]}
        </span>
      </div>

      <p className="mt-1 flex flex-wrap gap-x-2 text-[12px] leading-4 text-text-secondary">
        <span>
          {ANNUAL_GOAL_CATEGORY_LABELS[goal.category]} ·{' '}
          {isCount ? tr('Theo số lần') : tr('Theo số tiền')}
        </span>
        <span>
          {tr(
            'Hạn {0} · {1}',
            formatDateDisplay(goal.deadline),
            formatDeadlineHint(goal.deadline, today),
          )}
        </span>
      </p>

      <div className="mt-2.5">
        <p className="flex flex-wrap items-baseline gap-x-1.5">
          <span className="font-display text-[20px] font-bold leading-7 tracking-[-0.015em] text-navy-950 tabular-nums">
            {isCount
              ? tr('{0} lần', goal.currentCount)
              : formatVndMoney(goal.currentAmount ?? '0.00')}
          </span>
          <span className="text-[12px] font-medium text-text-secondary tabular-nums">
            / {isCount ? tr('{0} lần', goal.targetCount ?? 0) : formatVndMoney(goal.targetAmount)}
          </span>
        </p>

        <div
          role="progressbar"
          aria-label={tr('Tiến độ mục tiêu {0}', goal.title)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={barPct}
          className="mt-2 h-2 w-full overflow-hidden rounded-full bg-surface-track"
        >
          <div className="h-full rounded-full bg-success" style={{ width: `${barPct}%` }} />
        </div>

        <p className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-2 text-[12px] leading-4 text-text-secondary tabular-nums">
          <span className="font-semibold text-navy-950">{formatPercent(goal.progressPercent)}</span>
          {isCount ? null : (
            <span>
              {tr('Phân bổ hằng tháng ')}
              <span className="font-semibold text-navy-950">
                {formatVndMoney(goal.effectiveMonthlyAllocation)}
              </span>
            </span>
          )}
        </p>
      </div>

      <p className="mt-2.5 border-t border-border pt-2.5 text-[12px] leading-4 text-text-secondary">
        {isCount ? (
          <>
            {tr('Cập nhật số lần đã hoàn thành bằng nút ')}
            <span className="font-semibold">+1</span>.
          </>
        ) : goal.requiredMonthlyAmount === null ? (
          tr('Cần mỗi tháng: Đã qua hạn')
        ) : goal.requiredMonthlyAmount === '0.00' ? (
          tr('Bạn đã tích lũy đủ cho mục tiêu này.')
        ) : (
          tr('Cần mỗi tháng {0} để kịp hạn.', formatVndMoney(goal.requiredMonthlyAmount))
        )}
      </p>

      <div className="mt-auto flex items-center gap-1.5 pt-1.5">
        {goal.linkedSavingsGoals.length > 0 ? (
          <div className="flex min-w-0 flex-wrap gap-1.5">
            {goal.linkedSavingsGoals.map((savingsGoal) => (
              <span
                key={savingsGoal.id}
                title={`${formatVndMoney(savingsGoal.currentBalance)} / ${formatVndMoney(savingsGoal.targetAmount)}`}
                className="max-w-full truncate rounded-control border border-border px-2 py-0.5 text-[11px] font-medium text-text-secondary"
              >
                {savingsGoal.name}
              </span>
            ))}
          </div>
        ) : null}
        {isCount ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="min-w-11"
            onClick={onIncrement}
            disabled={busy || !canIncrement}
            title={canIncrement ? tr('Ghi nhận thêm một lần hoàn thành') : tr('Mục tiêu đã đạt')}
          >
            +1
          </Button>
        ) : null}

        {goal.status === 'ACHIEVED' ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={onToggleAchieved}
            disabled={busy}
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            {tr('Mở lại')}
          </Button>
        ) : goal.status === 'ACTIVE' && reached ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={onToggleAchieved}
            disabled={busy}
          >
            <Check className="size-4" aria-hidden="true" />
            {tr('Đánh dấu đạt')}
          </Button>
        ) : null}

        <div className="ml-auto flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onEdit}
            aria-label={tr('Sửa mục tiêu {0}', goal.title)}
            className="flex size-11 items-center justify-center rounded-control text-text-secondary transition-colors lg:size-10 hover:bg-surface-hover hover:text-navy-950"
          >
            <Pencil className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            aria-label={tr('Xoá mục tiêu {0}', goal.title)}
            className="flex size-11 items-center justify-center rounded-control text-text-secondary transition-colors lg:size-10 hover:bg-danger-bg hover:text-danger-text"
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
}
