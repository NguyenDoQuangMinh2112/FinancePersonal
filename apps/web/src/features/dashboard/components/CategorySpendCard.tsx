import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { formatMillions, formatVnd } from '../format';
import type { CategoryBreakdown, CategoryColorKey } from '../types';
import { CardLink } from './CardLink';
import { DashboardCard } from './DashboardCard';

const CATEGORY_FILL: Record<CategoryColorKey, string> = {
  food: 'bg-category-food',
  fun: 'bg-category-fun',
  shopping: 'bg-category-shopping',
  transport: 'bg-category-transport',
  other: 'bg-category-other',
};

/** One stacked bar for the whole month, then a labelled row per category with its amount. */
export function CategorySpendCard({ categories }: { categories: CategoryBreakdown }) {
  const summary = categories.items.map((item) => `${item.label} ${item.sharePct}%`).join(', ');

  return (
    <DashboardCard
      title={tr('Chi tiêu theo danh mục')}
      action={<CardLink to="/reports?tab=monthly">{tr('Xem báo cáo')}</CardLink>}
    >
      {categories.items.length === 0 ? (
        <div className="mt-3 flex-1 space-y-1">
          <p className="text-[12.5px] leading-5 text-text-secondary">
            {tr('Chưa có khoản chi nào trong tháng này.')}
          </p>
          <p className="text-[12px] leading-[18px] text-text-secondary">
            {tr('Khi bạn ghi khoản chi, biểu đồ sẽ cho thấy tiền đi vào danh mục nào nhiều nhất.')}
          </p>
          <div className="-ml-2">
            <CardLink to="/transactions?new=1">{tr('Ghi giao dịch')}</CardLink>
          </div>
        </div>
      ) : (
        <>
          <p className="mt-3 flex items-baseline gap-1.5">
            <span className="font-display text-[22px] font-bold leading-7 tracking-[-0.02em] text-navy-950 tabular-nums">
              {formatMillions(categories.total)}
            </span>
            <span className="text-[12px] text-text-secondary">{categories.periodLabel}</span>
          </p>
          <div
            role="img"
            aria-label={tr('Biểu đồ chi tiêu theo danh mục: {0}', summary)}
            className="mt-2 flex h-3 gap-0.5 overflow-hidden rounded-full"
          >
            {categories.items.map((item) => (
              <span
                key={item.id}
                className={CATEGORY_FILL[item.color]}
                style={{ flexGrow: Math.max(item.amount, 0), flexBasis: 0 }}
              />
            ))}
          </div>
          <ul className="mt-2 divide-y divide-border">
            {categories.items.map((item) => (
              <li key={item.id} className="flex items-center gap-2 py-2 text-[12.5px] leading-5">
                <span
                  className={cn('size-2.5 shrink-0 rounded-full', CATEGORY_FILL[item.color])}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 truncate font-medium text-navy-950">
                  {item.label}
                </span>
                <span className="shrink-0 text-text-secondary tabular-nums">
                  {formatVnd(item.amount)}
                </span>
                <span className="w-9 shrink-0 text-right font-semibold text-navy-950 tabular-nums">
                  {item.sharePct}%
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </DashboardCard>
  );
}
