import { useState } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthContext, type AuthContextValue } from '@/features/auth/auth-context';
import { createQueryClient } from '@/lib/query-client';
import { NotificationBell } from './NotificationBell';

// Real-API mode: the bell reads GET /notifications instead of the demo list. The test
// setup file already imported the app with the preview flag, so re-evaluate src modules.
vi.hoisted(() => {
  vi.resetModules();
});
vi.mock('@/lib/runtime-mode', () => ({ USE_PREVIEW_STORES: false }));

const BUDGET_ID = '11111111-1111-4111-8111-111111111111';
const EVENT_ID = '22222222-2222-4222-8222-222222222222';

const NOTIFICATIONS = [
  {
    id: BUDGET_ID,
    type: 'BUDGET_EXCEEDED',
    title: 'Ngân sách tháng 12 đã vượt mức',
    body: 'Bạn đã chi vượt ngân sách tháng này.',
    miloMood: 'sad',
    linkPath: '/budgets?year=2026&month=12',
    createdAt: '2026-12-23T01:00:00.000Z',
  },
  {
    id: EVENT_ID,
    type: 'EVENT_REMINDER',
    title: 'Sự kiện sắp diễn ra',
    body: 'Một sự kiện của bạn bắt đầu vào ngày mai.',
    miloMood: 'love',
    linkPath: '/events/33333333-3333-4333-8333-333333333333',
    createdAt: '2026-12-22T01:00:00.000Z',
  },
];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** In-memory notifications API; returns the recorded `METHOD path` calls. */
function stubNotificationsApi(): string[] {
  const read = new Set<string>();
  const calls: string[] = [];
  const list = () => {
    const data = NOTIFICATIONS.map((item) => ({
      ...item,
      readAt: read.has(item.id) ? '2026-12-23T02:00:00.000Z' : null,
    }));
    return {
      data,
      meta: { page: 1, pageSize: 8, total: data.length, totalPages: 1 },
      unreadCount: data.filter((item) => item.readAt === null).length,
    };
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      const method = init?.method ?? 'GET';
      const path = url.pathname.replace('/api/v1', '');
      calls.push(`${method} ${path}${url.search}`);
      if (method === 'GET' && path === '/notifications') return json(list());
      const single = /^\/notifications\/([^/]+)\/read$/.exec(path);
      if (method === 'POST' && single?.[1]) {
        read.add(single[1]);
        return json(list().data.find((item) => item.id === single[1]));
      }
      if (method === 'POST' && path === '/notifications/read-all') {
        NOTIFICATIONS.forEach((item) => read.add(item.id));
        return json({ updated: 2 });
      }
      return new Response(null, { status: 404 });
    }),
  );
  return calls;
}

const auth: AuthContextValue = {
  user: {
    id: 'user-1',
    email: 'minh@example.com',
    displayName: 'Minh',
    timezone: 'Asia/Ho_Chi_Minh',
    locale: 'vi-VN',
    onboarded: true,
  },
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
  logoutAll: vi.fn(),
  completeOnboarding: vi.fn(),
  updateProfile: vi.fn(),
  changePassword: vi.fn(),
};

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

function Harness({ notify }: { notify: (message: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <NotificationBell
      notifications={[]}
      notify={notify}
      open={open}
      onToggle={() => setOpen((value) => !value)}
      onClose={() => setOpen(false)}
    />
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('NotificationBell (API mode)', () => {
  it('shows the server unread count, marks items read and opens their links', async () => {
    const calls = stubNotificationsApi();
    const notify = vi.fn();
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={createQueryClient()}>
        <AuthContext.Provider value={auth}>
          <MemoryRouter initialEntries={['/dashboard']}>
            <Harness notify={notify} />
            <LocationProbe />
          </MemoryRouter>
        </AuthContext.Provider>
      </QueryClientProvider>,
    );

    const bell = await screen.findByRole('button', { name: 'Thông báo, 2 chưa đọc' });
    expect(calls[0]).toBe('GET /notifications?pageSize=8');
    await user.click(bell);
    let popover = screen.getByRole('dialog', { name: 'Thông báo' });
    expect(within(popover).getByText('2 mới')).toBeInTheDocument();

    await user.click(
      within(popover).getByRole('button', { name: /^Chưa đọc\. Ngân sách tháng 12/ }),
    );
    expect(screen.queryByRole('dialog', { name: 'Thông báo' })).not.toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/budgets?year=2026&month=12');
    await waitFor(() => expect(calls).toContain(`POST /notifications/${BUDGET_ID}/read`));
    expect(
      await screen.findByRole('button', { name: 'Thông báo, 1 chưa đọc' }),
    ).toBeInTheDocument();

    await user.click(bell);
    popover = screen.getByRole('dialog', { name: 'Thông báo' });
    expect(
      within(popover).getByRole('button', { name: /^Ngân sách tháng 12/ }),
    ).toBeInTheDocument();
    await user.click(within(popover).getByRole('button', { name: 'Đánh dấu tất cả đã đọc' }));
    await waitFor(() =>
      expect(notify).toHaveBeenCalledWith('Đã đánh dấu tất cả thông báo là đã đọc.'),
    );
    expect(calls).toContain('POST /notifications/read-all');
    expect(
      await screen.findByRole('button', { name: 'Thông báo, 0 chưa đọc' }),
    ).toBeInTheDocument();
    expect(within(popover).getByRole('button', { name: 'Đánh dấu tất cả đã đọc' })).toBeDisabled();

    await user.click(within(popover).getByRole('button', { name: 'Cài đặt thông báo' }));
    expect(screen.getByTestId('location')).toHaveTextContent('/settings?tab=notifications');
  });
});
