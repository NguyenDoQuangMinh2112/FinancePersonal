import type { ActivityItemDto } from '@finmate/contracts';

/**
 * View-model types for the Dashboard preview (D16 reference).
 *
 * Demo amounts are VND integers used only for display formatting; when the
 * dashboard is wired to the API (Increments 6–12) money arrives as canonical
 * 2-decimal strings and is parsed with integer-safe helpers.
 */

export type KpiTone = 'income' | 'expense' | 'savings' | 'budget';

export interface DashboardKpis {
  /** `deltaPct` is omitted when no previous-month comparison is available. */
  income: { amount: number; deltaPct?: number };
  expense: { amount: number; deltaPct?: number };
  savings: { amount: number; deltaPct?: number };
  /** `null` when the user has no budget for the month. */
  budget: { remaining: number; usedPct: number } | null;
}

export interface MonthlyFinancePoint {
  /** Calendar month in YYYY-MM form. */
  month: string;
  /** Short axis label, e.g. "T1". */
  label: string;
  income: number;
  expense: number;
  savings: number;
}

export type EventTone = 'pink' | 'blue' | 'purple' | 'green';
export type EventIcon = 'heart' | 'plane' | 'gift' | 'tree';

export interface UpcomingEventItem {
  id: string;
  title: string;
  dateLabel: string;
  daysUntil: number;
  icon: EventIcon;
  tone: EventTone;
}

export interface AnnualGoalSummary {
  year: number;
  saved: number;
  target: number;
  progressPct: number;
  monthsLeft: number;
  averageMonthly: number;
  statusTitle: string;
  statusNote: string;
}

export type CategoryColorKey = 'food' | 'fun' | 'shopping' | 'transport' | 'other';

export interface CategorySpend {
  id: string;
  label: string;
  amount: number;
  sharePct: number;
  color: CategoryColorKey;
}

export interface CategoryBreakdown {
  total: number;
  periodLabel: string;
  items: CategorySpend[];
}

export type ShoppingStatus = 'waiting' | 'planned' | 'notStarted';
export type ShoppingIcon = 'phone' | 'washer' | 'gift';

export interface ShoppingPlanItem {
  id: string;
  name: string;
  price: number;
  plannedMonth: string;
  status: ShoppingStatus;
  icon: ShoppingIcon;
}

export interface SpendingAlert {
  title: string;
  body: string;
  /** In-app route for "Xem chi tiết" (budget, goal, event, shopping or account). */
  linkPath: string;
}

export interface DemoNotification {
  id: string;
  title: string;
  body: string;
  timeLabel: string;
  tone: 'warning' | 'info' | 'success';
  /** In-app route the bell opens on click. */
  linkPath?: string;
}

export interface DashboardData {
  profile: { displayName: string };
  asOfDate: string;
  kpis: DashboardKpis;
  financeYear: { year: number; months: MonthlyFinancePoint[]; highlightMonth: string };
  upcomingEvents: UpcomingEventItem[];
  annualGoal: AnnualGoalSummary;
  categories: CategoryBreakdown;
  shoppingPlan: ShoppingPlanItem[];
  alert: SpendingAlert | null;
  notifications: DemoNotification[];
  /** Newest first; the card shows at most `RECENT_ACTIVITY_LIMIT` rows. */
  recentActivity: ActivityItemDto[];
}
