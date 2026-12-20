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
import { cn } from '@/lib/utils';
import { formatMillions } from '../format';
import type { MonthlyFinancePoint } from '../types';

export interface FinanceChartViewProps {
  data: MonthlyFinancePoint[];
  range: 12 | 6 | 3;
  year: number;
  highlightIndex: number;
}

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

/**
 * Heavy Recharts view split into its own chunk so the Dashboard shell paints
 * before the charting library is parsed. Keeps the previous role="img",
 * accessible name and fixed heights to avoid layout shift.
 */
export function FinanceChartView({ data, range, year, highlightIndex }: FinanceChartViewProps) {
  // Chart data stays in whole VND; the axis domain and ticks use the same unit so
  // Recharts never has to mix raw amounts with millions.
  const hasNegative = data.some((point) => point.savings < 0);
  const yDomain: [number, number] = hasNegative ? [-10_000_000, 40_000_000] : [0, 40_000_000];
  const yTicks = hasNegative
    ? [-10_000_000, 0, 10_000_000, 20_000_000, 30_000_000, 40_000_000]
    : [0, 10_000_000, 20_000_000, 30_000_000, 40_000_000];
  const formatAxisTick = (value: number) => `${Math.trunc(value / 1_000_000)}tr`;

  return (
    <div
      className="mt-1 h-[250px] w-full sm:h-[268px] xl:h-[282px]"
      role="img"
      aria-label={`Biểu đồ cột thu nhập, chi tiêu và đường tiết kiệm ${range} tháng năm ${year}`}
    >
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          key={range}
          data={data}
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
  );
}
