import { SESSION_STORAGE_KEY } from './return-to';
import { DEFAULT_TIMEZONE } from './timezones';
import type {
  AuthUser,
  ChangePasswordInput,
  CompleteOnboardingInput,
  LoginInput,
  OnboardingAccountInput,
  ProfileUpdateInput,
  RegisterInput,
} from './types';

/**
 * UI-preview auth adapter. Increment 1 replaces this module with the API
 * client (`POST /api/v1/auth/*`, HttpOnly `finmate_rt` cookie, access token).
 * Until then the auth screens work end-to-end against a local demo session.
 */
const DEMO_LATENCY_MS = 350;

export const PREVIEW_ACCOUNTS_STORAGE_KEY = 'finmate.preview.accounts';

export function deriveDisplayName(email: string): string {
  const localPart = email.trim().split('@')[0]?.split('+')[0] ?? '';
  const words = localPart
    .split(/[._-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1));

  const name = words.join(' ').trim();
  return name ? name.slice(0, 50) : 'Bạn';
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

export function readStoredSession(): AuthUser | null {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthUser> | null;
    if (
      !parsed ||
      typeof parsed.id !== 'string' ||
      typeof parsed.email !== 'string' ||
      typeof parsed.displayName !== 'string'
    ) {
      return null;
    }
    return {
      id: parsed.id,
      email: parsed.email,
      displayName: parsed.displayName,
      timezone: typeof parsed.timezone === 'string' ? parsed.timezone : DEFAULT_TIMEZONE,
      locale: typeof parsed.locale === 'string' ? parsed.locale : 'vi',
      birthDate: typeof parsed.birthDate === 'string' ? parsed.birthDate : null,
      // Sessions saved before onboarding existed belong to signed-in preview users.
      onboarded: typeof parsed.onboarded === 'boolean' ? parsed.onboarded : true,
    };
  } catch {
    return null;
  }
}

export function writeStoredSession(user: AuthUser | null): void {
  try {
    if (user) {
      window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(user));
    } else {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // Storage can be unavailable (private mode/quota); the in-memory session still works.
  }
}

function readStoredAccounts(): OnboardingAccountInput[] {
  try {
    const raw = window.localStorage.getItem(PREVIEW_ACCOUNTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as OnboardingAccountInput[]) : [];
  } catch {
    return [];
  }
}

export async function demoLogin(input: LoginInput): Promise<AuthUser> {
  await wait(DEMO_LATENCY_MS);

  const email = input.email.trim().toLowerCase();
  return {
    id: `preview-${email}`,
    email,
    displayName: deriveDisplayName(email),
    timezone: DEFAULT_TIMEZONE,
    locale: 'vi',
    onboarded: true,
  };
}

export async function demoRegister(input: RegisterInput): Promise<AuthUser> {
  await wait(DEMO_LATENCY_MS);

  const email = input.email.trim().toLowerCase();
  return {
    id: `preview-${email}`,
    email,
    displayName: input.displayName.trim(),
    timezone: DEFAULT_TIMEZONE,
    locale: 'vi',
    onboarded: false,
  };
}

export async function demoCompleteOnboarding(
  user: AuthUser,
  input: CompleteOnboardingInput,
): Promise<AuthUser> {
  await wait(DEMO_LATENCY_MS);

  if (input.account) {
    try {
      window.localStorage.setItem(
        PREVIEW_ACCOUNTS_STORAGE_KEY,
        JSON.stringify([...readStoredAccounts(), input.account]),
      );
    } catch {
      // ignore storage failures in preview
    }
  }

  return {
    ...user,
    displayName: input.displayName.trim(),
    timezone: input.timezone,
    onboarded: true,
  };
}

export async function demoUpdateProfile(
  user: AuthUser,
  input: ProfileUpdateInput,
): Promise<AuthUser> {
  await wait(DEMO_LATENCY_MS);

  return {
    ...user,
    displayName: input.displayName.trim(),
    timezone: input.timezone,
    ...(input.birthDate !== undefined ? { birthDate: input.birthDate } : {}),
  };
}

export async function demoChangePassword(input: ChangePasswordInput): Promise<void> {
  await wait(DEMO_LATENCY_MS);

  if (input.newPassword === input.currentPassword) {
    throw new Error('NEW_PASSWORD_SAME');
  }
}
