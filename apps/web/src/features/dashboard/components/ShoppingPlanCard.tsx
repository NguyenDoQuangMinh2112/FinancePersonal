import { tr } from '@/lib/i18n';
import { ShoppingBag, Smartphone, WashingMachine, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatVnd } from '../format';
import type { ShoppingIcon, ShoppingPlanItem, ShoppingStatus } from '../types';
import { CardLink } from './CardLink';
import { DashboardCard } from './DashboardCard';

const SHOP_ICON: Record<ShoppingIcon, LucideIcon> = {
  phone: Smartphone,
  washer: WashingMachine,
  gift: ShoppingBag,
};

const STATUS_LABEL: Record<ShoppingStatus, string> = {
  waiting: tr('Chờ mua'),
  planned: tr('Đã lên kế hoạch'),
  notStarted: tr('Chưa bắt đầu'),
};

const STATUS_TONE: Record<ShoppingStatus, string> = {
  waiting: 'text-warning-text',
  planned: 'text-info-text',
  notStarted: 'text-text-secondary',
};

interface ShoppingPlanCardProps {
  items: ShoppingPlanItem[];
  className?: string;
}

export function ShoppingPlanCard({ items, className }: ShoppingPlanCardProps) {
  return (
    <DashboardCard
      title={tr('Kế hoạch mua sắm')}
      action={<CardLink to="/shopping">{tr('Xem tất cả')}</CardLink>}
      className={className}
    >
      {items.length === 0 ? (
        <div className="mt-3 flex-1 space-y-1">
          <p className="text-[12.5px] leading-5 text-text-secondary">
            {tr('Chưa có món nào trong kế hoạch mua sắm.')}
          </p>
          <p className="text-[12px] leading-[18px] text-text-secondary">
            {tr('Ghi món định mua kèm giá dự kiến để biết trước số tiền cần chuẩn bị.')}
          </p>
          <div className="-ml-2 mt-1">
            <CardLink to="/shopping?new=1">{tr('Thêm món cần mua')}</CardLink>
          </div>
        </div>
      ) : (
        <ul className="flex-1 divide-y divide-border max-md:[&>li:nth-child(n+4)]:hidden">
          {items.map((item) => {
            const Icon = SHOP_ICON[item.icon];
            return (
              <li key={item.id} className="flex items-center gap-3 py-2.5">
                <Icon
                  className="size-5 shrink-0 text-text-secondary"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold leading-5 text-navy-950">
                    {item.name}
                  </p>
                  <p className="truncate text-[12px] leading-4 text-text-secondary tabular-nums">
                    {formatVnd(item.price)} · {item.plannedMonth}
                  </p>
                </div>
                <span
                  className={cn('shrink-0 text-[12px] font-semibold', STATUS_TONE[item.status])}
                >
                  {STATUS_LABEL[item.status]}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </DashboardCard>
  );
}
