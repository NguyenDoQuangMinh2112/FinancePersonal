import type { ActivityItemDto } from '@finmate/contracts';
import {
  Activity,
  ArrowLeftRight,
  CalendarDays,
  Landmark,
  MessageCircle,
  PiggyBank,
  Receipt,
  Repeat,
  ShoppingBag,
  Tags,
  Target,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router';
import {
  activityEntityLabel,
  activityHref,
  activityLabel,
  formatActivityTime,
  formatActivityTimestamp,
} from './activity-format';

const ENTITY_ICONS: Record<string, LucideIcon> = {
  transaction: Receipt,
  transfer: ArrowLeftRight,
  account: Landmark,
  category: Tags,
  budget: Wallet,
  annual_goal: Target,
  savings_goal: PiggyBank,
  savings_contribution: PiggyBank,
  event: CalendarDays,
  event_expense: CalendarDays,
  shopping_item: ShoppingBag,
  recurring_rule: Repeat,
  ai_action_proposal: MessageCircle,
  ai_memory: MessageCircle,
  assistant_event_draft: CalendarDays,
};

interface ActivityRowProps {
  item: ActivityItemDto;
  timeZone: string;
}

/** One feed row: record-type icon, Vietnamese label (linked to the record), relative time. */
export function ActivityRow({ item, timeZone }: ActivityRowProps) {
  const Icon = ENTITY_ICONS[item.entityType] ?? Activity;
  const label = activityLabel(item);
  const href = activityHref(item);

  return (
    // Sized by its own width, not the viewport: the Dashboard shows these rows in a narrow card.
    <li className="@container relative">
      <div className="flex min-h-14 items-center gap-3 py-2 @xl:min-h-11">
        <Icon
          className="size-[18px] shrink-0 text-text-tertiary"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1 @xl:grid @xl:grid-cols-[3fr_2fr] @xl:items-center @xl:gap-4">
          <p className="truncate text-[13px] font-semibold leading-5 text-navy-950">
            {href ? (
              // ::after stretches the link over the row for a full-size touch target.
              <Link
                to={href}
                className="after:absolute after:inset-0 hover:text-primary hover:underline"
              >
                {label}
              </Link>
            ) : (
              label
            )}
          </p>
          <p className="text-[11.5px] leading-4 text-text-secondary">{activityEntityLabel(item)}</p>
        </div>
        <time
          dateTime={item.createdAt}
          title={formatActivityTimestamp(item.createdAt, timeZone)}
          className="relative shrink-0 text-[11.5px] leading-4 text-text-secondary tabular-nums"
        >
          {formatActivityTime(item.createdAt, timeZone)}
        </time>
      </div>
    </li>
  );
}
