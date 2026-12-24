import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAccessToken, setAccessToken } from '@/lib/api-client';
import {
  apiChangePassword,
  apiCompleteOnboarding,
  apiLogin,
  apiRegister,
  apiRestoreSession,
  apiUpdateProfile,
} from './api-auth';
import { AuthError } from './errors';
import type { AuthUser } from './types';

const USER_DTO = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'minh@example.com',
  displayName: 'Minh',
  timezone: 'Asia/Ho_Chi_Minh',
  locale: 'vi',
  birthDate: '1995-03-15',
  createdAt: '2026-12-20T00:00:00.000Z',
  updatedAt: '2026-12-20T00:00:00.000Z',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  setAccessToken(null);
  window.localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('api-auth', () => {
  it('logs in, stores the access token and assumes existing accounts are onboarded', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ user: USER_DTO, accessToken: 'jwt-1', expiresIn: 900 }),
    );

    const user = await apiLogin({ email: '  Minh@Example.com ', password: 'matkhau123' });

    expect(user).toEqual({
      id: USER_DTO.id,
      email: 'minh@example.com',
      displayName: 'Minh',
      timezone: 'Asia/Ho_Chi_Minh',
      locale: 'vi',
      birthDate: '1995-03-15',
      onboarded: true,
    });
    expect(getAccessToken()).toBe('jwt-1');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/auth/login');
    expect(JSON.parse(String(init.body))).toEqual({
      email: 'minh@example.com',
      password: 'matkhau123',
    });
  });

  it('maps invalid credentials to an AuthError code the login screen understands', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        { error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' } },
        401,
      ),
    );

    await expect(apiLogin({ email: 'a@b.co', password: 'wrong' })).rejects.toMatchObject({
      name: 'AuthError',
      code: 'INVALID_CREDENTIALS',
    });
  });

  it('registers with the default timezone and marks the account as not yet onboarded', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ user: USER_DTO, accessToken: 'jwt-2', expiresIn: 900 }, 201),
    );

    const user = await apiRegister({
      email: 'minh@example.com',
      password: 'matkhau123',
      displayName: ' Minh ',
    });

    expect(user.onboarded).toBe(false);
    expect(getAccessToken()).toBe('jwt-2');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/auth/register');
    expect(JSON.parse(String(init.body))).toEqual({
      email: 'minh@example.com',
      password: 'matkhau123',
      displayName: 'Minh',
      timezone: 'Asia/Ho_Chi_Minh',
    });
  });

  it('restores a session from the refresh cookie and loads /auth/me', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ accessToken: 'jwt-3', expiresIn: 900 }))
      .mockResolvedValueOnce(jsonResponse({ user: USER_DTO }));

    const user = await apiRestoreSession();

    expect(user?.id).toBe(USER_DTO.id);
    expect(user?.onboarded).toBe(true);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/v1/auth/refresh');
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/v1/auth/me');
    const [, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer jwt-3');
  });

  it('returns null when there is no refresh cookie', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        { error: { code: 'REFRESH_TOKEN_INVALID', message: 'Refresh token is missing.' } },
        401,
      ),
    );

    await expect(apiRestoreSession()).resolves.toBeNull();
    expect(getAccessToken()).toBeNull();
  });

  it('completes onboarding by updating the profile and creating the first account', async () => {
    const current: AuthUser = {
      id: USER_DTO.id,
      email: USER_DTO.email,
      displayName: 'Minh',
      timezone: 'Asia/Ho_Chi_Minh',
      locale: 'vi',
      onboarded: false,
    };
    setAccessToken('jwt-4');
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ user: USER_DTO }))
      .mockResolvedValueOnce(jsonResponse({ id: 'acc-1' }, 201));

    const next = await apiCompleteOnboarding(current, {
      displayName: 'Minh Nguyễn',
      timezone: 'Asia/Ho_Chi_Minh',
      account: { name: 'Ví điện tử', type: 'EWALLET', openingBalance: 2_000_000 },
    });

    expect(next).toMatchObject({ displayName: 'Minh', onboarded: true });
    const [profileUrl, profileInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(profileUrl).toBe('/api/v1/users/me');
    expect(profileInit.method).toBe('PATCH');
    expect(JSON.parse(String(profileInit.body))).toEqual({
      displayName: 'Minh Nguyễn',
      timezone: 'Asia/Ho_Chi_Minh',
    });
    const [accountUrl, accountInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(accountUrl).toBe('/api/v1/accounts');
    expect(accountInit.method).toBe('POST');
    expect(JSON.parse(String(accountInit.body))).toEqual({
      name: 'Ví điện tử',
      type: 'E_WALLET',
      openingBalance: '2000000',
    });
  });

  it('sends the birth date only when the form sets or clears it', async () => {
    const current: AuthUser = {
      id: USER_DTO.id,
      email: USER_DTO.email,
      displayName: 'Minh',
      timezone: 'Asia/Ho_Chi_Minh',
      locale: 'vi',
      onboarded: true,
    };
    setAccessToken('jwt-5');
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ user: USER_DTO }))
      .mockResolvedValueOnce(jsonResponse({ user: { ...USER_DTO, birthDate: null } }));

    const saved = await apiUpdateProfile(current, {
      displayName: 'Minh',
      timezone: 'Asia/Ho_Chi_Minh',
      birthDate: '1995-03-15',
    });
    expect(saved.birthDate).toBe('1995-03-15');
    const cleared = await apiUpdateProfile(current, {
      displayName: 'Minh',
      timezone: 'Asia/Ho_Chi_Minh',
      birthDate: null,
    });
    expect(cleared.birthDate).toBeNull();

    const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
    expect(bodies).toEqual([
      { displayName: 'Minh', timezone: 'Asia/Ho_Chi_Minh', birthDate: '1995-03-15' },
      { displayName: 'Minh', timezone: 'Asia/Ho_Chi_Minh', birthDate: null },
    ]);
  });

  it('surfaces server validation failures as UNKNOWN AuthError', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        { error: { code: 'INVALID_CREDENTIALS', message: 'Current password is incorrect.' } },
        401,
      ),
    );

    await expect(
      apiChangePassword({ currentPassword: 'wrong', newPassword: 'matkhau456' }),
    ).rejects.toBeInstanceOf(AuthError);
  });
});
