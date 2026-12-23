import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiRequest,
  ApiError,
  getAccessToken,
  onAuthFailure,
  refreshAccessToken,
  setAccessToken,
} from './api-client';

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function errorResponse(status: number, code: string, message: string, details?: unknown): Response {
  return jsonResponse(
    { error: { code, message, ...(details ? { details } : {}), requestId: 'req_test' } },
    status,
  );
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  setAccessToken(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiRequest', () => {
  it('sends JSON queries, bearer token and credentials', async () => {
    setAccessToken('access-1');
    fetchMock.mockResolvedValueOnce(jsonResponse({ data: ['ok'] }));

    const result = await apiRequest<{ data: string[] }>('/categories', {
      query: { kind: 'EXPENSE', includeArchived: undefined, empty: '' },
    });

    expect(result).toEqual({ data: ['ok'] });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/categories?kind=EXPENSE');
    expect(init.credentials).toBe('include');
    expect(init.method).toBe('GET');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer access-1');
  });

  it('serializes request bodies and omits Authorization for public calls', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ accessToken: 'next' }, 201));

    await apiRequest('/auth/login', {
      method: 'POST',
      auth: false,
      body: { email: 'a@b.co', password: 'secret' },
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.body).toBe(JSON.stringify({ email: 'a@b.co', password: 'secret' }));
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it('returns undefined for 204 responses', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(apiRequest<void>('/auth/logout', { method: 'POST' })).resolves.toBeUndefined();
  });

  it('refreshes the access token once after a 401 and retries the request', async () => {
    setAccessToken('expired-token');
    fetchMock
      .mockResolvedValueOnce(errorResponse(401, 'TOKEN_EXPIRED', 'Access token has expired.'))
      .mockResolvedValueOnce(jsonResponse({ accessToken: 'fresh-token' }))
      .mockResolvedValueOnce(jsonResponse({ user: { id: 'u1' } }));

    const result = await apiRequest<{ user: { id: string } }>('/auth/me');

    expect(result.user.id).toBe('u1');
    expect(getAccessToken()).toBe('fresh-token');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const [refreshUrl, refreshInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(refreshUrl).toBe('/api/v1/auth/refresh');
    expect(refreshInit.method).toBe('POST');
    expect(refreshInit.credentials).toBe('include');
    const [, retryInit] = fetchMock.mock.calls[2] as [string, RequestInit];
    expect((retryInit.headers as Record<string, string>).Authorization).toBe('Bearer fresh-token');
  });

  it('notifies auth failure listeners when refresh also fails', async () => {
    setAccessToken('expired-token');
    const listener = vi.fn();
    const unsubscribe = onAuthFailure(listener);
    fetchMock
      .mockResolvedValueOnce(errorResponse(401, 'UNAUTHENTICATED', 'Authentication required.'))
      .mockResolvedValueOnce(
        errorResponse(401, 'REFRESH_TOKEN_INVALID', 'Refresh token is invalid.'),
      );

    await expect(apiRequest('/accounts')).rejects.toBeInstanceOf(ApiError);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBeNull();
    unsubscribe();
  });

  it('maps the documented error envelope and validation issues', async () => {
    fetchMock.mockResolvedValueOnce(
      errorResponse(422, 'VALIDATION_ERROR', 'Request validation failed.', {
        issues: [{ path: 'email', message: 'Invalid email', code: 'invalid_format' }],
      }),
    );

    const error = await apiRequest('/auth/login', { method: 'POST', auth: false }).catch(
      (caught: unknown) => caught,
    );

    expect(error).toBeInstanceOf(ApiError);
    const apiError = error as ApiError;
    expect(apiError.status).toBe(422);
    expect(apiError.code).toBe('VALIDATION_ERROR');
    expect(apiError.requestId).toBe('req_test');
    expect(apiError.issues).toEqual([
      { path: 'email', message: 'Invalid email', code: 'invalid_format' },
    ]);
  });

  it('deduplicates concurrent refresh calls', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ accessToken: 'shared' }));

    const [first, second] = await Promise.all([refreshAccessToken(), refreshAccessToken()]);

    expect(first).toBe('shared');
    expect(second).toBe('shared');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
