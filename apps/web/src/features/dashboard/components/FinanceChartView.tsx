import { tr } from '@/lib/i18n';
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

// Small amounts still need distinct axis labels ("0,5tr"), so keep up to two decimals.
const axisFormatter = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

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

  return (
    <div className="min-w-[164px] rounded-inner border border-border bg-card px-3 py-2 shadow-popover">
      <p className="text-[12px] font-semibold text-text-secondary">{label ?? point.label}</p>
      <div className="mt-1 space-y-1 text-[12px]">
        <TooltipRow
          color="var(--chart-income)"
          label={tr('Thu nhập')}
          value={formatMillions(point.income)}
        />
        <TooltipRow
          color="var(--chart-expense)"
          label={tr('Chi tiêu')}
          value={formatMillions(point.expense)}
        />
        <TooltipRow
          color="var(--chart-savings)"
          label={tr('Tiết kiệm')}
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
  return (
    <div
      className="mt-1 h-[250px] w-full sm:h-[268px] xl:h-[282px]"
      role="img"
      aria-label={tr(
        'Biểu đồ cột thu nhập, chi tiêu và đường tiết kiệm {0} tháng năm {1}',
        range,
        year,
      )}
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
            width={52}
            tickFormatter={(value: number) => tr('{0}tr', axisFormatter.format(value / 1_000_000))}
            tick={{ fill: 'var(--text-secondary)', fontSize: 12 }}
          />
          <ReferenceLine y={0} stroke="var(--border-strong)" />
          <Tooltip
            cursor={{ fill: 'var(--surface-subtle)' }}
            defaultIndex={highlightIndex >= 0 ? highlightIndex : undefined}
            wrapperStyle={{ outline: 'none', zIndex: 20 }}
            content={<FinanceTooltip />}
          />
          <Bar
            dataKey="income"
            name={tr('Thu nhập')}
            fill="var(--chart-income)"
            radius={[2, 2, 0, 0]}
            maxBarSize={range === 12 ? 11 : 18}
            isAnimationActive={false}
          />
          <Bar
            dataKey="expense"
            name={tr('Chi tiêu')}
            fill="var(--chart-expense)"
            radius={[2, 2, 0, 0]}
            maxBarSize={range === 12 ? 11 : 18}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="savings"
            name={tr('Tiết kiệm')}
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
