import { useId } from 'react';
import { Check, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatVnd } from '@/features/dashboard/format';
import { cn } from '@/lib/utils';
import type { AnnualGoalProgress } from '../goal-calculations';
import { formatDateShortVi, formatDeadlineHint } from '../format';
import {
  ANNUAL_GOAL_STATUS_LABELS,
  GOAL_CATEGORY_LABELS,
  type AnnualGoal,
  type AnnualGoalStatus,
  type SavingsGoal,
} from '../types';

interface GoalCardProps {
  goal: AnnualGoal;
  progress: AnnualGoalProgress;
  linkedSavingsGoals: SavingsGoal[];
  today: string;
  onEdit: () => void;
  onDelete: () => void;
  onIncrement: () => void;
  onToggleAchieved: () => void;
}

function statusClass(status: AnnualGoalStatus): string {
  switch (status) {
    case 'ACHIEVED':
      return 'border-success/30 bg-success-bg text-success-text';
    case 'PAUSED':
      return 'border-warning/30 bg-warning-bg text-warning-text';
    case 'CANCELLED':
      return 'border-border bg-surface-subtle text-text-secondary';
    default:
      return 'border-info/25 bg-info-bg text-info-text';
  }
}

/** One annual-goal card: progress, deadline, monthly pace and quick actions. */
export function GoalCard({
  goal,
  progress,
  linkedSavingsGoals,
  today,
  onEdit,
  onDelete,
  onIncrement,
  onToggleAchieved,
}: GoalCardProps) {
  const headingId = useId();
  const barPct = Math.min(100, progress.progressPct);
  const isCount = goal.kind === 'COUNT';
  const canIncrement = isCount && progress.saved < progress.target && goal.status === 'ACTIVE';

  return (
    <article
      aria-labelledby={headingId}
      className="flex flex-col rounded-card border border-border bg-card p-4 shadow-card sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-pill border border-border bg-surface-subtle px-2 py-0.5 text-[10.5px] font-semibold text-text-secondary">
            {isCount ? 'Theo số lần' : 'Theo số tiền'}
          </span>
          <span className="rounded-pill bg-info-bg px-2 py-0.5 text-[10.5px] font-semibold text-info-text">
            {GOAL_CATEGORY_LABELS[goal.category]}
          </span>
        </div>
        <span
          className={cn(
            'rounded-pill border px-2 py-0.5 text-[10.5px] font-semibold',
            statusClass(goal.status),
          )}
        >
          {ANNUAL_GOAL_STATUS_LABELS[goal.status]}
        </span>
      </div>

      <h3
        id={headingId}
        className="mt-2.5 font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
      >
        {goal.title}
      </h3>

      <p className="mt-0.5 text-[11.5px] leading-4 text-text-secondary">
        Hạn {formatDateShortVi(goal.deadline)} · {formatDeadlineHint(goal.deadline, today)}
      </p>

      <div className="mt-3">
        <p className="flex flex-wrap items-baseline gap-x-1.5">
          <span className="font-display text-[18px] font-extrabold leading-6 tracking-[-0.015em] text-navy-950 tabular-nums">
            {isCount ? `${progress.saved} lần` : formatVnd(progress.saved)}
          </span>
          <span className="text-[11.5px] font-medium text-text-secondary tabular-nums">
            / {isCount ? `${progress.target} lần` : formatVnd(progress.target)}
          </span>
        </p>

        <div
          role="progressbar"
          aria-label={`Tiến độ mục tiêu ${goal.title}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={barPct}
          className="mt-2 h-2.5 w-full overflow-hidden rounded-pill bg-surface-track"
        >
          <div
            className="h-full rounded-pill bg-[linear-gradient(90deg,var(--mint-400)_0%,var(--success)_100%)]"
            style={{ width: `${barPct}%` }}
          />
        </div>

        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11.5px] leading-4">
          <span className="font-semibold text-navy-950">{progress.progressPct}%</span>
          <span className="text-text-secondary">
            {progress.remaining === 0
              ? 'Đã đạt mục tiêu'
              : isCount
                ? `Còn ${progress.remaining} lần`
                : `Còn ${formatVnd(progress.remaining)}`}
          </span>
        </div>
      </div>

      <div className="mt-3 space-y-1 rounded-inner border border-border bg-surface-subtle px-3 py-2 text-[11.5px] leading-4 text-text-secondary">
        {isCount ? (
          <p>
            Cập nhật số lần đã hoàn thành bằng nút <span className="font-semibold">+1</span>.
          </p>
        ) : (
          <>
            <p>
              Phân bổ{' '}
              <span className="font-semibold text-navy-950">
                {formatVnd(progress.monthlyAllocation ?? 0)}/tháng
              </span>
            </p>
            <p>
              {progress.requiredMonthly === null
                ? 'Hạn chót đã qua — điều chỉnh hạn để tiếp tục theo dõi.'
                : progress.requiredMonthly === 0
                  ? 'Bạn đã tích lũy đủ cho mục tiêu này.'
                  : `Cần ${formatVnd(progress.requiredMonthly)}/tháng từ nay để kịp hạn.`}
            </p>
          </>
        )}
      </div>

      {linkedSavingsGoals.length > 0 ? (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {linkedSavingsGoals.map((savingsGoal) => (
            <span
              key={savingsGoal.id}
              className="rounded-pill border border-success/25 bg-success-bg/60 px-2 py-0.5 text-[10.5px] font-medium text-success-text"
            >
              {savingsGoal.name}
            </span>
          ))}
        </div>
      ) : null}

      <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-3.5">
        {isCount ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={onIncrement}
            disabled={!canIncrement}
            title={canIncrement ? 'Ghi nhận thêm một lần hoàn thành' : 'Mục tiêu đã đạt'}
          >
            <Plus className="size-4" aria-hidden="true" />
            +1
          </Button>
        ) : null}

        {goal.status === 'ACHIEVED' ? (
          <Button type="button" size="sm" variant="ghost" onClick={onToggleAchieved}>
            <RotateCcw className="size-4" aria-hidden="true" />
            Mở lại
          </Button>
        ) : progress.progressPct >= 100 ? (
          <Button type="button" size="sm" variant="secondary" onClick={onToggleAchieved}>
            <Check className="size-4" aria-hidden="true" />
            Đánh dấu đạt
          </Button>
        ) : null}

        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={onEdit}
            aria-label={`Sửa mục tiêu ${goal.title}`}
            className="flex size-8 items-center justify-center rounded-control text-text-secondary transition-colors hover:bg-surface-hover hover:text-navy-950"
          >
            <Pencil className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            aria-label={`Xoá mục tiêu ${goal.title}`}
            className="flex size-8 items-center justify-center rounded-control text-text-secondary transition-colors hover:bg-danger-bg hover:text-danger-text"
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
}
