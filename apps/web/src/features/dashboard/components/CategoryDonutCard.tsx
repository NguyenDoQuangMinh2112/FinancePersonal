import { Cell, Pie, PieChart, Tooltip } from 'recharts';
import { ShoppingBag } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatMillions, formatVnd } from '../format';
import type { CategoryBreakdown, CategoryColorKey, CategorySpend } from '../types';
import { CardLink } from './CardLink';

const CATEGORY_FILL: Record<CategoryColorKey, string> = {
  food: 'var(--category-food)',
  fun: 'var(--category-fun)',
  shopping: 'var(--category-shopping)',
  transport: 'var(--category-transport)',
  other: 'var(--category-other)',
};

const CATEGORY_DOT: Record<CategoryColorKey, string> = {
  food: 'bg-category-food',
  fun: 'bg-category-fun',
  shopping: 'bg-category-shopping',
  transport: 'bg-category-transport',
  other: 'bg-category-other',
};

interface CategoryTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: CategorySpend }>;
}

function CategoryTooltip({ active, payload }: CategoryTooltipProps) {
  const item = payload?.[0]?.payload;
  if (!active || !item) return null;

  return (
    <div className="rounded-inner border border-border bg-card/95 px-2.5 py-2 text-[11.5px] shadow-popover backdrop-blur-sm">
      <p className="font-semibold text-navy-950">{item.label}</p>
      <p className="mt-0.5 text-text-secondary tabular-nums">
        {formatVnd(item.amount)} · {item.sharePct}%
      </p>
    </div>
  );
}

interface CategoryDonutCardProps {
  categories: CategoryBreakdown;
}

export function CategoryDonutCard({ categories }: CategoryDonutCardProps) {
  const summary = categories.items.map((item) => `${item.label} ${item.sharePct}%`).join(', ');

  return (
    <section className="flex flex-col rounded-card bg-card p-4 shadow-card sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-accent-purple-soft text-accent-purple"
            aria-hidden="true"
          >
            <ShoppingBag className="size-[18px]" strokeWidth={2} />
          </span>
          <h2 className="font-display text-[16px] font-bold leading-6 tracking-[-0.015em] text-navy-950">
            Chi tiêu theo danh mục
          </h2>
        </div>
        <CardLink to="/reports?tab=monthly">Xem báo cáo</CardLink>
      </div>

      {categories.items.length === 0 ? (
        <div className="mt-3 flex-1 space-y-1">
          <p className="text-[12.5px] leading-5 text-text-secondary">
            Chưa có khoản chi nào trong tháng này.
          </p>
          <p className="text-[12px] leading-[18px] text-text-secondary">
            Khi bạn ghi khoản chi, biểu đồ sẽ cho thấy tiền đi vào danh mục nào nhiều nhất.
          </p>
          <div className="-ml-1.5">
            <CardLink to="/transactions?new=1">Ghi giao dịch</CardLink>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex flex-1 items-center gap-3 sm:gap-4">
          <div
            className="relative size-[150px] shrink-0"
            role="img"
            aria-label={`Biểu đồ chi tiêu theo danh mục: ${summary}`}
          >
            <PieChart width={150} height={150}>
              <Pie
                data={categories.items}
                dataKey="amount"
                nameKey="label"
                cx="50%"
                cy="50%"
                innerRadius={50}
                outerRadius={73}
                paddingAngle={1.6}
                startAngle={90}
                endAngle={-270}
                cornerRadius={5}
                stroke="none"
                isAnimationActive={false}
              >
                {categories.items.map((item) => (
                  <Cell key={item.id} fill={CATEGORY_FILL[item.color]} />
                ))}
              </Pie>
              <Tooltip
                content={<CategoryTooltip />}
                wrapperStyle={{ outline: 'none', zIndex: 30 }}
              />
            </PieChart>
            <span className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-display text-[22px] font-extrabold leading-6 tracking-[-0.02em] text-navy-950">
                {formatMillions(categories.total)}
              </span>
              <span className="mt-0.5 text-[10.5px] font-medium text-text-secondary">
                {categories.periodLabel}
              </span>
            </span>
          </div>

          <ul className="min-w-0 flex-1 space-y-2">
            {categories.items.map((item) => (
              <li key={item.id} className="flex items-center gap-2">
                <span
                  className={cn('size-2.5 shrink-0 rounded-full', CATEGORY_DOT[item.color])}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-navy-900">
                  {item.label}
                </span>
                <span className="shrink-0 font-display text-[12.5px] font-bold text-navy-950 tabular-nums">
                  {item.sharePct}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
