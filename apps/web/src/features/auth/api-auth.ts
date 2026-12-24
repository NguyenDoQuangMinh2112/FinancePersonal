import type {
  AccountType as ApiAccountType,
  AuthSessionResponse,
  CreateAccountInput,
  MeResponse,
  UserDto,
} from '@finmate/contracts';
import { ApiError, apiRequest, refreshAccessToken, setAccessToken } from '@/lib/api-client';
import { AuthError } from './errors';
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
 * Auth adapter backed by the FinMate API (docs/API_SPECIFICATION.md §2).
 * Access token stays in memory (`api-client`); the refresh token lives in the
 * HttpOnly `finmate_rt` cookie owned by the API origin.
 */

const ONBOARDED_STORAGE_PREFIX = 'finmate.onboarded.';

function onboardedStorageKey(userId: string): string {
  return `${ONBOARDED_STORAGE_PREFIX}${userId}`;
}

function readOnboardedFlag(userId: string): boolean | null {
  try {
    const raw = window.localStorage.getItem(onboardedStorageKey(userId));
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    return null;
  } catch {
    return null;
  }
}

function writeOnboardedFlag(userId: string, value: boolean): void {
  try {
    window.localStorage.setItem(onboardedStorageKey(userId), value ? 'true' : 'false');
  } catch {
    // Storage may be unavailable; the flag falls back to "onboarded" on reload.
  }
}

function clearOnboardedFlag(userId: string): void {
  try {
    window.localStorage.removeItem(onboardedStorageKey(userId));
  } catch {
    // ignore
  }
}

function toAuthUser(user: UserDto, onboarded: boolean): AuthUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    timezone: user.timezone,
    locale: user.locale,
    birthDate: user.birthDate ?? null,
    onboarded,
  };
}

function toApiAccountType(type: OnboardingAccountInput['type']): ApiAccountType {
  return type === 'EWALLET' ? 'E_WALLET' : type;
}

function rethrowAuthError(error: unknown): never {
  if (error instanceof AuthError) throw error;
  if (error instanceof ApiError) {
    if (
      error.code === 'INVALID_CREDENTIALS' ||
      error.code === 'EMAIL_TAKEN' ||
      error.code === 'RATE_LIMITED'
    ) {
      throw new AuthError(error.code, error.message);
    }
    throw new AuthError('UNKNOWN', error.message);
  }
  throw new AuthError('UNKNOWN');
}

export async function apiLogin(input: LoginInput): Promise<AuthUser> {
  try {
    const session = await apiRequest<AuthSessionResponse>('/auth/login', {
      method: 'POST',
      auth: false,
      body: {
        email: input.email.trim().toLowerCase(),
        password: input.password,
      },
    });
    setAccessToken(session.accessToken);
    let onboarded = readOnboardedFlag(session.user.id);
    if (onboarded === null) {
      // Existing accounts created before onboarding existed are already set up.
      onboarded = true;
      writeOnboardedFlag(session.user.id, true);
    }
    return toAuthUser(session.user, onboarded);
  } catch (error) {
    rethrowAuthError(error);
  }
}

export async function apiRegister(input: RegisterInput): Promise<AuthUser> {
  try {
    const session = await apiRequest<AuthSessionResponse>('/auth/register', {
      method: 'POST',
      auth: false,
      body: {
        email: input.email.trim().toLowerCase(),
        password: input.password,
        displayName: input.displayName.trim(),
        timezone: DEFAULT_TIMEZONE,
      },
    });
    setAccessToken(session.accessToken);
    writeOnboardedFlag(session.user.id, false);
    return toAuthUser(session.user, false);
  } catch (error) {
    rethrowAuthError(error);
  }
}

/** App bootstrap: rotates the refresh cookie and loads the current profile. */
export async function apiRestoreSession(): Promise<AuthUser | null> {
  const token = await refreshAccessToken();
  if (!token) return null;
  try {
    const me = await apiRequest<MeResponse>('/auth/me');
    const onboarded = readOnboardedFlag(me.user.id) ?? true;
    return toAuthUser(me.user, onboarded);
  } catch {
    setAccessToken(null);
    return null;
  }
}

export async function apiLogout(): Promise<void> {
  try {
    await apiRequest<void>('/auth/logout', { method: 'POST' });
  } catch {
    // Logout is best-effort; local state is cleared regardless.
  } finally {
    setAccessToken(null);
  }
}

export async function apiLogoutAll(): Promise<void> {
  try {
    await apiRequest<void>('/auth/logout-all', { method: 'POST' });
  } catch {
    // Best-effort, same as single-session logout.
  } finally {
    setAccessToken(null);
  }
}

export async function apiCompleteOnboarding(
  user: AuthUser,
  input: CompleteOnboardingInput,
): Promise<AuthUser> {
  try {
    const profile = await apiRequest<MeResponse>('/users/me', {
      method: 'PATCH',
      body: {
        displayName: input.displayName.trim(),
        timezone: input.timezone,
      },
    });
    if (input.account) {
      const account: CreateAccountInput = {
        name: input.account.name.trim(),
        type: toApiAccountType(input.account.type),
        openingBalance: String(Math.round(input.account.openingBalance)),
      };
      await apiRequest('/accounts', { method: 'POST', body: account });
    }
    writeOnboardedFlag(user.id, true);
    return toAuthUser(profile.user, true);
  } catch (error) {
    rethrowAuthError(error);
  }
}

export async function apiUpdateProfile(
  user: AuthUser,
  input: ProfileUpdateInput,
): Promise<AuthUser> {
  try {
    const profile = await apiRequest<MeResponse>('/users/me', {
      method: 'PATCH',
      body: {
        displayName: input.displayName.trim(),
        timezone: input.timezone,
        ...(input.birthDate !== undefined ? { birthDate: input.birthDate } : {}),
      },
    });
    return toAuthUser(profile.user, user.onboarded);
  } catch (error) {
    rethrowAuthError(error);
  }
}

export async function apiChangePassword(input: ChangePasswordInput): Promise<void> {
  try {
    await apiRequest<void>('/auth/change-password', {
      method: 'POST',
      body: {
        currentPassword: input.currentPassword,
        newPassword: input.newPassword,
      },
    });
  } catch (error) {
    rethrowAuthError(error);
  }
}

/** Clears the local onboarding marker (used by tests and sign-out helpers). */
export function clearLocalOnboardingMarker(userId: string): void {
  clearOnboardedFlag(userId);
}
