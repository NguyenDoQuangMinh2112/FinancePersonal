import type { ActivityItemDto } from '@finmate/contracts';
import { History } from 'lucide-react';
import { ActivityRow } from '@/features/activity/ActivityRow';
import { CardLink } from './CardLink';

interface RecentActivityCardProps {
  items: ActivityItemDto[];
  timeZone: string;
}

/** Dashboard row 5: the latest audit rows, each linked to its record; "Xem tất cả" opens `/activity`. */
export function RecentActivityCard({ items, timeZone }: RecentActivityCardProps) {
  return (
    <section className="rounded-card bg-card p-4 shadow-card sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-info-bg text-primary"
            aria-hidden="true"
          >
            <History className="size-[18px]" strokeWidth={2} />
          </span>
          <h2 className="font-display text-[16px] font-bold leading-6 tracking-[-0.015em] text-navy-950">
            Hoạt động gần đây
          </h2>
        </div>
        <CardLink to="/activity">Xem tất cả</CardLink>
      </div>

      {items.length === 0 ? (
        <p className="mt-3 text-[12.5px] leading-5 text-text-secondary">
          Chưa có hoạt động nào. Các thay đổi bạn ghi lại sẽ hiện ở đây.
        </p>
      ) : (
        <ul className="mt-1 divide-y divide-border">
          {items.map((item) => (
            <ActivityRow key={item.id} item={item} timeZone={timeZone} />
          ))}
        </ul>
      )}
    </section>
  );
}
