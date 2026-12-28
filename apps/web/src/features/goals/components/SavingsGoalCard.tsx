import { tr } from '@/lib/i18n';
import { useId } from 'react';
import { Pencil } from 'lucide-react';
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
        'flex flex-col rounded-card border border-border p-4',
        goal.status === 'PAUSED' || goal.status === 'CANCELLED' ? 'bg-surface-subtle' : 'bg-card',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <h2
          id={headingId}
          className="min-w-0 break-words font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
        >
          {goal.name}
        </h2>
        <span
          className={cn(
            'mt-0.5 shrink-0 rounded-control border px-2 py-0.5 text-[11px] font-semibold',
            statusBadgeClass(goal.status),
          )}
        >
          {SAVINGS_GOAL_STATUS_LABELS[goal.status]}
        </span>
      </div>

      <p className="mt-1 text-[12px] leading-4 text-text-secondary">
        {SAVINGS_GOAL_TYPE_LABELS[goal.type]}
        {goal.deadline
          ? tr(
              ' · Hạn {0} · {1}',
              formatDateDisplay(goal.deadline),
              formatDeadlineHint(goal.deadline, today),
            )
          : ''}
      </p>

      <div className="mt-2.5">
        <p className="flex flex-wrap items-baseline gap-x-1.5">
          <span className="font-display text-[20px] font-bold leading-7 tracking-[-0.015em] text-navy-950 tabular-nums">
            {formatVndMoney(goal.currentBalance)}
          </span>
          <span className="text-[12px] font-medium text-text-secondary tabular-nums">
            / {formatVndMoney(goal.targetAmount)}
          </span>
        </p>

        <div
          role="progressbar"
          aria-label={tr('Tiến độ quỹ {0}', goal.name)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={barPct}
          className="mt-2 h-2 w-full overflow-hidden rounded-full bg-surface-track"
        >
          <div className="h-full rounded-full bg-success" style={{ width: `${barPct}%` }} />
        </div>

        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[12px] leading-4 tabular-nums">
          <span className="font-semibold text-navy-950">{formatPercent(goal.progressPercent)}</span>
          <span className="text-text-secondary">
            {isPositiveMoney(goal.remainingAmount)
              ? tr('Còn {0}', formatVndMoney(goal.remainingAmount))
              : tr('Đã đạt mục tiêu')}
          </span>
        </div>
      </div>

      <div className="mt-2.5 space-y-1 border-t border-border pt-2.5 text-[12px] leading-4 text-text-secondary">
        <p>
          {!goal.deadline
            ? tr('Không có hạn, tích lũy theo tốc độ của bạn.')
            : goal.monthlyNeeded === null
              ? tr('Hạn chót đã qua, điều chỉnh hạn để tiếp tục theo dõi.')
              : goal.monthlyNeeded === '0.00'
                ? tr('Bạn đã tích lũy đủ cho quỹ này.')
                : tr('Cần {0}/tháng để kịp hạn.', formatVndMoney(goal.monthlyNeeded))}
        </p>
        <p className="truncate">{tr('Tài khoản: {0}', goal.account.name)}</p>
        <p>
          {goal.linkedAnnualGoal
            ? tr(
                'Thuộc mục tiêu: {0} · {1}',
                goal.linkedAnnualGoal.title,
                goal.linkedAnnualGoal.planYear,
              )
            : tr('Chưa liên kết mục tiêu năm')}
        </p>
      </div>

      {/* No button icons here: the four actions must fit one line in a 306px card (xl). */}
      <div className="mt-auto flex flex-wrap items-center gap-1 pt-2.5">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="px-2"
          onClick={onContribute}
          disabled={!active}
          title={active ? tr('Nạp tiền vào quỹ') : tr('Quỹ không ở trạng thái đang tích luỹ')}
        >
          {tr('Nạp tiền')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="px-2"
          onClick={onWithdraw}
          disabled={!isPositiveMoney(goal.currentBalance)}
          title={tr('Rút tiền từ quỹ')}
        >
          {tr('Rút tiền')}
        </Button>

        <Link
          to={`/savings/${goal.id}`}
          className="inline-flex h-11 items-center rounded-control px-1 text-[12.5px] font-semibold text-info-text transition-colors hover:bg-surface-hover lg:h-10"
        >
          {tr('Xem chi tiết')}
        </Link>

        <button
          type="button"
          onClick={onEdit}
          aria-label={tr('Sửa quỹ {0}', goal.name)}
          className="-mr-2 ml-auto flex size-11 items-center justify-center rounded-control text-text-secondary transition-colors lg:size-10 hover:bg-surface-hover hover:text-navy-950"
        >
          <Pencil className="size-4" aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}
