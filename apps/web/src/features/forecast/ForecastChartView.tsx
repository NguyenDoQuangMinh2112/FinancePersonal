import { tr } from '@/lib/i18n';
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

/**
 * Recharts closing-balance chart, split into its own chunk like the dashboard chart. The
 * month table on the page is its accessible alternative.
 */
export function ForecastChartView({ points, buffer }: ForecastChartViewProps) {
  return (
    <>
      <div
        className="h-[240px] w-full sm:h-[280px]"
        role="img"
        aria-label={tr('Biểu đồ số dư khả dụng cuối mỗi tháng theo dự báo')}
      >
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={points} margin={{ top: 12, right: 8, left: 4, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 5" />
            <XAxis
              dataKey="label"
              tickMargin={8}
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
              formatter={(value) => [formatMillions(Number(value)), tr('Số dư cuối kỳ')]}
              wrapperStyle={{ zIndex: 20 }}
              contentStyle={{
                backgroundColor: 'var(--card)',
                borderColor: 'var(--border)',
                borderRadius: 10,
                fontSize: 12.5,
              }}
              labelStyle={{ color: 'var(--text-primary)' }}
              itemStyle={{ color: 'var(--text-secondary)' }}
            />
            <Area
              type="monotone"
              dataKey="balance"
              stroke="var(--primary)"
              strokeWidth={2}
              fill="var(--primary)"
              fillOpacity={0.12}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-text-secondary">
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="w-4 border-t-2 border-primary" />
          {tr('Số dư cuối kỳ')}
        </li>
        {buffer > 0 ? (
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="w-4 border-t-2 border-dashed border-warning" />
            {tr('Mức an toàn')}
          </li>
        ) : null}
      </ul>
    </>
  );
}
