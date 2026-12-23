import { useId } from 'react';
import { ArrowRight, Landmark, Minus, Pencil, Plus } from 'lucide-react';
import { Link } from 'react-router';
import type { SavingsGoalDto } from '@finmate/contracts';
import { Button } from '@/components/ui/button';
import { formatDateDisplay, formatVndMoney, isPositiveMoney } from '@/features/transactions/format';
import { cn } from '@/lib/utils';
import {
  SAVINGS_GOAL_STATUS_LABELS,
  SAVINGS_GOAL_TYPE_LABELS,
  barPercent,
  formatDeadlineHint,
  formatPercent,
  statusBadgeClass,
} from '../format';

interface SavingsGoalCardProps {
  goal: SavingsGoalDto;
  today: string;
  onContribute: () => void;
  onWithdraw: () => void;
  onEdit: () => void;
}

/** One savings fund card: balance, target, pace and quick actions (all values from the API). */
export function SavingsGoalCard({
  goal,
  today,
  onContribute,
  onWithdraw,
  onEdit,
}: SavingsGoalCardProps) {
  const headingId = useId();
  const barPct = barPercent(goal.progressPercent);
  const active = goal.status === 'ACTIVE';

  return (
    <article
      aria-labelledby={headingId}
      className={cn(
        'flex flex-col rounded-card border border-border bg-card p-4 shadow-card sm:p-5',
        (goal.status === 'PAUSED' || goal.status === 'CANCELLED') && 'opacity-75',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-pill bg-info-bg px-2 py-0.5 text-[10.5px] font-semibold text-info-text">
            {SAVINGS_GOAL_TYPE_LABELS[goal.type]}
          </span>
          {goal.linkedAnnualGoal ? (
            <span className="rounded-pill border border-border bg-surface-subtle px-2 py-0.5 text-[10.5px] font-medium text-text-secondary">
              Mục tiêu {goal.linkedAnnualGoal.planYear}
            </span>
          ) : null}
        </div>
        <span
          className={cn(
            'rounded-pill border px-2 py-0.5 text-[10.5px] font-semibold',
            statusBadgeClass(goal.status),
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

      <p className="mt-0.5 truncate text-[11.5px] leading-4 text-text-secondary">
        {goal.linkedAnnualGoal
          ? `Thuộc mục tiêu: ${goal.linkedAnnualGoal.title}`
          : 'Chưa liên kết mục tiêu năm'}
      </p>

      <div className="mt-3">
        <p className="flex flex-wrap items-baseline gap-x-1.5">
          <span className="font-display text-[18px] font-extrabold leading-6 tracking-[-0.015em] text-navy-950 tabular-nums">
            {formatVndMoney(goal.currentBalance)}
          </span>
          <span className="text-[11.5px] font-medium text-text-secondary tabular-nums">
            / {formatVndMoney(goal.targetAmount)}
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
          <span className="font-semibold text-navy-950">{formatPercent(goal.progressPercent)}</span>
          <span className="text-text-secondary">
            {isPositiveMoney(goal.remainingAmount)
              ? `Còn ${formatVndMoney(goal.remainingAmount)}`
              : 'Đã đạt mục tiêu'}
          </span>
        </div>
      </div>

      <div className="mt-3 space-y-1 rounded-inner border border-border bg-surface-subtle px-3 py-2 text-[11.5px] leading-4 text-text-secondary">
        <p className="flex items-center gap-1.5">
          <Landmark className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">Tài khoản: {goal.account.name}</span>
        </p>
        {goal.deadline ? (
          <>
            <p>
              Hạn {formatDateDisplay(goal.deadline)} · {formatDeadlineHint(goal.deadline, today)}
            </p>
            <p>
              {goal.monthlyNeeded === null
                ? 'Hạn chót đã qua — điều chỉnh hạn để tiếp tục theo dõi.'
                : goal.monthlyNeeded === '0.00'
                  ? 'Bạn đã tích lũy đủ cho quỹ này.'
                  : `Cần ${formatVndMoney(goal.monthlyNeeded)}/tháng để kịp hạn.`}
            </p>
          </>
        ) : (
          <p>Không có hạn — tích lũy theo tốc độ của bạn.</p>
        )}
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-3.5">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={onContribute}
          disabled={!active}
          title={active ? 'Nạp tiền vào quỹ' : 'Quỹ không ở trạng thái đang tích luỹ'}
        >
          <Plus className="size-4" aria-hidden="true" />
          Nạp tiền
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={onWithdraw}
          disabled={!isPositiveMoney(goal.currentBalance)}
          title="Rút tiền từ quỹ"
        >
          <Minus className="size-4" aria-hidden="true" />
          Rút tiền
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
