import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  EmailDigestPreferencesDto,
  NotificationPreferencesDto,
  UpdateEmailDigestPreferencesInput,
} from '@finmate/contracts';
import { App } from '@/app/App';
import { SESSION_STORAGE_KEY } from '@/features/auth/return-to';

const DELIVERY_ID = '77777777-7777-4777-8777-777777777777';

function preferences(
  overrides: Partial<NotificationPreferencesDto> = {},
): NotificationPreferencesDto {
  return {
    channels: {
      webPush: { enabled: false, available: false },
      email: { enabled: false, available: true },
      zalo: { enabled: false, available: true },
    },
    types: { webPush: [], email: [], zalo: [] },
    quietHours: { enabled: false, start: '22:00', end: '07:00', timezone: 'Asia/Ho_Chi_Minh' },
    ...overrides,
  };
}

function digestPrefs(
  overrides: Partial<EmailDigestPreferencesDto> = {},
): EmailDigestPreferencesDto {
  return {
    enabled: false,
    available: false,
    frequency: 'MONTHLY',
    sendTime: '08:00',
    timezone: 'Asia/Ho_Chi_Minh',
    recipientEmail: 'minh@example.com',
    nextSendAt: null,
    ...overrides,
  };
}

const EMPTY_PAGE = { data: [], meta: { page: 1, pageSize: 10, total: 0, totalPages: 0 } };

interface ApiCall {
  method: string;
  path: string;
  body: unknown;
}

type Handler = (call: ApiCall) => { status?: number; body?: unknown } | undefined;

/** Notification endpoints answer from `handler` first, then sensible defaults. */
function stubApi(handler: Handler, prefs = preferences()): ApiCall[] {
  const calls: ApiCall[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      const call: ApiCall = {
        method: init?.method ?? 'GET',
        path: url.pathname.replace(/^\/api\/v1/, '') + url.search,
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      };
      calls.push(call);
      const routed = handler(call) ?? defaults(call, prefs);
      if (!routed) return new Response(null, { status: 200 });
      return new Response(routed.body === undefined ? null : JSON.stringify(routed.body), {
        status: routed.status ?? 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
  return calls;
}

function defaults(call: ApiCall, prefs: NotificationPreferencesDto): ReturnType<Handler> {
  const path = call.path.split('?')[0];
  if (call.method === 'GET' && path === '/notifications/preferences') return { body: prefs };
  if (call.method === 'GET' && path === '/notifications/web-push/config')
    return { body: { enabled: false, publicKey: null } };
  if (call.method === 'GET' && path === '/notifications/zalo')
    return { body: { enabled: true, linked: false, linkedAt: null, zaloDisplayName: null } };
  if (call.method === 'GET' && path === '/notifications/deliveries') return { body: EMPTY_PAGE };
  if (call.method === 'GET' && path === '/email-digests/preferences')
    return { body: digestPrefs() };
  if (call.method === 'GET' && path === '/email-digests/deliveries') return { body: EMPTY_PAGE };
  return undefined;
}

function apiError(status: number, code: string) {
  return { status, body: { error: { code, message: code, details: null, requestId: 'req-1' } } };
}

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

function renderAt(path = '/settings?tab=notifications') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
}

const card = (name: string) => {
  const heading = screen.getByRole('heading', { level: 2, name });
  const section = heading.closest('section');
  if (!section) throw new Error(`No card for ${name}`);
  return section;
};

beforeEach(() => {
  window.localStorage.setItem(
    SESSION_STORAGE_KEY,
    JSON.stringify({
      id: 'preview-minh@example.com',
      email: 'minh@example.com',
      displayName: 'Minh',
      timezone: 'Asia/Ho_Chi_Minh',
      locale: 'vi',
      onboarded: true,
    }),
  );
});

afterEach(() => {
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe('Settings — Thông báo', () => {
  it('shows the privacy note, the locked in-app channel and unavailable channels honestly', async () => {
    stubApi(() => undefined);
    renderAt();

    expect(await screen.findByRole('heading', { level: 2, name: 'Web Push' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Thông báo' })).toHaveAttribute('aria-selected', 'true');
    expect(
      screen.getByText(
        'Thông báo bên ngoài chỉ chứa nội dung chung và liên kết FinMate, không chứa số tiền hay chi tiết giao dịch.',
      ),
    ).toBeInTheDocument();
    const inApp = within(card('Trong ứng dụng')).getByRole('switch');
    expect(inApp).toBeChecked();
    expect(inApp).toBeDisabled();

    const webPush = card('Web Push');
    expect(within(webPush).getByText('Chưa khả dụng')).toBeInTheDocument();
    expect(within(webPush).getByText('Kênh này chưa được máy chủ bật.')).toBeInTheDocument();
    expect(within(webPush).getByRole('switch')).toBeDisabled();
    expect(within(webPush).queryByRole('button', { name: /Gửi thử/ })).not.toBeInTheDocument();

    const email = card('Email');
    expect(within(email).getByText('Khả dụng')).toBeInTheDocument();
    expect(within(email).getByText('minh@example.com')).toBeInTheDocument();
    expect(within(email).getByRole('checkbox', { name: 'Ngân sách' })).toBeDisabled();
    expect(within(email).getByText('Bật kênh để chọn loại thông báo.')).toBeInTheDocument();
    expect(within(email).getByRole('button', { name: /Gửi thử/ })).toBeDisabled();
    expect(within(card('Zalo ZNS')).getByText('Chưa liên kết Zalo')).toBeInTheDocument();
  });

  it('explains when each type is sent, what quiet hours hold back and how the digest differs', async () => {
    stubApi(() => undefined);
    renderAt();

    await screen.findByRole('heading', { level: 2, name: 'Email' });
    const email = card('Email');
    expect(within(email).getByRole('group', { name: 'Loại thông báo' })).toBeDisabled();
    const typesHelp = within(email).getByRole('button', { name: 'Giải thích: Loại thông báo' });
    // Still usable while the channel is off, so users can decide before enabling it.
    expect(typesHelp).toBeEnabled();
    expect(typesHelp).toHaveAccessibleDescription(/Ngân sách: khi một danh mục đã dùng 80%/);

    expect(
      within(card('Giờ yên tĩnh')).getByRole('button', { name: 'Giải thích: Giờ yên tĩnh' }),
    ).toHaveAccessibleDescription(
      /không được gửi qua Web Push, Email hay Zalo, kể cả sau khi hết giờ/,
    );
    expect(
      within(card('Báo cáo qua email')).getByRole('button', {
        name: 'Giải thích: Báo cáo qua email',
      }),
    ).toHaveAccessibleDescription(/Bật riêng với kênh Email ở trên/);
  });

  it('saves a channel switch and a type checkbox with PATCH, and reverts on 422', async () => {
    let prefs = preferences();
    const calls = stubApi((call) => {
      if (call.method === 'GET' && call.path === '/notifications/preferences')
        return { body: prefs };
      if (call.method !== 'PATCH') return undefined;
      const body = call.body as {
        channels?: { email?: boolean; zalo?: boolean };
        types?: { email?: string[] };
      };
      if (body.channels?.zalo) return apiError(422, 'NOTIFICATION_CHANNEL_UNAVAILABLE');
      prefs = preferences({
        channels: {
          ...prefs.channels,
          email: { enabled: body.channels?.email ?? true, available: true },
        },
        types: { ...prefs.types, email: (body.types?.email as never) ?? prefs.types.email },
      });
      return { body: prefs };
    });
    const user = userEvent.setup();
    renderAt();

    await screen.findByRole('heading', { level: 2, name: 'Email' });
    const email = card('Email');
    await user.click(within(email).getByRole('switch', { name: 'Gửi thông báo qua Email' }));
    await waitFor(() =>
      expect(within(email).getByRole('switch', { name: 'Gửi thông báo qua Email' })).toBeChecked(),
    );
    expect(calls).toContainEqual(
      expect.objectContaining({
        method: 'PATCH',
        path: '/notifications/preferences',
        body: { channels: { email: true } },
      }),
    );
    expect(
      within(email).getByText(
        'Chưa chọn loại thông báo nào — sẽ không có thông báo bên ngoài được gửi.',
      ),
    ).toBeInTheDocument();

    await user.click(within(email).getByRole('checkbox', { name: 'Ngân sách' }));
    await waitFor(() =>
      expect(within(email).getByRole('checkbox', { name: 'Ngân sách' })).toBeChecked(),
    );
    expect(calls).toContainEqual(
      expect.objectContaining({
        method: 'PATCH',
        body: { types: { email: ['BUDGET_THRESHOLD'] } },
      }),
    );

    const zalo = card('Zalo ZNS');
    await user.click(within(zalo).getByRole('switch', { name: 'Gửi thông báo qua Zalo ZNS' }));
    expect(
      await within(zalo).findByText('Kênh này hiện chưa khả dụng. Vui lòng thử lại sau.'),
    ).toBeInTheDocument();
    expect(
      within(zalo).getByRole('switch', { name: 'Gửi thông báo qua Zalo ZNS' }),
    ).not.toBeChecked();
  });

  it('validates quiet hours and saves them', async () => {
    const calls = stubApi((call) =>
      call.method === 'PATCH'
        ? {
            body: preferences({
              quietHours: {
                enabled: true,
                start: '23:00',
                end: '06:30',
                timezone: 'Asia/Ho_Chi_Minh',
              },
            }),
          }
        : undefined,
    );
    const user = userEvent.setup();
    renderAt();

    await screen.findByRole('heading', { level: 2, name: 'Giờ yên tĩnh' });
    const quiet = card('Giờ yên tĩnh');
    expect(within(quiet).getByLabelText('Bắt đầu')).toBeDisabled();
    expect(within(quiet).getByText('Múi giờ: Asia/Ho_Chi_Minh (UTC+07:00)')).toBeInTheDocument();
    await user.click(within(quiet).getByRole('switch', { name: 'Bật giờ yên tĩnh' }));
    expect(within(quiet).getByText('Từ 22:00 đến 07:00 (qua nửa đêm)')).toBeInTheDocument();

    fireEvent.change(within(quiet).getByLabelText('Kết thúc'), { target: { value: '22:00' } });
    expect(
      within(quiet).getByText('Giờ bắt đầu và kết thúc không được trùng nhau.'),
    ).toBeInTheDocument();
    expect(within(quiet).getByRole('button', { name: 'Lưu giờ yên tĩnh' })).toBeDisabled();

    fireEvent.change(within(quiet).getByLabelText('Bắt đầu'), { target: { value: '23:00' } });
    fireEvent.change(within(quiet).getByLabelText('Kết thúc'), { target: { value: '06:30' } });
    await user.click(within(quiet).getByRole('button', { name: 'Lưu giờ yên tĩnh' }));

    expect(await screen.findByText('Đã lưu giờ yên tĩnh.')).toBeInTheDocument();
    expect(calls).toContainEqual(
      expect.objectContaining({
        method: 'PATCH',
        body: { quietHours: { enabled: true, start: '23:00', end: '06:30' } },
      }),
    );
  });

  it('sends a test notification and shows provider and rate-limit failures', async () => {
    let attempt = 0;
    const calls = stubApi(
      (call) => {
        if (call.method !== 'POST' || call.path !== '/notifications/test') return undefined;
        attempt += 1;
        if (attempt === 1) return apiError(503, 'NOTIFICATION_PROVIDER_UNAVAILABLE');
        if (attempt === 2) return apiError(429, 'RATE_LIMITED');
        return { status: 201, body: { notificationId: 'n1', deliveryId: 'd1', status: 'SENT' } };
      },
      preferences({
        channels: {
          webPush: { enabled: false, available: false },
          email: { enabled: true, available: true },
          zalo: { enabled: false, available: true },
        },
      }),
    );
    const user = userEvent.setup();
    renderAt();

    await screen.findByRole('heading', { level: 2, name: 'Email' });
    const email = card('Email');
    const send = within(email).getByRole('button', { name: 'Gửi thử' });
    await user.click(send);
    expect(
      await within(email).findByText('Không thể gửi thông báo thử. Vui lòng thử lại sau.'),
    ).toBeInTheDocument();
    expect(calls).toContainEqual(
      expect.objectContaining({ method: 'POST', body: { channel: 'EMAIL' } }),
    );

    await user.click(send);
    expect(
      await within(email).findByText('Bạn thao tác quá nhanh — vui lòng thử lại sau ít phút.'),
    ).toBeInTheDocument();

    await user.click(send);
    expect(await screen.findByText('Đã gửi thông báo thử')).toBeInTheDocument();
    expect(within(card('Zalo ZNS')).getByRole('button', { name: /Gửi thử/ })).toBeDisabled();
  });

  it('lists deliveries with generic reasons and retries a failed one', async () => {
    const failed = {
      id: DELIVERY_ID,
      notificationId: 'n1',
      channel: 'EMAIL',
      status: 'FAILED',
      attemptCount: 3,
      maxAttempts: 3,
      lastErrorCode: 'PROVIDER_TIMEOUT',
      lastAttemptAt: '2026-12-22T01:00:00.000Z',
      sentAt: null,
      createdAt: '2026-12-22T00:00:00.000Z',
      updatedAt: '2026-12-22T01:00:00.000Z',
    };
    let retried = false;
    const calls = stubApi((call) => {
      if (
        call.method === 'POST' &&
        call.path === `/notifications/deliveries/${DELIVERY_ID}/retry`
      ) {
        retried = true;
        return { body: { ...failed, status: 'PENDING', lastErrorCode: null } };
      }
      if (call.method === 'GET' && call.path.startsWith('/notifications/deliveries'))
        return {
          body: {
            data: [retried ? { ...failed, status: 'PENDING', lastErrorCode: null } : failed],
            meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
          },
        };
      return undefined;
    });
    const user = userEvent.setup();
    renderAt();

    await screen.findByRole('heading', { level: 2, name: 'Lịch sử gửi gần đây' });
    const history = card('Lịch sử gửi gần đây');
    expect(await within(history).findByText('Thất bại')).toBeInTheDocument();
    expect(within(history).getByText('Nhà cung cấp phản hồi quá chậm.')).toBeInTheDocument();

    await user.click(within(history).getByRole('button', { name: 'Thử lại' }));
    expect(await within(history).findByText('Đang chờ')).toBeInTheDocument();
    expect(within(history).queryByRole('button', { name: 'Thử lại' })).not.toBeInTheDocument();

    await user.click(within(history).getByRole('button', { name: 'Zalo ZNS' }));
    await waitFor(() =>
      expect(calls.some((call) => call.path.includes('channel=ZALO_ZNS'))).toBe(true),
    );
  });

  it('completes a Zalo link from the redirect and clears code/state from the URL', async () => {
    const calls = stubApi((call) =>
      call.method === 'POST' && call.path === '/notifications/zalo/link/complete'
        ? { body: { linked: true, linkedAt: '2026-12-23T01:00:00.000Z', zaloDisplayName: 'Minh' } }
        : undefined,
    );
    renderAt('/settings/notifications?code=zalo-code&state=zalo-state');

    expect(await screen.findByText('Đã liên kết Zalo.')).toBeInTheDocument();
    expect(calls).toContainEqual(
      expect.objectContaining({
        method: 'POST',
        path: '/notifications/zalo/link/complete',
        body: { state: 'zalo-state', code: 'zalo-code' },
      }),
    );
    expect(calls.filter((call) => call.path === '/notifications/zalo/link/complete')).toHaveLength(
      1,
    );
    // Router navigations are transitions, so the cleaned URL can land after the toast.
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(/^\/settings\?tab=notifications$/),
    );
  });

  describe('Báo cáo qua email', () => {
    const PREVIEW = {
      subject: 'FinMate: Báo cáo tháng 11/2026 của bạn đã sẵn sàng',
      text: 'Xin chào,\n\nBáo cáo tài chính tháng 11/2026 của bạn đã sẵn sàng trên FinMate.',
      html: '<p>Báo cáo tài chính <strong>tháng 11/2026</strong> đã sẵn sàng.</p>',
      periodLabel: 'tháng 11/2026',
      linkPath: '/reports?tab=monthly&year=2026&month=11',
    };

    it('stays honest while Email is unavailable and still previews the email', async () => {
      const calls = stubApi((call) =>
        call.method === 'GET' && call.path.startsWith('/email-digests/preview')
          ? { body: PREVIEW }
          : undefined,
      );
      const user = userEvent.setup();
      renderAt();

      await screen.findByRole('heading', { level: 2, name: 'Báo cáo qua email' });
      const digest = card('Báo cáo qua email');
      expect(await within(digest).findByText('Chưa khả dụng')).toBeInTheDocument();
      expect(within(digest).getByRole('switch', { name: 'Nhận báo cáo qua email' })).toBeDisabled();
      expect(
        within(digest).queryByRole('button', { name: 'Gửi thử tới email của tôi' }),
      ).not.toBeInTheDocument();
      expect(within(digest).getByText('minh@example.com')).toBeInTheDocument();
      expect(
        await within(digest).findByText('Chưa có email báo cáo nào được gửi.'),
      ).toBeInTheDocument();

      await user.click(within(digest).getByRole('button', { name: 'Xem trước' }));
      const dialog = await screen.findByRole('dialog', { name: 'Xem trước email báo cáo' });
      expect(await within(dialog).findByText(PREVIEW.subject)).toBeInTheDocument();
      const frame = within(dialog).getByTitle('Nội dung email');
      expect(frame).toHaveAttribute('sandbox', '');
      expect(frame).toHaveAttribute('srcdoc', PREVIEW.html);
      expect(calls).toContainEqual(
        expect.objectContaining({
          method: 'GET',
          path: '/email-digests/preview?frequency=MONTHLY',
        }),
      );
    });

    it('turns the digest on, changes cadence and time, and lists digest deliveries', async () => {
      let digestState = digestPrefs({ available: true });
      const calls = stubApi((call) => {
        if (call.path === '/email-digests/preferences' && call.method === 'PATCH') {
          const body = call.body as UpdateEmailDigestPreferencesInput;
          const enabled = body.enabled ?? digestState.enabled;
          digestState = {
            ...digestState,
            ...body,
            nextSendAt: enabled ? '2027-01-01T01:00:00.000Z' : null,
          };
          return { body: digestState };
        }
        if (call.path === '/email-digests/preferences') return { body: digestState };
        if (call.path.startsWith('/email-digests/deliveries'))
          return {
            body: {
              data: [
                {
                  id: DELIVERY_ID,
                  notificationId: 'n1',
                  channel: 'EMAIL',
                  status: 'SENT',
                  attemptCount: 1,
                  maxAttempts: 3,
                  lastErrorCode: null,
                  lastAttemptAt: '2026-12-01T01:00:02.000Z',
                  sentAt: '2026-12-01T01:00:02.000Z',
                  createdAt: '2026-12-01T01:00:00.000Z',
                  updatedAt: '2026-12-01T01:00:02.000Z',
                },
              ],
              meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
            },
          };
        return undefined;
      });
      const user = userEvent.setup();
      renderAt();

      await screen.findByRole('heading', { level: 2, name: 'Báo cáo qua email' });
      const digest = card('Báo cáo qua email');
      const toggle = await within(digest).findByRole('switch', { name: 'Nhận báo cáo qua email' });
      expect(
        within(digest).getByText('Bật để nhận email báo cáo định kỳ.', { exact: false }),
      ).toBeInTheDocument();
      await user.click(toggle);
      await waitFor(() => expect(toggle).toBeChecked());
      expect(calls).toContainEqual(
        expect.objectContaining({
          method: 'PATCH',
          path: '/email-digests/preferences',
          body: { enabled: true },
        }),
      );
      expect(within(digest).getByText(/Lần gửi tiếp theo: 08:00 01\/01\/2027/)).toBeInTheDocument();

      await user.click(within(digest).getByRole('radio', { name: 'Hàng tuần' }));
      await waitFor(() =>
        expect(within(digest).getByRole('radio', { name: 'Hàng tuần' })).toBeChecked(),
      );
      expect(calls).toContainEqual(
        expect.objectContaining({ method: 'PATCH', body: { frequency: 'WEEKLY' } }),
      );

      fireEvent.change(within(digest).getByLabelText('Giờ gửi'), { target: { value: '18:30' } });
      await user.click(within(digest).getByRole('button', { name: 'Lưu giờ gửi' }));
      expect(await screen.findByText('Đã lưu giờ gửi báo cáo.')).toBeInTheDocument();
      expect(calls).toContainEqual(
        expect.objectContaining({ method: 'PATCH', body: { sendTime: '18:30' } }),
      );

      const history = within(digest).getByRole('list', { name: 'Lịch sử gửi báo cáo' });
      expect(within(history).getByText('Đã gửi')).toBeInTheDocument();
    });

    it('maps test-send failures and an enable refused by the server', async () => {
      let attempt = 0;
      stubApi((call) => {
        if (call.path === '/email-digests/preferences' && call.method === 'PATCH')
          return apiError(422, 'NOTIFICATION_CHANNEL_UNAVAILABLE');
        if (call.path === '/email-digests/preferences')
          return { body: digestPrefs({ available: true }) };
        if (call.method !== 'POST' || call.path !== '/email-digests/test') return undefined;
        attempt += 1;
        if (attempt === 1) return apiError(503, 'NOTIFICATION_PROVIDER_UNAVAILABLE');
        if (attempt === 2) return apiError(429, 'RATE_LIMITED');
        return { body: { notificationId: 'n1', deliveryId: 'd1', status: 'SENT' } };
      });
      const user = userEvent.setup();
      renderAt();

      await screen.findByRole('heading', { level: 2, name: 'Báo cáo qua email' });
      const digest = card('Báo cáo qua email');
      const send = await within(digest).findByRole('button', { name: 'Gửi thử tới email của tôi' });
      await user.click(send);
      expect(
        await within(digest).findByText('Không thể gửi email thử. Vui lòng thử lại sau.'),
      ).toBeInTheDocument();
      await user.click(send);
      expect(
        await within(digest).findByText('Bạn thao tác quá nhanh — vui lòng thử lại sau ít phút.'),
      ).toBeInTheDocument();
      await user.click(send);
      expect(await screen.findByText('Đã gửi email báo cáo thử.')).toBeInTheDocument();

      const toggle = within(digest).getByRole('switch', { name: 'Nhận báo cáo qua email' });
      await user.click(toggle);
      expect(
        await within(digest).findByText('Kênh email hiện chưa khả dụng. Vui lòng thử lại sau.'),
      ).toBeInTheDocument();
      expect(toggle).not.toBeChecked();
    });

    it('scrolls to the card when opened from the #email-digest link', async () => {
      const scrollIntoView = vi.fn();
      // jsdom has no scrollIntoView.
      Element.prototype.scrollIntoView = scrollIntoView;
      try {
        stubApi(() => undefined);
        renderAt('/settings?tab=notifications#email-digest');
        await waitFor(() => expect(scrollIntoView).toHaveBeenCalled());
        expect(scrollIntoView.mock.contexts[0]).toHaveAttribute('id', 'email-digest');
      } finally {
        Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
      }
    });
  });
});
