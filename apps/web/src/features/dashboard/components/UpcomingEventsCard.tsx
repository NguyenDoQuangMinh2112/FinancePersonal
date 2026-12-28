import { tr } from '@/lib/i18n';
import { Gift, Heart, Plane, TreePine, type LucideIcon } from 'lucide-react';
import { MiloMascot } from '@/components/milo/MiloMascot';
import type { EventIcon, UpcomingEventItem } from '../types';
import { CardLink } from './CardLink';
import { DashboardCard } from './DashboardCard';

const EVENT_ICON: Record<EventIcon, LucideIcon> = {
  heart: Heart,
  plane: Plane,
  gift: Gift,
  tree: TreePine,
};

export function UpcomingEventsCard({ events }: { events: UpcomingEventItem[] }) {
  return (
    <DashboardCard
      title={tr('Sự kiện sắp tới')}
      action={<CardLink to="/calendar">{tr('Xem tất cả')}</CardLink>}
      className="h-full"
    >
      {events.length === 0 ? (
        <div className="mt-3 flex flex-1 flex-col items-start justify-center gap-1 py-2">
          <MiloMascot mood="sleeping" size="md" />
          <p className="text-[12.5px] leading-5 text-text-secondary">
            {tr('Chưa có sự kiện sắp tới.')}
          </p>
          <p className="max-w-xs text-[12px] leading-[18px] text-text-secondary">
            {tr('Lưu sinh nhật, chuyến đi hay ngày lễ để được nhắc trước và dự trù chi phí.')}
          </p>
          <div className="-ml-2">
            <CardLink to="/calendar?new=1">{tr('Thêm sự kiện')}</CardLink>
          </div>
        </div>
      ) : (
        <ul className="flex-1 divide-y divide-border max-md:[&>li:nth-child(n+4)]:hidden">
          {events.map((event) => {
            const Icon = EVENT_ICON[event.icon];
            return (
              <li key={event.id} className="flex items-center gap-3 py-3">
                <Icon
                  className="size-5 shrink-0 text-text-secondary"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold leading-5 text-navy-950">
                    {event.title}
                  </p>
                  <p className="truncate text-[12px] leading-4 text-text-secondary">
                    {event.dateLabel}
                  </p>
                </div>
                <span className="shrink-0 text-[12.5px] font-semibold text-navy-950 tabular-nums">
                  {tr('{0} ngày', event.daysUntil)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </DashboardCard>
  );
}
