import { ArrowRight, Gift, Smartphone, WashingMachine, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatVnd } from '../format';
import type { ShoppingIcon, ShoppingPlanItem, ShoppingStatus } from '../types';
import { CardLink } from './CardLink';

const SHOP_ICON: Record<ShoppingIcon, LucideIcon> = {
  phone: Smartphone,
  washer: WashingMachine,
  gift: Gift,
};

const SHOP_THUMB: Record<ShoppingIcon, string> = {
  phone: 'shop-thumb-phone text-primary',
  washer: 'shop-thumb-washer text-navy-800',
  gift: 'shop-thumb-gift text-danger',
};

const STATUS_LABEL: Record<ShoppingStatus, string> = {
  waiting: 'Chờ mua',
  planned: 'Đã lên kế hoạch',
  notStarted: 'Chưa bắt đầu',
};

const STATUS_TONE: Record<ShoppingStatus, string> = {
  waiting: 'bg-warning-bg text-warning-text',
  planned: 'bg-info-bg text-info-text',
  notStarted: 'bg-surface-track text-text-secondary',
};

interface ShoppingPlanCardProps {
  items: ShoppingPlanItem[];
  onViewAll: () => void;
  className?: string;
}

export function ShoppingPlanCard({ items, onViewAll, className }: ShoppingPlanCardProps) {
  return (
    <section className={cn('flex flex-col rounded-card bg-card p-4 shadow-card sm:p-5', className)}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-danger-bg text-danger"
            aria-hidden="true"
          >
            <ShoppingBagIcon />
          </span>
          <h2 className="font-display text-[16px] font-bold leading-6 tracking-[-0.015em] text-navy-950">
            Kế hoạch mua sắm
          </h2>
        </div>
        <button
          type="button"
          onClick={onViewAll}
          className="inline-flex shrink-0 items-center gap-1 rounded-control px-1.5 py-1 text-[11.5px] font-semibold text-link-teal transition-colors hover:bg-success-bg"
        >
          Xem tất cả
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </button>
      </div>

      {items.length === 0 && (
        <div className="mt-3 flex-1 space-y-1">
          <p className="text-[12.5px] leading-5 text-text-secondary">
            Chưa có món nào trong kế hoạch mua sắm.
          </p>
          <p className="text-[12px] leading-[18px] text-text-secondary">
            Ghi món định mua kèm giá dự kiến để biết trước số tiền cần chuẩn bị.
          </p>
          <div className="-ml-1.5">
            <CardLink to="/shopping?new=1">Thêm món cần mua</CardLink>
          </div>
        </div>
      )}

      <ul className="mt-3 flex-1 space-y-0.5">
        {items.map((item) => {
          const Icon = SHOP_ICON[item.icon];
          return (
            <li key={item.id} className="flex items-center gap-3 rounded-inner px-1 py-2">
              <span
                className={cn(
                  'flex size-11 shrink-0 items-center justify-center rounded-inner',
                  SHOP_THUMB[item.icon],
                )}
                aria-hidden="true"
              >
                <Icon className="size-[21px]" strokeWidth={1.9} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold leading-5 text-navy-950">
                  {item.name}
                </p>
                <p className="truncate text-[11.5px] leading-4 text-text-secondary tabular-nums">
                  {formatVnd(item.price)} · {item.plannedMonth}
                </p>
              </div>
              <span
                className={cn(
                  'shrink-0 rounded-pill px-2.5 py-1 text-[10.5px] font-semibold leading-none',
                  STATUS_TONE[item.status],
                )}
              >
                {STATUS_LABEL[item.status]}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ShoppingBagIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" aria-hidden="true">
      <path
        d="M6.5 8.5h11l1 11.5h-13L6.5 8.5Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M9 8.5V7a3 3 0 0 1 6 0v1.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
