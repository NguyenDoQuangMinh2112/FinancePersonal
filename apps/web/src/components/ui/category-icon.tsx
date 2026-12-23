import type { LucideIcon } from 'lucide-react';
import {
  Briefcase,
  Bus,
  CircleDot,
  CirclePlus,
  Clapperboard,
  Ellipsis,
  Gift,
  HeartPulse,
  Laptop,
  Plane,
  Plug,
  ShoppingBag,
  User,
  Users,
  Utensils,
} from 'lucide-react';

import { cn } from '@/lib/utils';

// Default categories (DEFAULT_CATEGORY_SEEDS in @finmate/contracts) store Lucide icon names.
const SEEDED_ICONS: Record<string, LucideIcon> = {
  briefcase: Briefcase,
  bus: Bus,
  clapperboard: Clapperboard,
  gift: Gift,
  'heart-pulse': HeartPulse,
  laptop: Laptop,
  'more-horizontal': Ellipsis,
  plane: Plane,
  plug: Plug,
  'plus-circle': CirclePlus,
  'shopping-bag': ShoppingBag,
  user: User,
  users: Users,
  utensils: Utensils,
};

const ICON_NAME = /^[a-z0-9-]+$/i;

/**
 * Renders a category's `icon`: a Lucide name (default categories) as that icon, anything else the
 * user typed (an emoji) as text. Decorative: the category name is always shown next to it.
 * shortcut: only the seeded Lucide names are mapped, other names fall back to circle-dot; add an
 * icon picker if users need more icons.
 */
export function CategoryIcon({
  icon,
  className,
}: {
  icon: string | null | undefined;
  className?: string;
}) {
  // hasOwn: a name like "constructor" must not pick up Object.prototype members.
  const Icon = icon && Object.hasOwn(SEEDED_ICONS, icon) ? SEEDED_ICONS[icon] : undefined;
  if (Icon) {
    return <Icon aria-hidden="true" className={cn('size-4', className)} />;
  }
  if (icon && !ICON_NAME.test(icon)) {
    return <span aria-hidden="true">{icon}</span>;
  }
  return <CircleDot aria-hidden="true" className={cn('size-4', className)} />;
}
