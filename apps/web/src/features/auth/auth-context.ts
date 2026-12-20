import { createContext, useContext } from 'react';
import type {
  AuthUser,
  ChangePasswordInput,
  CompleteOnboardingInput,
  LoginInput,
  ProfileUpdateInput,
  RegisterInput,
} from './types';

export interface AuthContextValue {
  user: AuthUser | null;
  login: (input: LoginInput) => Promise<AuthUser>;
  register: (input: RegisterInput) => Promise<AuthUser>;
  logout: () => void;
  completeOnboarding: (input: CompleteOnboardingInput) => Promise<AuthUser>;
  updateProfile: (input: ProfileUpdateInput) => Promise<AuthUser>;
  changePassword: (input: ChangePasswordInput) => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  return context;
}
