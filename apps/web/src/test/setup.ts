import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';
import { preloadPage } from '@/app/lazy-page';
import { pageLoaders } from '@/app/page-loaders';
import { AssistantPage } from '@/features/assistant/AssistantPage';
import { LoginPage } from '@/features/auth/LoginPage';
import { OnboardingPage } from '@/features/auth/OnboardingPage';
import { RegisterPage } from '@/features/auth/RegisterPage';
import { SettingsPage } from '@/features/auth/SettingsPage';
import { BudgetPage } from '@/features/budget/BudgetPage';
import { CalendarPage } from '@/features/calendar/CalendarPage';
import { EventDetailPage } from '@/features/calendar/EventDetailPage';
import { EventFormDialog } from '@/features/calendar/components/EventFormDialog';
import { eventFormDialogLoader } from '@/features/calendar/components/EventFormDialog.lazy';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { financeChartLoader } from '@/features/dashboard/components/finance-chart-loader';
import { FinanceChartView } from '@/features/dashboard/components/FinanceChartView';
import { GoalsPage } from '@/features/goals/GoalsPage';
import { SavingsDetailPage } from '@/features/goals/SavingsDetailPage';
import { SavingsPage } from '@/features/goals/SavingsPage';
import { ShoppingPage } from '@/features/shopping/ShoppingPage';
import { ItemFormDialog } from '@/features/shopping/components/ItemFormDialog';
import { itemFormDialogLoader } from '@/features/shopping/components/ItemFormDialog.lazy';
import { MarkPurchasedDialog } from '@/features/shopping/components/MarkPurchasedDialog';
import { markPurchasedDialogLoader } from '@/features/shopping/components/MarkPurchasedDialog.lazy';
import { MiloChatWorkspace } from '@/features/milo-chat/MiloChatWorkspace';
import { miloChatWorkspaceLoader } from '@/features/milo-chat/MiloChatWorkspace.lazy';
import { registerLazyComponent } from '@/lib/lazy-component';
import { AccountDetailPage } from '@/features/accounts/AccountDetailPage';
import { AccountsPage } from '@/features/accounts/AccountsPage';
import { TransactionDetailPage } from '@/features/transactions/TransactionDetailPage';
import { TransactionsPage } from '@/features/transactions/TransactionsPage';
import { ReportsPage } from '@/features/reports/ReportsPage';
import { FinancialPage } from '@/features/financial/FinancialPage';
import { ForecastPage } from '@/features/forecast/ForecastPage';
import { ActivityPage } from '@/features/activity/ActivityPage';
import { EmailDigestUnsubscribePage } from '@/features/notifications/EmailDigestUnsubscribePage';

// A full parallel run can take longer than the default 1s for lazy pages and queries to settle.
configure({ asyncUtilTimeout: 5000 });

// Existing page tests assert synchronously right after render; pre-registering
// the route modules keeps those assertions stable while the app itself still
// lazy-loads every page chunk in production.
preloadPage(pageLoaders.login, LoginPage);
preloadPage(pageLoaders.register, RegisterPage);
preloadPage(pageLoaders.onboarding, OnboardingPage);
preloadPage(pageLoaders.dashboard, DashboardPage);
preloadPage(pageLoaders.assistant, AssistantPage);
preloadPage(pageLoaders.budgets, BudgetPage);
preloadPage(pageLoaders.goals, GoalsPage);
preloadPage(pageLoaders.savings, SavingsPage);
preloadPage(pageLoaders.savingsDetail, SavingsDetailPage);
preloadPage(pageLoaders.calendar, CalendarPage);
preloadPage(pageLoaders.eventDetail, EventDetailPage);
preloadPage(pageLoaders.shopping, ShoppingPage);
preloadPage(pageLoaders.settings, SettingsPage);
preloadPage(pageLoaders.transactions, TransactionsPage);
preloadPage(pageLoaders.transactionDetail, TransactionDetailPage);
preloadPage(pageLoaders.accounts, AccountsPage);
preloadPage(pageLoaders.accountDetail, AccountDetailPage);
preloadPage(pageLoaders.reports, ReportsPage);
preloadPage(pageLoaders.financial, FinancialPage);
preloadPage(pageLoaders.forecast, ForecastPage);
preloadPage(pageLoaders.activity, ActivityPage);
preloadPage(pageLoaders.emailDigestUnsubscribe, EmailDigestUnsubscribePage);

// Component-level code splits (chart, assistant workspace, dialogs) are also
// registered so tests can query them synchronously after the initial render.
registerLazyComponent(financeChartLoader, FinanceChartView);
registerLazyComponent(miloChatWorkspaceLoader, MiloChatWorkspace);
registerLazyComponent(eventFormDialogLoader, EventFormDialog);
registerLazyComponent(itemFormDialogLoader, ItemFormDialog);
registerLazyComponent(markPurchasedDialogLoader, MarkPurchasedDialog);

afterEach(() => {
  cleanup();
});
