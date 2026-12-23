import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatMillions } from '@/features/dashboard/format';

export interface ForecastChartPoint {
  label: string;
  /** Whole VND, display-only (the money itself stays a decimal string elsewhere). */
  balance: number;
}

export interface ForecastChartViewProps {
  points: ForecastChartPoint[];
  /** Safety buffer in whole VND; 0 hides the dashed line. */
  buffer: number;
}

/** Recharts closing-balance chart, split into its own chunk like the dashboard chart. */
export function ForecastChartView({ points, buffer }: ForecastChartViewProps) {
  return (
    <div
      className="h-[240px] w-full sm:h-[280px]"
      role="img"
      aria-label="Biểu đồ số dư khả dụng cuối mỗi tháng theo dự báo"
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={points} margin={{ top: 12, right: 8, left: 4, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 5" />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fill: 'var(--text-secondary)', fontSize: 11.5 }}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            width={52}
            tickFormatter={(value: number) => formatMillions(value)}
            tick={{ fill: 'var(--text-tertiary)', fontSize: 11 }}
          />
          <ReferenceLine y={0} stroke="var(--border-strong)" />
          {buffer > 0 ? (
            <ReferenceLine y={buffer} stroke="var(--warning)" strokeDasharray="6 4" />
          ) : null}
          <Tooltip
            formatter={(value) => [formatMillions(Number(value)), 'Số dư cuối kỳ']}
            wrapperStyle={{ outline: 'none', zIndex: 20 }}
          />
          <Area
            type="monotone"
            dataKey="balance"
            stroke="var(--info)"
            strokeWidth={2}
            fill="var(--info)"
            fillOpacity={0.12}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
