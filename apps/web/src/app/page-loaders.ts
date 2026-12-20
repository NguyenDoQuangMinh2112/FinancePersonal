import type { ComponentType } from 'react';
import type { PageLoader } from './lazy-page';

/**
 * Single map of route chunk loaders. Keeping each loader as a stable function
 * reference lets the test setup pre-register modules for the same keys.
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
} satisfies Record<string, PageLoader>;
