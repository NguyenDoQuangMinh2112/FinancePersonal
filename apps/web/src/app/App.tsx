import { useEffect, useRef, useState } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { useAuth } from '@/features/auth/auth-context';
import { OnboardedRoute, ProtectedRoute, PublicOnlyRoute } from '@/features/auth/route-guards';
import {
  AccountDetailPage,
  AccountsPage,
  ActivityPage,
  AssistantPage,
  BudgetPage,
  CalendarPage,
  DashboardPage,
  EmailDigestUnsubscribePage,
  EventDetailPage,
  FinancialPage,
  ForecastPage,
  GoalsPage,
  LoginPage,
  OnboardingPage,
  RegisterPage,
  ReportsPage,
  SavingsDetailPage,
  SavingsPage,
  SettingsPage,
  ShoppingPage,
  TransactionDetailPage,
  TransactionsPage,
} from './pages';
import { createQueryClient } from '@/lib/query-client';
import { prefetchRoute } from './page-loaders';

type IdleWindow = Window & {
  requestIdleCallback?: (callback: () => void, options?: { timeout?: number }) => number;
  cancelIdleCallback?: (handle: number) => void;
};

type NetworkInformationLike = {
  saveData?: boolean;
  effectiveType?: string;
};

const IDLE_PREFETCH_ROUTES = [
  '/transactions',
  '/calendar',
  '/shopping',
  '/assistant',
  '/goals',
] as const;

/**
 * Route-level experience helpers: reset scroll on pathname changes and warm
 * the most likely next authenticated route chunks once the browser is idle.
 * Prefetch skips tests, Save-Data and slow 2G connections.
 */
function useRouteExperience() {
  const location = useLocation();
  const { user } = useAuth();
  const previousPathRef = useRef(location.pathname);

  useEffect(() => {
    if (previousPathRef.current === location.pathname) return;
    previousPathRef.current = location.pathname;
    if (import.meta.env.MODE === 'test') return;
    window.scrollTo(0, 0);
  }, [location.pathname]);

  useEffect(() => {
    if (import.meta.env.MODE === 'test' || !user?.onboarded) return;
    if (typeof window === 'undefined') return;
    const connection = (navigator as Navigator & { connection?: NetworkInformationLike })
      .connection;
    if (connection?.saveData) return;
    if (connection?.effectiveType && /(^|-)2g$/.test(connection.effectiveType)) return;

    const idleWindow = window as IdleWindow;
    let cancelled = false;
    const run = () => {
      if (cancelled) return;
      for (const route of IDLE_PREFETCH_ROUTES) {
        void prefetchRoute(route);
      }
    };

    let idleId: number | undefined;
    let timeoutId: number | undefined;
    if (idleWindow.requestIdleCallback) {
      idleId = idleWindow.requestIdleCallback(run, { timeout: 2500 });
    } else {
      timeoutId = window.setTimeout(run, 1200);
    }

    return () => {
      cancelled = true;
      if (idleId !== undefined) idleWindow.cancelIdleCallback?.(idleId);
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    };
  }, [user?.onboarded]);
}

/**
 * `/settings/notifications` (notification links, Zalo link redirect URI) →
 * the Settings “Thông báo” tab, keeping any query such as Zalo's `code`/`state`.
 */
function NotificationSettingsRedirect() {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  params.set('tab', 'notifications');
  return <Navigate to={`/settings?${params.toString()}`} replace />;
}

function AppRoutes() {
  useRouteExperience();
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <LoginPage />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/register"
        element={
          <PublicOnlyRoute>
            <RegisterPage />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/onboarding"
        element={
          <ProtectedRoute>
            <OnboardingPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard"
        element={
          <OnboardedRoute>
            <DashboardPage />
          </OnboardedRoute>
        }
      />
      <Route
        path="/assistant"
        element={
          <OnboardedRoute>
            <AssistantPage />
          </OnboardedRoute>
        }
      />
      <Route
        path="/transactions"
        element={
          <OnboardedRoute>
            <TransactionsPage />
          </OnboardedRoute>
        }
      />
      <Route
        path="/transactions/:id"
        element={
          <OnboardedRoute>
            <TransactionDetailPage />
          </OnboardedRoute>
        }
      />
      <Route
        path="/accounts"
        element={
          <OnboardedRoute>
            <AccountsPage />
          </OnboardedRoute>
        }
      />
      <Route
        path="/accounts/:id"
        element={
          <OnboardedRoute>
            <AccountDetailPage />
          </OnboardedRoute>
        }
      />
      <Route
        path="/reports"
        element={
          <OnboardedRoute>
            <ReportsPage />
          </OnboardedRoute>
        }
      />
      <Route
        path="/financial"
        element={
          <OnboardedRoute>
            <FinancialPage />
          </OnboardedRoute>
        }
      />
      <Route
        path="/forecast"
        element={
          <OnboardedRoute>
            <ForecastPage />
          </OnboardedRoute>
        }
      />
      <Route
        path="/activity"
        element={
          <OnboardedRoute>
            <ActivityPage />
          </OnboardedRoute>
        }
      />
      <Route
        path="/budgets"
        element={
          <OnboardedRoute>
            <BudgetPage />
          </OnboardedRoute>
        }
      />
      <Route
        path="/goals"
        element={
          <OnboardedRoute>
            <GoalsPage />
          </OnboardedRoute>
        }
      />
      <Route
        path="/savings"
        element={
          <OnboardedRoute>
            <SavingsPage />
          </OnboardedRoute>
        }
      />
      <Route
        path="/savings/:id"
        element={
          <OnboardedRoute>
            <SavingsDetailPage />
          </OnboardedRoute>
        }
      />
      <Route
        path="/calendar"
        element={
          <OnboardedRoute>
            <CalendarPage />
          </OnboardedRoute>
        }
      />
      <Route
        path="/events/:id"
        element={
          <OnboardedRoute>
            <EventDetailPage />
          </OnboardedRoute>
        }
      />
      <Route
        path="/shopping"
        element={
          <OnboardedRoute>
            <ShoppingPage />
          </OnboardedRoute>
        }
      />
      <Route
        path="/settings"
        element={
          <OnboardedRoute>
            <SettingsPage />
          </OnboardedRoute>
        }
      />
      <Route path="/settings/notifications" element={<NotificationSettingsRedirect />} />
      {/* Public on purpose (link from the digest email): no guard, works signed in or out. */}
      <Route path="/email-digest/unsubscribe" element={<EmailDigestUnsubscribePage />} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

/**
 * App routes. Auth and onboarding screens sit in front of the Dashboard
 * preview; protected screens redirect to `/login` with a `returnTo` target.
 * Every page is lazy-loaded with a route-specific skeleton fallback, an error
 * retry boundary and intent/idle prefetching.
 */
export function App() {
  const [queryClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </QueryClientProvider>
  );
}
