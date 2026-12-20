import { Navigate, Route, Routes } from 'react-router';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { OnboardedRoute, ProtectedRoute, PublicOnlyRoute } from '@/features/auth/route-guards';
import {
  AssistantPage,
  BudgetPage,
  CalendarPage,
  DashboardPage,
  EventDetailPage,
  GoalsPage,
  LoginPage,
  OnboardingPage,
  RegisterPage,
  SavingsDetailPage,
  SavingsPage,
  SettingsPage,
  ShoppingPage,
} from './pages';

/**
 * App routes. Auth and onboarding screens sit in front of the Dashboard
 * preview; protected screens redirect to `/login` with a `returnTo` target.
 * Every page component is lazy-loaded with the shared `PageSkeleton` fallback.
 */
export function App() {
  return (
    <AuthProvider>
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
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </AuthProvider>
  );
}
