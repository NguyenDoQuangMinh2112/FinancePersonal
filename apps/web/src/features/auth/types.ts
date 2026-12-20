/** Authenticated user as returned by auth endpoints (no roles or groups). */
export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  timezone: string;
  locale: string;
  onboarded: boolean;
}

export interface LoginInput {
  email: string;
  password: string;
  /** Preview-session persistence choice from the “Ghi nhớ đăng nhập” checkbox. */
  remember?: boolean;
}

export interface RegisterInput {
  email: string;
  password: string;
  displayName: string;
}

export type AccountType = 'CASH' | 'BANK' | 'EWALLET' | 'SAVINGS';

export interface OnboardingAccountInput {
  name: string;
  type: AccountType;
  openingBalance: number;
}

export interface CompleteOnboardingInput {
  displayName: string;
  timezone: string;
  account?: OnboardingAccountInput;
}

export interface ProfileUpdateInput {
  displayName: string;
  timezone: string;
}

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}
