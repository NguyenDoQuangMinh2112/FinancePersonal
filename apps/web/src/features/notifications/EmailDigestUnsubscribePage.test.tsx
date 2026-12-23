import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/App';

const TOKEN = 'a1b2c3d4-1111-4111-8111-111111111111.1790000000.c2lnbmF0dXJl';

interface Call {
  method: string;
  path: string;
  body: unknown;
  headers: Record<string, string>;
}

function stubApi(respond: (call: Call) => { status: number; body: unknown }): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      const call: Call = {
        method: init?.method ?? 'GET',
        path: url.pathname.replace(/^\/api\/v1/, ''),
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
        headers: (init?.headers ?? {}) as Record<string, string>,
      };
      calls.push(call);
      const { status, body } = respond(call);
      return new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
  return calls;
}

const apiError = (status: number, code: string) => ({
  status,
  body: { error: { code, message: code, details: null, requestId: 'req-1' } },
});

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname}</output>;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
}

const unsubscribeCalls = (calls: Call[]) =>
  calls.filter((call) => call.path === '/email-digests/unsubscribe');

afterEach(() => {
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe('Email digest unsubscribe page', () => {
  it('works signed out and only unsubscribes after an explicit confirm', async () => {
    const calls = stubApi((call) =>
      call.method === 'POST' && call.path === '/email-digests/unsubscribe'
        ? { status: 200, body: { unsubscribed: true } }
        : apiError(401, 'UNAUTHENTICATED'),
    );
    const user = userEvent.setup();
    renderAt(`/email-digest/unsubscribe?token=${TOKEN}`);

    const confirm = await screen.findByRole('button', { name: 'Xác nhận hủy nhận' });
    expect(screen.getByTestId('location')).toHaveTextContent('/email-digest/unsubscribe');
    // Opening the link (a GET) never acts on its own.
    expect(unsubscribeCalls(calls)).toHaveLength(0);

    await user.click(confirm);
    expect(
      await screen.findByText(
        'Bạn đã hủy nhận báo cáo qua email. FinMate sẽ không gửi email báo cáo định kỳ nữa.',
      ),
    ).toBeInTheDocument();
    const [post] = unsubscribeCalls(calls);
    expect(post).toMatchObject({ method: 'POST', body: { token: TOKEN } });
    expect(post?.headers.Authorization).toBeUndefined();
    expect(screen.getByRole('link', { name: 'Mở cài đặt thông báo' })).toHaveAttribute(
      'href',
      '/settings?tab=notifications#email-digest',
    );
  });

  it('shows the invalid state for a rejected or missing token', async () => {
    stubApi(() => apiError(422, 'VALIDATION_ERROR'));
    const user = userEvent.setup();
    const { unmount } = renderAt(`/email-digest/unsubscribe?token=${TOKEN}x`);

    await user.click(await screen.findByRole('button', { name: 'Xác nhận hủy nhận' }));
    expect(
      await screen.findByText('Liên kết hủy nhận không hợp lệ hoặc đã hết hạn.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xác nhận hủy nhận' })).not.toBeInTheDocument();
    unmount();

    renderAt('/email-digest/unsubscribe');
    expect(
      await screen.findByText('Liên kết hủy nhận không hợp lệ hoặc đã hết hạn.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xác nhận hủy nhận' })).not.toBeInTheDocument();
  });

  it('keeps the confirm button after a transient failure', async () => {
    stubApi((call) =>
      call.path === '/email-digests/unsubscribe'
        ? apiError(429, 'RATE_LIMITED')
        : apiError(401, 'UNAUTHENTICATED'),
    );
    const user = userEvent.setup();
    renderAt(`/email-digest/unsubscribe?token=${TOKEN}`);

    await user.click(await screen.findByRole('button', { name: 'Xác nhận hủy nhận' }));
    expect(
      await screen.findByText('Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xác nhận hủy nhận' })).toBeEnabled();
  });
});
