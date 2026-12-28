import { tr } from '@/lib/i18n';
import { useId } from 'react';
import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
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

  let summaryLabel = tr('Còn lại hôm nay');
  let summaryValue = hasToday ? formatVnd(Math.max(0, remainingToday)) : tr('Ngoài kỳ');
  let summaryHint = '';

  if (plan.status === 'NOT_STARTED' && plan.periodStart) {
    summaryLabel = tr('Kỳ bắt đầu');
    summaryValue = formatDateViShort(plan.periodStart);
    summaryHint = tr('Hạn mức dự kiến {0}/ngày', formatVnd(plan.baseDailyAllowance));
  } else if (plan.status === 'ENDED') {
    summaryLabel = tr('Kỳ đã kết thúc');
    summaryValue =
      plan.remainingBudget >= 0
        ? tr('Còn {0}', formatVnd(plan.remainingBudget))
        : tr('Vượt {0}', formatVnd(-plan.remainingBudget));
    summaryHint = tr(
      'Đã chi {0} / {1}',
      formatVnd(plan.totalSpent),
      formatVnd(plan.config.totalAmount),
    );
  } else if (isOver && hasToday) {
    summaryLabel = tr('Vượt hôm nay');
    summaryValue = formatVnd(plan.todayOverspentBy);
  }

  return (
    <section
      aria-labelledby={headingId}
      className="@container rounded-card border border-border bg-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div>
          <h2
            id={headingId}
            className="font-display text-[16px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
          >
            {tr('Hạn mức chi tiêu hôm nay')}
          </h2>
          <p className="text-[12px] leading-4 text-text-secondary tabular-nums">
            {tr('{0} · {1} ngày', formatDateViShort(todayKey), plan.config.days)}
          </p>
        </div>

        <Link
          to="/budgets?tab=daily"
          className="inline-flex min-h-11 items-center gap-1.5 text-[12.5px] font-semibold text-info-text hover:underline lg:min-h-10"
        >
          {tr('Xem lịch ngân sách')}
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </div>

      {/* Container query: the card is also used at half the Dashboard width. */}
      <dl className="mt-3 grid grid-cols-2 gap-y-3 border-t border-border pt-3 @md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] @md:divide-x @md:divide-border">
        <div className="col-span-2 @md:col-span-1 @md:pr-3">
          <dt className="text-[12px] font-semibold text-text-secondary">{summaryLabel}</dt>
          <dd
            className={cn(
              'mt-0.5 font-display text-[24px] font-extrabold leading-8 tracking-[-0.02em] tabular-nums',
              isOver
                ? 'text-danger-text'
                : plan.status === 'BUDGET_EXHAUSTED'
                  ? 'text-warning-text'
                  : 'text-navy-950',
            )}
          >
            {summaryValue}
          </dd>
          {summaryHint ? (
            <dd className="text-[11.5px] leading-4 text-text-secondary">{summaryHint}</dd>
          ) : null}
        </div>
        <div className="@md:px-3">
          <dt className="text-[12px] font-semibold text-text-secondary">{tr('Hạn mức hôm nay')}</dt>
          <dd className="mt-0.5 font-display text-[16px] font-bold leading-6 text-navy-950 tabular-nums">
            {hasToday ? formatVnd(plan.todayAllowance ?? 0) : tr('Ngoài kỳ')}
          </dd>
        </div>
        <div className="@md:pl-3">
          <dt className="text-[12px] font-semibold text-text-secondary">{tr('Đã chi hôm nay')}</dt>
          <dd className="mt-0.5 font-display text-[16px] font-bold leading-6 text-navy-950 tabular-nums">
            {hasToday ? formatVnd(plan.spentToday) : tr('Ngoài kỳ')}
          </dd>
        </div>
      </dl>

      {plan.status === 'TODAY_OVER' && plan.tomorrowAllowance !== null ? (
        <p className="mt-3 text-[12.5px] font-medium leading-5 text-danger-text">
          {tr(
            'Ngày mai được điều chỉnh còn {0}/ngày{1}.',
            formatVnd(plan.tomorrowAllowance),
            plan.tomorrowReduced && plan.tomorrowInitialAllowance !== null
              ? tr(' (trước {0})', formatVnd(plan.tomorrowInitialAllowance))
              : '',
          )}
        </p>
      ) : plan.futureReducedDays.length > 0 ? (
        <p className="mt-3 text-[12.5px] font-medium leading-5 text-warning-text">
          {tr(
            '{0} ngày tới đã được tự động điều chỉnh theo số tiền thực chi.',
            plan.futureReducedDays.length,
          )}
        </p>
      ) : null}
    </section>
  );
}
