import { tr } from '@/lib/i18n';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { MiloLoader } from '@/components/milo/MiloLoader';
import { useAuth } from './auth-context';
import { resolveReturnTo } from './return-to';

/** Shown while the API session bootstrap (`/auth/refresh` + `/auth/me`) runs. */
function SessionLoadingScreen() {
  return (
    <div
      aria-live="polite"
      aria-busy="true"
      className="app-canvas flex min-h-screen items-center justify-center"
    >
      <MiloLoader variant="page" message={tr('Đang tải FinMate…')} />
    </div>
  );
}

/** Gate for authenticated screens; unauthenticated visitors go to /login with returnTo. */
export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, initializing } = useAuth();
  const location = useLocation();

  if (initializing) {
    return <SessionLoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <>{children}</>;
}

/** Authenticated screens for onboarded users; new accounts finish onboarding first. */
export function OnboardedRoute({ children }: { children: ReactNode }) {
  const { user, initializing } = useAuth();
  const location = useLocation();

  if (initializing) {
    return <SessionLoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (!user.onboarded) {
    return <Navigate to="/onboarding" replace />;
  }

  return <>{children}</>;
}

/** Keeps signed-in users away from /login and /register. */
export function PublicOnlyRoute({ children }: { children: ReactNode }) {
  const { user, initializing } = useAuth();
  const location = useLocation();

  if (initializing) {
    return <SessionLoadingScreen />;
  }

  if (user) {
    return (
      <Navigate to={user.onboarded ? resolveReturnTo(location.state) : '/onboarding'} replace />
    );
  }

  return <>{children}</>;
}
