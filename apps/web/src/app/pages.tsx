import {
  AssistantPageSkeleton,
  AuthPageSkeleton,
  CalendarPageSkeleton,
  DashboardPageSkeleton,
  EventDetailSkeleton,
  ListPageSkeleton,
  ShoppingPageSkeleton,
} from '@/components/layout/PageSkeleton';
import { lazyPage } from './lazy-page';
import { pageLoaders } from './page-loaders';

export const LoginPage = lazyPage(pageLoaders.login, { fallback: <AuthPageSkeleton /> });
export const RegisterPage = lazyPage(pageLoaders.register, { fallback: <AuthPageSkeleton /> });
export const EmailDigestUnsubscribePage = lazyPage(pageLoaders.emailDigestUnsubscribe, {
  fallback: <AuthPageSkeleton />,
});
export const OnboardingPage = lazyPage(pageLoaders.onboarding, { fallback: <AuthPageSkeleton /> });
export const DashboardPage = lazyPage(pageLoaders.dashboard, {
  fallback: <DashboardPageSkeleton />,
});
export const AssistantPage = lazyPage(pageLoaders.assistant, {
  fallback: <AssistantPageSkeleton />,
});
export const BudgetPage = lazyPage(pageLoaders.budgets, { fallback: <ListPageSkeleton /> });
export const GoalsPage = lazyPage(pageLoaders.goals, { fallback: <ListPageSkeleton /> });
export const SavingsPage = lazyPage(pageLoaders.savings, { fallback: <ListPageSkeleton /> });
export const SavingsDetailPage = lazyPage(pageLoaders.savingsDetail, {
  fallback: <ListPageSkeleton />,
});
export const CalendarPage = lazyPage(pageLoaders.calendar, {
  fallback: <CalendarPageSkeleton />,
});
export const EventDetailPage = lazyPage(pageLoaders.eventDetail, {
  fallback: <EventDetailSkeleton />,
});
export const ShoppingPage = lazyPage(pageLoaders.shopping, {
  fallback: <ShoppingPageSkeleton />,
});
export const SettingsPage = lazyPage(pageLoaders.settings, { fallback: <ListPageSkeleton /> });
export const TransactionsPage = lazyPage(pageLoaders.transactions, {
  fallback: <ListPageSkeleton />,
});
export const TransactionDetailPage = lazyPage(pageLoaders.transactionDetail, {
  fallback: <ListPageSkeleton />,
});
export const AccountsPage = lazyPage(pageLoaders.accounts, { fallback: <ListPageSkeleton /> });
export const AccountDetailPage = lazyPage(pageLoaders.accountDetail, {
  fallback: <ListPageSkeleton />,
});
export const ReportsPage = lazyPage(pageLoaders.reports, { fallback: <ListPageSkeleton /> });
export const FinancialPage = lazyPage(pageLoaders.financial, { fallback: <ListPageSkeleton /> });
export const ForecastPage = lazyPage(pageLoaders.forecast, { fallback: <ListPageSkeleton /> });
export const ActivityPage = lazyPage(pageLoaders.activity, { fallback: <ListPageSkeleton /> });
