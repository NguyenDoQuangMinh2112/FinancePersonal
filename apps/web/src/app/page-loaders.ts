import type { ComponentType } from 'react';
import { preloadPageLoader, type PageLoader } from './lazy-page';

/**
 * Single map of route chunk loaders. Keeping each loader as a stable function
 * reference lets the test setup pre-register modules for the same keys and
 * lets prefetch + render share one single-flight request.
 */
export const pageLoaders = {
  login: (): Promise<{ default: ComponentType }> =>
    import('@/features/auth/LoginPage').then((module) => ({ default: module.LoginPage })),
  register: (): Promise<{ default: ComponentType }> =>
    import('@/features/auth/RegisterPage').then((module) => ({ default: module.RegisterPage })),
  onboarding: (): Promise<{ default: ComponentType }> =>
    import('@/features/auth/OnboardingPage').then((module) => ({
      default: module.OnboardingPage,
    })),
  dashboard: (): Promise<{ default: ComponentType }> =>
    import('@/features/dashboard/DashboardPage').then((module) => ({
      default: module.DashboardPage,
    })),
  assistant: (): Promise<{ default: ComponentType }> =>
    import('@/features/assistant/AssistantPage').then((module) => ({
      default: module.AssistantPage,
    })),
  budgets: (): Promise<{ default: ComponentType }> =>
    import('@/features/budget/BudgetPage').then((module) => ({ default: module.BudgetPage })),
  goals: (): Promise<{ default: ComponentType }> =>
    import('@/features/goals/GoalsPage').then((module) => ({ default: module.GoalsPage })),
  savings: (): Promise<{ default: ComponentType }> =>
    import('@/features/goals/SavingsPage').then((module) => ({ default: module.SavingsPage })),
  savingsDetail: (): Promise<{ default: ComponentType }> =>
    import('@/features/goals/SavingsDetailPage').then((module) => ({
      default: module.SavingsDetailPage,
    })),
  calendar: (): Promise<{ default: ComponentType }> =>
    import('@/features/calendar/CalendarPage').then((module) => ({
      default: module.CalendarPage,
    })),
  eventDetail: (): Promise<{ default: ComponentType }> =>
    import('@/features/calendar/EventDetailPage').then((module) => ({
      default: module.EventDetailPage,
    })),
  shopping: (): Promise<{ default: ComponentType }> =>
    import('@/features/shopping/ShoppingPage').then((module) => ({
      default: module.ShoppingPage,
    })),
  settings: (): Promise<{ default: ComponentType }> =>
    import('@/features/auth/SettingsPage').then((module) => ({ default: module.SettingsPage })),
  transactions: (): Promise<{ default: ComponentType }> =>
    import('@/features/transactions/TransactionsPage').then((module) => ({
      default: module.TransactionsPage,
    })),
  transactionDetail: (): Promise<{ default: ComponentType }> =>
    import('@/features/transactions/TransactionDetailPage').then((module) => ({
      default: module.TransactionDetailPage,
    })),
  accounts: (): Promise<{ default: ComponentType }> =>
    import('@/features/accounts/AccountsPage').then((module) => ({
      default: module.AccountsPage,
    })),
  accountDetail: (): Promise<{ default: ComponentType }> =>
    import('@/features/accounts/AccountDetailPage').then((module) => ({
      default: module.AccountDetailPage,
    })),
  reports: (): Promise<{ default: ComponentType }> =>
    import('@/features/reports/ReportsPage').then((module) => ({
      default: module.ReportsPage,
    })),
  financial: (): Promise<{ default: ComponentType }> =>
    import('@/features/financial/FinancialPage').then((module) => ({
      default: module.FinancialPage,
    })),
  forecast: (): Promise<{ default: ComponentType }> =>
    import('@/features/forecast/ForecastPage').then((module) => ({
      default: module.ForecastPage,
    })),
  activity: (): Promise<{ default: ComponentType }> =>
    import('@/features/activity/ActivityPage').then((module) => ({
      default: module.ActivityPage,
    })),
  emailDigestUnsubscribe: (): Promise<{ default: ComponentType }> =>
    import('@/features/notifications/EmailDigestUnsubscribePage').then((module) => ({
      default: module.EmailDigestUnsubscribePage,
    })),
} satisfies Record<string, PageLoader>;

const ROUTE_LOADERS: ReadonlyArray<{ pattern: RegExp; loader: PageLoader }> = [
  { pattern: /^\/$/, loader: pageLoaders.dashboard },
  { pattern: /^\/login$/, loader: pageLoaders.login },
  { pattern: /^\/register$/, loader: pageLoaders.register },
  { pattern: /^\/onboarding$/, loader: pageLoaders.onboarding },
  { pattern: /^\/dashboard$/, loader: pageLoaders.dashboard },
  { pattern: /^\/assistant$/, loader: pageLoaders.assistant },
  { pattern: /^\/budgets$/, loader: pageLoaders.budgets },
  { pattern: /^\/goals$/, loader: pageLoaders.goals },
  { pattern: /^\/savings\/[^/]+$/, loader: pageLoaders.savingsDetail },
  { pattern: /^\/savings$/, loader: pageLoaders.savings },
  { pattern: /^\/calendar$/, loader: pageLoaders.calendar },
  { pattern: /^\/events\/[^/]+$/, loader: pageLoaders.eventDetail },
  { pattern: /^\/shopping$/, loader: pageLoaders.shopping },
  { pattern: /^\/settings$/, loader: pageLoaders.settings },
  { pattern: /^\/transactions\/[^/]+$/, loader: pageLoaders.transactionDetail },
  { pattern: /^\/transactions$/, loader: pageLoaders.transactions },
  { pattern: /^\/accounts\/[^/]+$/, loader: pageLoaders.accountDetail },
  { pattern: /^\/accounts$/, loader: pageLoaders.accounts },
  { pattern: /^\/reports$/, loader: pageLoaders.reports },
  { pattern: /^\/financial$/, loader: pageLoaders.financial },
  { pattern: /^\/forecast$/, loader: pageLoaders.forecast },
  { pattern: /^\/activity$/, loader: pageLoaders.activity },
];

/** Resolve a router pathname (with optional query/hash/trailing slash) to its chunk loader. */
export function resolveRouteLoader(path: string): PageLoader | null {
  const pathname = path.split(/[?#]/, 1)[0] ?? path;
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return ROUTE_LOADERS.find((entry) => entry.pattern.test(normalized))?.loader ?? null;
}

/**
 * Warm the chunk for a route. Unmatched paths resolve quietly; failed requests
 * are swallowed because a background prefetch must never break navigation.
 */
export function prefetchRoute(path: string): Promise<void> {
  const loader = resolveRouteLoader(path);
  if (!loader) return Promise.resolve();
  return preloadPageLoader(loader);
}
