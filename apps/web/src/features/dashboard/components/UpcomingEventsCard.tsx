import {
  ArrowRight,
  CalendarDays,
  Gift,
  Heart,
  Plane,
  TreePine,
  type LucideIcon,
} from 'lucide-react';
import { MiloMascot } from '@/components/milo/MiloMascot';
import { cn } from '@/lib/utils';
import type { EventIcon, EventTone, UpcomingEventItem } from '../types';
import { CardLink } from './CardLink';

const EVENT_ICON: Record<EventIcon, LucideIcon> = {
  heart: Heart,
  plane: Plane,
  gift: Gift,
  tree: TreePine,
};

const ICON_TILE: Record<EventTone, string> = {
  pink: 'bg-danger-bg text-danger',
  blue: 'bg-info-bg text-primary',
  purple: 'bg-accent-purple-soft text-accent-purple',
  green: 'bg-success-bg text-success',
};

const DAY_CHIP: Record<EventTone, string> = {
  pink: 'bg-danger-bg text-danger-text',
  blue: 'bg-info-bg text-info-text',
  purple: 'bg-accent-purple-soft text-accent-purple',
  green: 'bg-success-bg text-success-text',
};

interface UpcomingEventsCardProps {
  events: UpcomingEventItem[];
  onViewAll: () => void;
}

export function UpcomingEventsCard({ events, onViewAll }: UpcomingEventsCardProps) {
  return (
    <section className="flex h-full flex-col rounded-card bg-card p-4 shadow-card sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-success-bg text-success"
            aria-hidden="true"
          >
            <CalendarDays className="size-[18px]" strokeWidth={2} />
          </span>
          <h2 className="font-display text-[16px] font-bold leading-6 tracking-[-0.015em] text-navy-950">
            Sự kiện sắp tới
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

      {events.length === 0 && (
        <div className="mt-3 flex flex-1 flex-col items-center justify-center gap-1 py-2 text-center">
          <MiloMascot mood="sleeping" size="md" />
          <p className="text-[12.5px] leading-5 text-text-secondary">Chưa có sự kiện sắp tới.</p>
          <p className="max-w-xs text-[12px] leading-[18px] text-text-secondary">
            Lưu sinh nhật, chuyến đi hay ngày lễ để được nhắc trước và dự trù chi phí.
          </p>
          <CardLink to="/calendar?new=1">Thêm sự kiện</CardLink>
        </div>
      )}

      <ul className="mt-3 flex-1 space-y-0.5">
        {events.map((event) => {
          const Icon = EVENT_ICON[event.icon];
          return (
            <li key={event.id} className="flex items-center gap-3 rounded-inner px-1 py-2">
              <span
                className={cn(
                  'flex size-10 shrink-0 items-center justify-center rounded-inner',
                  ICON_TILE[event.tone],
                )}
                aria-hidden="true"
              >
                <Icon className="size-[19px]" strokeWidth={2} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold leading-5 text-navy-950">
                  {event.title}
                </p>
                <p className="truncate text-[11.5px] leading-4 text-text-secondary">
                  {event.dateLabel}
                </p>
              </div>
              <span
                className={cn(
                  'shrink-0 rounded-pill px-2.5 py-1 text-[10.5px] font-semibold leading-none tabular-nums',
                  DAY_CHIP[event.tone],
                )}
              >
                {event.daysUntil} ngày
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
