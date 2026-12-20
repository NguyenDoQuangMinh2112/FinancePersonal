import { lazyPage } from './lazy-page';
import { pageLoaders } from './page-loaders';

export const LoginPage = lazyPage(pageLoaders.login);
export const RegisterPage = lazyPage(pageLoaders.register);
export const OnboardingPage = lazyPage(pageLoaders.onboarding);
export const DashboardPage = lazyPage(pageLoaders.dashboard);
export const AssistantPage = lazyPage(pageLoaders.assistant);
export const BudgetPage = lazyPage(pageLoaders.budgets);
export const GoalsPage = lazyPage(pageLoaders.goals);
export const SavingsPage = lazyPage(pageLoaders.savings);
export const SavingsDetailPage = lazyPage(pageLoaders.savingsDetail);
export const CalendarPage = lazyPage(pageLoaders.calendar);
export const EventDetailPage = lazyPage(pageLoaders.eventDetail);
export const ShoppingPage = lazyPage(pageLoaders.shopping);
export const SettingsPage = lazyPage(pageLoaders.settings);
