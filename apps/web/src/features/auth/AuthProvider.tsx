import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { onAuthFailure } from '@/lib/api-client';
import { applyAppearance } from '@/lib/appearance';
import { USE_PREVIEW_STORES } from '@/lib/runtime-mode';
import {
  apiChangePassword,
  apiCompleteOnboarding,
  apiLogin,
  apiLogout,
  apiLogoutAll,
  apiRegister,
  apiRestoreSession,
  apiUpdateProfile,
} from './api-auth';
import { AuthContext, type AuthContextValue } from './auth-context';
import {
  demoChangePassword,
  demoCompleteOnboarding,
  demoLogin,
  demoRegister,
  demoUpdateProfile,
  readStoredSession,
  writeStoredSession,
} from './demo-auth';
import { AuthError } from './errors';
import type {
  AuthUser,
  ChangePasswordInput,
  CompleteOnboardingInput,
  LoginInput,
  ProfileUpdateInput,
  RegisterInput,
} from './types';

interface AuthProviderProps {
  children: ReactNode;
}

/**
 * Unit tests render feature pages against the deterministic demo adapter
 * (localStorage session), while the real app uses the NestJS API: access token
 * in memory, HttpOnly refresh cookie, `/auth/refresh` + `/auth/me` on boot.
 */
const USE_DEMO_ADAPTER = USE_PREVIEW_STORES;

/** A session starts with the look saved to that account, whoever used this browser before. */
function applyAccountAppearance(user: AuthUser | null) {
  if (user?.appearance) applyAppearance(user.appearance);
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<AuthUser | null>(() =>
    USE_DEMO_ADAPTER ? readStoredSession() : null,
  );
  const [initializing, setInitializing] = useState(!USE_DEMO_ADAPTER);
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;
  const cachedUserId = useRef(userId);

  useEffect(() => {
    // Most query keys are not user-scoped: drop the cache once its owner is gone
    // (logout, expiry, account switch) so the next account in this tab never sees it.
    if (cachedUserId.current !== null && cachedUserId.current !== userId) queryClient.clear();
    cachedUserId.current = userId;
  }, [queryClient, userId]);

  useEffect(() => {
    if (USE_DEMO_ADAPTER) return;
    let cancelled = false;
    const unsubscribe = onAuthFailure(() => {
      setUser(null);
    });

    void apiRestoreSession()
      .then((restored) => {
        if (cancelled) return;
        applyAccountAppearance(restored);
        setUser(restored);
        setInitializing(false);
      })
      .catch(() => {
        if (cancelled) return;
        setUser(null);
        setInitializing(false);
      });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const persist = useCallback((nextUser: AuthUser) => {
    if (USE_DEMO_ADAPTER) writeStoredSession(nextUser);
    setUser(nextUser);
  }, []);

  const login = useCallback(
    async (input: LoginInput) => {
      const nextUser = USE_DEMO_ADAPTER ? await demoLogin(input) : await apiLogin(input);
      applyAccountAppearance(nextUser);
      if (USE_DEMO_ADAPTER && input.remember === false) {
        // Unchecked “Ghi nhớ đăng nhập”: keep the in-memory session only.
        writeStoredSession(null);
        setUser(nextUser);
      } else {
        persist(nextUser);
      }
      return nextUser;
    },
    [persist],
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      const nextUser = USE_DEMO_ADAPTER ? await demoRegister(input) : await apiRegister(input);
      applyAccountAppearance(nextUser);
      persist(nextUser);
      return nextUser;
    },
    [persist],
  );

  const logout = useCallback(() => {
    if (USE_DEMO_ADAPTER) writeStoredSession(null);
    else void apiLogout();
    setUser(null);
  }, []);

  const logoutAll = useCallback(() => {
    if (USE_DEMO_ADAPTER) writeStoredSession(null);
    else void apiLogoutAll();
    setUser(null);
  }, []);

  const completeOnboarding = useCallback(
    async (input: CompleteOnboardingInput) => {
      if (!user) throw new AuthError('UNKNOWN');
      const nextUser = USE_DEMO_ADAPTER
        ? await demoCompleteOnboarding(user, input)
        : await apiCompleteOnboarding(user, input);
      persist(nextUser);
      return nextUser;
    },
    [persist, user],
  );

  const updateProfile = useCallback(
    async (input: ProfileUpdateInput) => {
      if (!user) throw new AuthError('UNKNOWN');
      const nextUser = USE_DEMO_ADAPTER
        ? await demoUpdateProfile(user, input)
        : await apiUpdateProfile(user, input);
      if (USE_DEMO_ADAPTER) writeStoredSession(nextUser);
      // Appearance saves run in the background: one that lands after sign-out must not sign back in.
      setUser((current) => (current?.id === nextUser.id ? nextUser : current));
      return nextUser;
    },
    [user],
  );

  const changePassword = useCallback(async (input: ChangePasswordInput) => {
    if (USE_DEMO_ADAPTER) await demoChangePassword(input);
    else await apiChangePassword(input);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      initializing,
      login,
      register,
      logout,
      logoutAll,
      completeOnboarding,
      updateProfile,
      changePassword,
    }),
    [
      user,
      initializing,
      login,
      register,
      logout,
      logoutAll,
      completeOnboarding,
      updateProfile,
      changePassword,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
