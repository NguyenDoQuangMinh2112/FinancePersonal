import { tr } from '@/lib/i18n';
import { formatMillions, formatVnd } from '../format';
import type { AnnualGoalSummary } from '../types';
import { CardLink } from './CardLink';
import { DashboardCard } from './DashboardCard';

interface AnnualGoalCardProps {
  goal: AnnualGoalSummary;
  className?: string;
}

export function AnnualGoalCard({ goal, className }: AnnualGoalCardProps) {
  return (
    <DashboardCard
      title={tr('Mục tiêu năm {0}', goal.year)}
      action={<CardLink to={`/goals?year=${goal.year}`}>{tr('Xem chi tiết')}</CardLink>}
      className={className}
    >
      <div className="mt-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <span className="font-display text-[30px] font-bold leading-9 tracking-[-0.025em] text-navy-950 tabular-nums">
          {goal.progressPct}%
        </span>
        <p className="flex flex-wrap items-baseline gap-x-1.5 pb-1 tabular-nums">
          <span className="font-display text-[16px] font-bold leading-6 text-navy-950">
            {formatVnd(goal.saved)}
          </span>
          <span className="text-[12px] text-text-secondary">/ {formatVnd(goal.target)}</span>
        </p>
      </div>
      <div
        role="progressbar"
        aria-label={tr('Tiến độ mục tiêu năm {0}', goal.year)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={goal.progressPct}
        className="mt-1.5 h-3 w-full overflow-hidden rounded-full bg-surface-track"
      >
        <div className="h-full rounded-full bg-success" style={{ width: `${goal.progressPct}%` }} />
      </div>

      <div className="mt-3 flex flex-1 flex-col xl:flex-row xl:flex-wrap xl:items-center xl:gap-x-5">
        <p className="text-[13px] font-semibold leading-5 text-navy-950">{goal.statusTitle}</p>
        <p className="text-[12.5px] leading-5 text-text-secondary">
          {tr('Tiết kiệm trung bình {0}/tháng', formatMillions(goal.averageMonthly))}
        </p>
        <p className="text-[12.5px] leading-5 text-text-secondary">
          {goal.target > 0
            ? tr('Còn {0} tháng để hoàn thành mục tiêu!', goal.monthsLeft)
            : tr(
                'Tạo mục tiêu năm “Theo số tiền” (ví dụ: tiết kiệm 120.000.000đ) để theo dõi tiến độ tại đây.',
              )}
        </p>
        <div className="-ml-2 mt-auto flex flex-wrap items-center pt-2 xl:-mr-2 xl:ml-auto xl:mt-0 xl:pt-0">
          {goal.target > 0 ? null : (
            <CardLink to={`/goals?year=${goal.year}`}>{tr('Đặt mục tiêu năm')}</CardLink>
          )}
          <CardLink to="/forecast">{tr('Xem dự báo cuối năm')}</CardLink>
        </div>
      </div>
    </DashboardCard>
  );
}
