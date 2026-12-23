import type { ActivityItemDto } from '@finmate/contracts';
import {
  Activity,
  ArrowLeftRight,
  CalendarDays,
  Landmark,
  PiggyBank,
  Receipt,
  Repeat,
  ShoppingBag,
  Sparkles,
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
  ai_action_proposal: Sparkles,
  assistant_event_draft: Sparkles,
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
    <li className="flex items-center gap-3 py-2.5">
      <span
        aria-hidden="true"
        className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-info-bg text-primary"
      >
        <Icon className="size-[18px]" strokeWidth={2} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-semibold leading-5 text-navy-950">
          {href ? (
            <Link to={href} className="hover:text-primary hover:underline">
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
        className="shrink-0 text-[11.5px] leading-4 text-text-secondary tabular-nums"
      >
        {formatActivityTime(item.createdAt, timeZone)}
      </time>
    </li>
  );
}
