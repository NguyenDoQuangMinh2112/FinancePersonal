import { useId } from 'react';
import { Check, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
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
        'flex flex-col rounded-card border border-border bg-card p-4 shadow-card sm:p-5',
        muted && 'opacity-75',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-pill border border-border bg-surface-subtle px-2 py-0.5 text-[10.5px] font-semibold text-text-secondary">
            {isCount ? 'Theo số lần' : 'Theo số tiền'}
          </span>
          <span className="rounded-pill bg-info-bg px-2 py-0.5 text-[10.5px] font-semibold text-info-text">
            {ANNUAL_GOAL_CATEGORY_LABELS[goal.category]}
          </span>
        </div>
        <span
          className={cn(
            'rounded-pill border px-2 py-0.5 text-[10.5px] font-semibold',
            statusBadgeClass(goal.status),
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
        Hạn {formatDateDisplay(goal.deadline)} · {formatDeadlineHint(goal.deadline, today)}
      </p>

      <div className="mt-3">
        <p className="flex flex-wrap items-baseline gap-x-1.5">
          <span className="font-display text-[18px] font-extrabold leading-6 tracking-[-0.015em] text-navy-950 tabular-nums">
            {isCount ? `${goal.currentCount} lần` : formatVndMoney(goal.currentAmount ?? '0.00')}
          </span>
          <span className="text-[11.5px] font-medium text-text-secondary tabular-nums">
            / {isCount ? `${goal.targetCount ?? 0} lần` : formatVndMoney(goal.targetAmount)}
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

        <p className="mt-1.5 text-[11.5px] font-semibold leading-4 text-navy-950">
          {formatPercent(goal.progressPercent)}
        </p>
      </div>

      <div className="mt-3 space-y-1 rounded-inner border border-border bg-surface-subtle px-3 py-2 text-[11.5px] leading-4 text-text-secondary">
        {isCount ? (
          <p>
            Cập nhật số lần đã hoàn thành bằng nút <span className="font-semibold">+1</span>.
          </p>
        ) : (
          <>
            <p>
              Phân bổ hằng tháng{' '}
              <span className="font-semibold text-navy-950">
                {formatVndMoney(goal.effectiveMonthlyAllocation)}
              </span>
            </p>
            <p>
              {goal.requiredMonthlyAmount === null
                ? 'Cần mỗi tháng: Đã qua hạn'
                : goal.requiredMonthlyAmount === '0.00'
                  ? 'Bạn đã tích lũy đủ cho mục tiêu này.'
                  : `Cần mỗi tháng ${formatVndMoney(goal.requiredMonthlyAmount)} để kịp hạn.`}
            </p>
          </>
        )}
      </div>

      {goal.linkedSavingsGoals.length > 0 ? (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {goal.linkedSavingsGoals.map((savingsGoal) => (
            <span
              key={savingsGoal.id}
              title={`${formatVndMoney(savingsGoal.currentBalance)} / ${formatVndMoney(savingsGoal.targetAmount)}`}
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
            disabled={busy || !canIncrement}
            title={canIncrement ? 'Ghi nhận thêm một lần hoàn thành' : 'Mục tiêu đã đạt'}
          >
            <Plus className="size-4" aria-hidden="true" />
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
            Mở lại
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
