import { useMemo, useState } from 'react';
import { ChartColumnIncreasing } from 'lucide-react';
import { FinanceChartSkeleton } from '@/components/layout/PageSkeleton';
import { LazyErrorFallback } from '@/lib/lazy-error-boundary';
import { createLazyComponent } from '@/lib/lazy-component';
import { cn } from '@/lib/utils';
import { formatMillions } from '../format';
import type { MonthlyFinancePoint } from '../types';
import type { FinanceChartViewProps } from './FinanceChartView';
import { CardLink } from './CardLink';
import { financeChartLoader } from './finance-chart-loader';

type RangeValue = 12 | 6 | 3;

const RANGE_OPTIONS: ReadonlyArray<{ value: RangeValue; label: string }> = [
  { value: 12, label: '12 tháng' },
  { value: 6, label: '6 tháng' },
  { value: 3, label: '3 tháng' },
];

const LazyFinanceChartView = createLazyComponent<FinanceChartViewProps>(financeChartLoader, {
  fallback: <FinanceChartSkeleton />,
  errorFallback: (retry) => (
    <LazyErrorFallback
      compact
      className="mt-1 h-[250px] sm:h-[268px] xl:h-[282px]"
      title="Không thể tải biểu đồ"
      description="Biểu đồ tài chính chưa tải được. Bạn vẫn có thể xem dạng bảng hoặc thử lại."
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
    <section className="flex flex-col rounded-card bg-card p-4 shadow-card sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-info-bg text-primary"
            aria-hidden="true"
          >
            <ChartColumnIncreasing className="size-[18px]" strokeWidth={2} />
          </span>
          <h2 className="font-display text-[16px] font-bold leading-6 tracking-[-0.015em] text-navy-950 sm:text-[17px]">
            Tình hình tài chính năm {year}
          </h2>
        </div>

        <div
          role="group"
          aria-label="Khoảng thời gian hiển thị"
          className="inline-flex rounded-pill bg-surface-track p-1"
        >
          {RANGE_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={range === option.value}
              onClick={() => setRange(option.value)}
              className={cn(
                'h-7 rounded-pill px-3 text-[11.5px] font-semibold transition-colors',
                range === option.value
                  ? 'bg-navy-950 text-white shadow-sm'
                  : 'text-text-secondary hover:text-navy-900',
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-end gap-x-4 gap-y-1 text-[11.5px] font-medium text-text-secondary">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-chart-income" aria-hidden="true" />
          Thu nhập
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-chart-expense" aria-hidden="true" />
          Chi tiêu
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-chart-savings" aria-hidden="true" />
          Tiết kiệm
        </span>
      </div>

      {showTable ? (
        <div className="mt-3 min-h-[260px] overflow-x-auto">
          <table className="w-full min-w-[420px] border-collapse text-left text-[12px]">
            <caption className="sr-only">
              Thu nhập, chi tiêu và tiết kiệm theo tháng — năm {year}
            </caption>
            <thead>
              <tr className="border-b border-border text-[10.5px] uppercase tracking-[0.05em] text-text-tertiary">
                <th scope="col" className="py-2 pr-3 font-semibold">
                  Tháng
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-semibold">
                  Thu nhập
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-semibold">
                  Chi tiêu
                </th>
                <th scope="col" className="py-2 text-right font-semibold">
                  Tiết kiệm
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

      <div className="mt-2 flex items-center justify-end gap-1">
        <CardLink to={`/reports?tab=annual&year=${year}`}>Xem báo cáo</CardLink>
        <button
          type="button"
          aria-pressed={showTable}
          onClick={() => setShowTable((value) => !value)}
          className="rounded-control px-2 py-1 text-[11.5px] font-semibold text-link-teal transition-colors hover:bg-success-bg"
        >
          {showTable ? 'Xem biểu đồ' : 'Xem dạng bảng'}
        </button>
      </div>
    </section>
  );
}
