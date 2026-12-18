import { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChartColumnIncreasing } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatMillions } from '../format';
import type { MonthlyFinancePoint } from '../types';

type RangeValue = 12 | 6 | 3;

const RANGE_OPTIONS: ReadonlyArray<{ value: RangeValue; label: string }> = [
  { value: 12, label: '12 tháng' },
  { value: 6, label: '6 tháng' },
  { value: 3, label: '3 tháng' },
];

interface FinanceTooltipEntry {
  dataKey?: string | number | ((obj: unknown) => unknown);
  value?: number | string;
  payload?: MonthlyFinancePoint;
}

interface FinanceTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<FinanceTooltipEntry>;
  label?: string | number;
}

function TooltipRow({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="flex items-center gap-1.5 text-text-secondary">
        <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
        {label}
      </span>
      <span className="font-semibold text-navy-950 tabular-nums">{value}</span>
    </div>
  );
}

function FinanceTooltip({ active, payload, label }: FinanceTooltipProps) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;

  const negative = point.savings < 0;

  return (
    <div className="min-w-[152px] rounded-inner border border-border bg-card/95 px-3 py-2 shadow-popover backdrop-blur-sm">
      <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-text-tertiary">
        {label ?? point.label}
      </p>
      <p
        className={cn(
          'font-display text-[18px] font-extrabold leading-6 tabular-nums',
          negative ? 'text-danger-text' : 'text-success-text',
        )}
      >
        {formatMillions(point.savings, { sign: true })}
      </p>
      <div className="mt-1.5 space-y-1 text-[11px]">
        <TooltipRow
          color="var(--chart-income)"
          label="Thu nhập"
          value={formatMillions(point.income)}
        />
        <TooltipRow
          color="var(--chart-expense)"
          label="Chi tiêu"
          value={formatMillions(point.expense)}
        />
        <TooltipRow
          color="var(--chart-savings)"
          label="Tiết kiệm"
          value={formatMillions(point.savings, { sign: true })}
        />
      </div>
    </div>
  );
}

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
  // Chart data stays in whole VND; the axis domain and ticks use the same unit so
  // Recharts never has to mix raw amounts with millions.
  const hasNegative = visible.some((point) => point.savings < 0);
  const yDomain: [number, number] = hasNegative ? [-10_000_000, 40_000_000] : [0, 40_000_000];
  const yTicks = hasNegative
    ? [-10_000_000, 0, 10_000_000, 20_000_000, 30_000_000, 40_000_000]
    : [0, 10_000_000, 20_000_000, 30_000_000, 40_000_000];
  const formatAxisTick = (value: number) => `${Math.trunc(value / 1_000_000)}tr`;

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
        <div
          className="mt-1 h-[250px] w-full sm:h-[268px] xl:h-[282px]"
          role="img"
          aria-label={`Biểu đồ cột thu nhập, chi tiêu và đường tiết kiệm ${range} tháng năm ${year}`}
        >
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              key={range}
              data={visible}
              margin={{ top: 14, right: 6, left: 4, bottom: 0 }}
              barGap={2}
            >
              <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 5" />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fill: 'var(--text-secondary)', fontSize: 12, fontWeight: 500 }}
                dy={8}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                width={46}
                domain={yDomain}
                ticks={yTicks}
                tickFormatter={formatAxisTick}
                tick={{ fill: 'var(--text-tertiary)', fontSize: 11.5 }}
              />
              <ReferenceLine y={0} stroke="var(--border-strong)" />
              <Tooltip
                cursor={{ fill: 'rgba(241, 107, 120, 0.08)' }}
                defaultIndex={highlightIndex >= 0 ? highlightIndex : undefined}
                wrapperStyle={{ outline: 'none', zIndex: 20 }}
                content={<FinanceTooltip />}
              />
              <Bar
                dataKey="income"
                name="Thu nhập"
                fill="var(--chart-income)"
                radius={[5, 5, 0, 0]}
                maxBarSize={range === 12 ? 11 : 18}
                isAnimationActive={false}
              />
              <Bar
                dataKey="expense"
                name="Chi tiêu"
                fill="var(--chart-expense)"
                radius={[5, 5, 0, 0]}
                maxBarSize={range === 12 ? 11 : 18}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="savings"
                name="Tiết kiệm"
                stroke="var(--chart-savings)"
                strokeWidth={2.5}
                dot={{
                  r: 4,
                  fill: 'var(--card)',
                  stroke: 'var(--chart-savings)',
                  strokeWidth: 2.5,
                }}
                activeDot={{
                  r: 5.5,
                  fill: 'var(--card)',
                  stroke: 'var(--chart-savings)',
                  strokeWidth: 3,
                }}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="mt-2 flex justify-end">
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
