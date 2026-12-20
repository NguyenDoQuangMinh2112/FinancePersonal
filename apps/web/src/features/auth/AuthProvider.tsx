import { useCallback, useMemo, useState, type ReactNode } from 'react';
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
 * Client-side session for the preview. Persists the demo user in localStorage
 * so a refresh keeps the Dashboard reachable; Increment 1 swaps the adapter
 * for cookie-based refresh-token sessions.
 */
export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<AuthUser | null>(() => readStoredSession());

  const persist = useCallback((nextUser: AuthUser) => {
    writeStoredSession(nextUser);
    setUser(nextUser);
  }, []);

  const login = useCallback(
    async (input: LoginInput) => {
      const nextUser = await demoLogin(input);
      if (input.remember === false) {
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
      const nextUser = await demoRegister(input);
      persist(nextUser);
      return nextUser;
    },
    [persist],
  );

  const logout = useCallback(() => {
    writeStoredSession(null);
    setUser(null);
  }, []);

  const completeOnboarding = useCallback(
    async (input: CompleteOnboardingInput) => {
      if (!user) throw new AuthError('UNKNOWN');
      const nextUser = await demoCompleteOnboarding(user, input);
      persist(nextUser);
      return nextUser;
    },
    [persist, user],
  );

  const updateProfile = useCallback(
    async (input: ProfileUpdateInput) => {
      if (!user) throw new AuthError('UNKNOWN');
      const nextUser = await demoUpdateProfile(user, input);
      persist(nextUser);
      return nextUser;
    },
    [persist, user],
  );

  const changePassword = useCallback(async (input: ChangePasswordInput) => {
    await demoChangePassword(input);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      login,
      register,
      logout,
      completeOnboarding,
      updateProfile,
      changePassword,
    }),
    [user, login, register, logout, completeOnboarding, updateProfile, changePassword],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
