import { useId } from 'react';
import { ArrowRight, Pencil, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { formatVnd } from '@/features/dashboard/format';
import { cn } from '@/lib/utils';
import type { SavingsGoalProgress } from '../goal-calculations';
import { formatDateShortVi, formatDeadlineHint } from '../format';
import {
  SAVINGS_GOAL_STATUS_LABELS,
  SAVINGS_GOAL_TYPE_LABELS,
  type AnnualGoal,
  type SavingsGoal,
  type SavingsGoalStatus,
} from '../types';

interface SavingsGoalCardProps {
  goal: SavingsGoal;
  progress: SavingsGoalProgress;
  linkedAnnualGoal: AnnualGoal | null;
  today: string;
  onContribute: () => void;
  onEdit: () => void;
}

function statusClass(status: SavingsGoalStatus): string {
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

/** One savings fund card with balance, target, pace and quick actions. */
export function SavingsGoalCard({
  goal,
  progress,
  linkedAnnualGoal,
  today,
  onContribute,
  onEdit,
}: SavingsGoalCardProps) {
  const headingId = useId();
  const barPct = Math.min(100, progress.progressPct);
  const canContribute = goal.status === 'ACTIVE';

  return (
    <article
      aria-labelledby={headingId}
      className="flex flex-col rounded-card border border-border bg-card p-4 shadow-card sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-pill bg-info-bg px-2 py-0.5 text-[10.5px] font-semibold text-info-text">
            {SAVINGS_GOAL_TYPE_LABELS[goal.type]}
          </span>
          {linkedAnnualGoal ? (
            <span className="rounded-pill border border-border bg-surface-subtle px-2 py-0.5 text-[10.5px] font-medium text-text-secondary">
              Mục tiêu {linkedAnnualGoal.year}
            </span>
          ) : null}
        </div>
        <span
          className={cn(
            'rounded-pill border px-2 py-0.5 text-[10.5px] font-semibold',
            statusClass(goal.status),
          )}
        >
          {SAVINGS_GOAL_STATUS_LABELS[goal.status]}
        </span>
      </div>

      <h3
        id={headingId}
        className="mt-2.5 font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
      >
        {goal.name}
      </h3>

      {linkedAnnualGoal ? (
        <p className="mt-0.5 truncate text-[11.5px] leading-4 text-text-secondary">
          Thuộc mục tiêu: {linkedAnnualGoal.title}
        </p>
      ) : (
        <p className="mt-0.5 text-[11.5px] leading-4 text-text-tertiary">
          Chưa liên kết mục tiêu năm
        </p>
      )}

      <div className="mt-3">
        <p className="flex flex-wrap items-baseline gap-x-1.5">
          <span className="font-display text-[18px] font-extrabold leading-6 tracking-[-0.015em] text-navy-950 tabular-nums">
            {formatVnd(progress.balance)}
          </span>
          <span className="text-[11.5px] font-medium text-text-secondary tabular-nums">
            / {formatVnd(progress.target)}
          </span>
        </p>

        <div
          role="progressbar"
          aria-label={`Tiến độ quỹ ${goal.name}`}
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
            {progress.remaining === 0 ? 'Đã đạt mục tiêu' : `Còn ${formatVnd(progress.remaining)}`}
          </span>
        </div>
      </div>

      <div className="mt-3 space-y-1 rounded-inner border border-border bg-surface-subtle px-3 py-2 text-[11.5px] leading-4 text-text-secondary">
        {goal.deadline ? (
          <>
            <p>
              Hạn {formatDateShortVi(goal.deadline)} · {formatDeadlineHint(goal.deadline, today)}
            </p>
            <p>
              {progress.monthlyNeeded === null
                ? 'Hạn chót đã qua — điều chỉnh hạn để tiếp tục theo dõi.'
                : progress.monthlyNeeded === 0
                  ? 'Bạn đã tích lũy đủ cho quỹ này.'
                  : `Cần ${formatVnd(progress.monthlyNeeded)}/tháng để kịp hạn.`}
            </p>
          </>
        ) : (
          <p>Không có hạn chót — tích lũy theo tốc độ của bạn.</p>
        )}
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-3.5">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={onContribute}
          disabled={!canContribute}
          title={canContribute ? 'Nạp tiền vào quỹ' : 'Quỹ không ở trạng thái đang tích luỹ'}
        >
          <Plus className="size-4" aria-hidden="true" />
          Nạp tiền
        </Button>

        <Link
          to={`/savings/${goal.id}`}
          className="inline-flex h-9 items-center gap-1 rounded-control px-2 text-[12px] font-semibold text-link-teal transition-colors hover:bg-success-bg"
        >
          Xem chi tiết
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>

        <button
          type="button"
          onClick={onEdit}
          aria-label={`Sửa quỹ ${goal.name}`}
          className="ml-auto flex size-8 items-center justify-center rounded-control text-text-secondary transition-colors hover:bg-surface-hover hover:text-navy-950"
        >
          <Pencil className="size-4" aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}
