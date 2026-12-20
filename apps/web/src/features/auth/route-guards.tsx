import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useAuth } from './auth-context';
import { resolveReturnTo } from './return-to';

/** Gate for authenticated screens; unauthenticated visitors go to /login with returnTo. */
export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const location = useLocation();

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <>{children}</>;
}

/** Authenticated screens for onboarded users; new accounts finish onboarding first. */
export function OnboardedRoute({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const location = useLocation();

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
  const { user } = useAuth();
  const location = useLocation();

  if (user) {
    return (
      <Navigate to={user.onboarded ? resolveReturnTo(location.state) : '/onboarding'} replace />
    );
  }

  return <>{children}</>;
}
