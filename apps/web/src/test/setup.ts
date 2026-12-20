import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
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
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { GoalsPage } from '@/features/goals/GoalsPage';
import { SavingsDetailPage } from '@/features/goals/SavingsDetailPage';
import { SavingsPage } from '@/features/goals/SavingsPage';
import { ShoppingPage } from '@/features/shopping/ShoppingPage';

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

afterEach(() => {
  cleanup();
});
