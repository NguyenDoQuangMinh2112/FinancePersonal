import { toLocalDateKey } from '@/features/budget/daily-budget';
import { USE_PREVIEW_STORES } from '@/lib/runtime-mode';
import { dashboardDemoData } from './demo-data';
import type { DemoNotification } from './types';

/**
 * Header/hero data shared by every page. Only unit tests get the fixed demo
 * values; the real app shows today's date, no notifications and no placeholder name.
 */
export const shellData: {
  readonly fallbackName: string;
  readonly asOfDate: string;
  readonly notifications: DemoNotification[];
} = {
  fallbackName: USE_PREVIEW_STORES ? dashboardDemoData.profile.displayName : '',
  get asOfDate() {
    return USE_PREVIEW_STORES ? dashboardDemoData.asOfDate : toLocalDateKey();
  },
  notifications: USE_PREVIEW_STORES ? dashboardDemoData.notifications : [],
};
