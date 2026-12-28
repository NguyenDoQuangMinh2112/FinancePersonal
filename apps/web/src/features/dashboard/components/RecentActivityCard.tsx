import { tr } from '@/lib/i18n';
import type { ActivityItemDto } from '@finmate/contracts';
import { ActivityRow } from '@/features/activity/ActivityRow';
import { CardLink } from './CardLink';
import { DashboardCard } from './DashboardCard';

interface RecentActivityCardProps {
  items: ActivityItemDto[];
  timeZone: string;
}

/** Dashboard row 5: the latest audit rows, each linked to its record; "Xem tất cả" opens `/activity`. */
export function RecentActivityCard({ items, timeZone }: RecentActivityCardProps) {
  return (
    <DashboardCard
      title={tr('Hoạt động gần đây')}
      action={<CardLink to="/activity">{tr('Xem tất cả')}</CardLink>}
    >
      {items.length === 0 ? (
        <p className="mt-3 text-[12.5px] leading-5 text-text-secondary">
          {tr('Chưa có hoạt động nào. Các thay đổi bạn ghi lại sẽ hiện ở đây.')}
        </p>
      ) : (
        <ul className="mt-1 divide-y divide-border max-md:[&>li:nth-child(n+4)]:hidden">
          {items.map((item) => (
            <ActivityRow key={item.id} item={item} timeZone={timeZone} />
          ))}
        </ul>
      )}
    </DashboardCard>
  );
}
