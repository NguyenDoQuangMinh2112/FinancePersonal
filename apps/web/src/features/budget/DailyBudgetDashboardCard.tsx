import { useId } from 'react';
import { Link } from 'react-router';
import { ArrowRight, CalendarDays, TriangleAlert, Wallet } from 'lucide-react';
import { formatVnd } from '@/features/dashboard/format';
import { cn } from '@/lib/utils';
import { formatDateViShort } from './daily-budget-format';
import { useDailyBudget } from './useDailyBudget';

/**
 * Compact Dashboard summary for the optional daily budget feature. Renders
 * nothing while the user keeps the feature disabled (the default), so the
 * Dashboard stays unchanged until it is explicitly enabled.
 */
export function DailyBudgetDashboardCard() {
  const { plan, todayKey } = useDailyBudget();
  const headingId = useId();

  if (plan.status === 'DISABLED') return null;

  const hasToday = plan.todayAllowance !== null;
  const isOver = plan.status === 'TODAY_OVER';
  const remainingToday = hasToday ? (plan.todayRemaining ?? 0) : 0;

  let summaryLabel = 'Còn lại hôm nay';
  let summaryValue = hasToday ? formatVnd(Math.max(0, remainingToday)) : '—';
  let summaryHint = hasToday ? `Hạn mức ${formatVnd(plan.todayAllowance ?? 0)}` : '';

  if (plan.status === 'NOT_STARTED' && plan.periodStart) {
    summaryLabel = 'Kỳ bắt đầu';
    summaryValue = formatDateViShort(plan.periodStart);
    summaryHint = `Hạn mức dự kiến ${formatVnd(plan.baseDailyAllowance)}/ngày`;
  } else if (plan.status === 'ENDED') {
    summaryLabel = 'Kỳ đã kết thúc';
    summaryValue =
      plan.remainingBudget >= 0
        ? `Còn ${formatVnd(plan.remainingBudget)}`
        : `Vượt ${formatVnd(-plan.remainingBudget)}`;
    summaryHint = `Đã chi ${formatVnd(plan.totalSpent)} / ${formatVnd(plan.config.totalAmount)}`;
  } else if (isOver && hasToday) {
    summaryLabel = 'Vượt hôm nay';
    summaryValue = formatVnd(plan.todayOverspentBy);
    summaryHint = `Hạn mức ${formatVnd(plan.todayAllowance ?? 0)}`;
  }

  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        'rounded-card border p-4 shadow-card sm:p-5',
        isOver
          ? 'border-danger/35 bg-danger-bg/60'
          : plan.status === 'BUDGET_EXHAUSTED'
            ? 'border-warning/40 bg-warning-bg/60'
            : 'border-border bg-card',
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span
            aria-hidden="true"
            className={cn(
              'flex size-9 shrink-0 items-center justify-center rounded-inner',
              isOver ? 'bg-white/75 text-danger-text' : 'bg-info-bg text-primary',
            )}
          >
            {isOver ? (
              <TriangleAlert className="size-[18px]" strokeWidth={2} />
            ) : (
              <CalendarDays className="size-[18px]" strokeWidth={2} />
            )}
          </span>
          <div>
            <h2
              id={headingId}
              className="font-display text-[16px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
            >
              Hạn mức chi tiêu hôm nay
            </h2>
            <p className="text-[12px] leading-4 text-text-secondary tabular-nums">
              {formatDateViShort(todayKey)} · {plan.config.days} ngày
            </p>
          </div>
        </div>

        <Link
          to="/budgets?tab=daily"
          className="inline-flex items-center gap-1.5 rounded-pill border border-border bg-white px-3 py-1.5 text-[11.5px] font-semibold text-text-secondary transition-colors hover:bg-surface-hover hover:text-navy-950"
        >
          Xem lịch ngân sách
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-inner bg-white/70 px-3 py-2">
          <dt className="text-[10.5px] font-semibold text-text-secondary">Hạn mức hôm nay</dt>
          <dd className="mt-0.5 font-display text-[18px] font-extrabold leading-6 tracking-[-0.02em] text-navy-950 tabular-nums">
            {hasToday ? formatVnd(plan.todayAllowance ?? 0) : '—'}
          </dd>
        </div>
        <div className="rounded-inner bg-white/70 px-3 py-2">
          <dt className="text-[10.5px] font-semibold text-text-secondary">Đã chi hôm nay</dt>
          <dd
            className={cn(
              'mt-0.5 font-display text-[18px] font-extrabold leading-6 tracking-[-0.02em] tabular-nums',
              isOver ? 'text-danger-text' : 'text-navy-950',
            )}
          >
            {hasToday ? formatVnd(plan.spentToday) : '—'}
          </dd>
        </div>
        <div className="col-span-2 rounded-inner bg-white/70 px-3 py-2 sm:col-span-1">
          <dt className="text-[10.5px] font-semibold text-text-secondary">{summaryLabel}</dt>
          <dd
            className={cn(
              'mt-0.5 font-display text-[18px] font-extrabold leading-6 tracking-[-0.02em] tabular-nums',
              isOver ? 'text-danger-text' : 'text-primary',
            )}
          >
            {summaryValue}
          </dd>
          {summaryHint ? (
            <p className="text-[10.5px] leading-4 text-text-secondary">{summaryHint}</p>
          ) : null}
        </div>
      </dl>

      {plan.status === 'TODAY_OVER' && plan.tomorrowAllowance !== null ? (
        <p className="mt-3 flex items-start gap-1.5 text-[12px] font-medium leading-5 text-danger-text">
          <Wallet className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>
            Ngày mai được điều chỉnh còn {formatVnd(plan.tomorrowAllowance)}/ngày
            {plan.tomorrowReduced && plan.tomorrowInitialAllowance !== null
              ? ` (trước ${formatVnd(plan.tomorrowInitialAllowance)})`
              : ''}
            .
          </span>
        </p>
      ) : plan.futureReducedDays.length > 0 ? (
        <p className="mt-3 text-[12px] font-medium leading-5 text-warning-text">
          {plan.futureReducedDays.length} ngày tới đã được tự động điều chỉnh theo số tiền thực chi.
        </p>
      ) : null}
    </section>
  );
}
