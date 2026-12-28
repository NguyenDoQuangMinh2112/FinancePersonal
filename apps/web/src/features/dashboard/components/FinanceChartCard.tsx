import { tr } from '@/lib/i18n';
import { useMemo, useState } from 'react';
import { FinanceChartSkeleton } from '@/components/layout/PageSkeleton';
import { LazyErrorFallback } from '@/lib/lazy-error-boundary';
import { createLazyComponent } from '@/lib/lazy-component';
import { cn } from '@/lib/utils';
import { formatMillions } from '../format';
import type { MonthlyFinancePoint } from '../types';
import type { FinanceChartViewProps } from './FinanceChartView';
import { CardLink } from './CardLink';
import { DashboardCard } from './DashboardCard';
import { financeChartLoader } from './finance-chart-loader';

type RangeValue = 12 | 6 | 3;

const RANGE_OPTIONS: ReadonlyArray<{ value: RangeValue; label: string }> = [
  { value: 12, label: tr('12 tháng') },
  { value: 6, label: tr('6 tháng') },
  { value: 3, label: tr('3 tháng') },
];

const LazyFinanceChartView = createLazyComponent<FinanceChartViewProps>(financeChartLoader, {
  fallback: <FinanceChartSkeleton />,
  errorFallback: (retry) => (
    <LazyErrorFallback
      compact
      className="mt-1 h-[250px] sm:h-[268px] xl:h-[282px]"
      title={tr('Không thể tải biểu đồ')}
      description={tr(
        'Biểu đồ tài chính chưa tải được. Bạn vẫn có thể xem dạng bảng hoặc thử lại.',
      )}
      onRetry={retry}
    />
  ),
  displayName: 'LazyFinanceChartView',
});

interface FinanceChartCardProps {
  year: number;
  months: MonthlyFinancePoint[];
  highlightMonth: string;
}

export function FinanceChartCard({ year, months, highlightMonth }: FinanceChartCardProps) {
  const [range, setRange] = useState<RangeValue>(12);
  const [showTable, setShowTable] = useState(false);

  const visible = useMemo(() => months.slice(months.length - range), [months, range]);
  const highlightIndex = visible.findIndex((point) => point.month === highlightMonth);

  return (
    <DashboardCard
      title={tr('Tình hình tài chính năm {0}', year)}
      action={
        <div
          role="group"
          aria-label={tr('Khoảng thời gian hiển thị')}
          className="inline-flex rounded-control border border-border bg-surface-subtle p-0.5"
        >
          {RANGE_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={range === option.value}
              onClick={() => setRange(option.value)}
              className={cn(
                'h-11 min-w-11 rounded-control px-3 text-[12px] font-semibold transition-colors lg:h-8 lg:min-w-0',
                range === option.value
                  ? 'bg-primary text-primary-foreground'
                  : 'text-text-secondary hover:text-text-primary',
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      }
    >
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] font-medium text-text-secondary">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-chart-income" aria-hidden="true" />
          {tr('Thu nhập')}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-chart-expense" aria-hidden="true" />
          {tr('Chi tiêu')}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-chart-savings" aria-hidden="true" />
          {tr('Tiết kiệm')}
        </span>
      </div>

      {showTable ? (
        <div className="mt-3 min-h-[260px] overflow-x-auto">
          <table className="w-full min-w-[420px] border-collapse text-left text-[12px]">
            <caption className="sr-only">
              {tr('Thu nhập, chi tiêu và tiết kiệm theo tháng - năm {0}', year)}
            </caption>
            <thead>
              <tr className="border-b border-border text-[11px] text-text-secondary">
                <th scope="col" className="py-2 pr-3 font-semibold">
                  {tr('Tháng')}
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-semibold">
                  {tr('Thu nhập')}
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-semibold">
                  {tr('Chi tiêu')}
                </th>
                <th scope="col" className="py-2 text-right font-semibold">
                  {tr('Tiết kiệm')}
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((point) => (
                <tr key={point.month} className="border-b border-border/70 last:border-0">
                  <th scope="row" className="py-2 pr-3 font-semibold text-navy-900">
                    {point.label}
                  </th>
                  <td className="py-2 pr-3 text-right tabular-nums text-navy-800">
                    {formatMillions(point.income)}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums text-navy-800">
                    {formatMillions(point.expense)}
                  </td>
                  <td
                    className={cn(
                      'py-2 text-right font-semibold tabular-nums',
                      point.savings < 0 ? 'text-danger-text' : 'text-success-text',
                    )}
                  >
                    {formatMillions(point.savings, { sign: true })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <LazyFinanceChartView
          data={visible}
          range={range}
          year={year}
          highlightIndex={highlightIndex}
        />
      )}

      <div className="mt-2 flex flex-wrap items-center justify-end gap-1">
        <CardLink to={`/reports?tab=annual&year=${year}`}>{tr('Xem báo cáo')}</CardLink>
        <button
          type="button"
          aria-pressed={showTable}
          onClick={() => setShowTable((value) => !value)}
          className="inline-flex min-h-11 items-center rounded-control px-2 text-[12px] font-semibold text-primary transition-colors hover:bg-info-bg lg:min-h-8"
        >
          {showTable ? tr('Xem biểu đồ') : tr('Xem dạng bảng')}
        </button>
      </div>
    </DashboardCard>
  );
}
