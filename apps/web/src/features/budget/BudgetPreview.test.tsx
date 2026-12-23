import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/App';
import { SESSION_STORAGE_KEY } from '@/features/auth/return-to';
import { toLocalDateKey } from './daily-budget';

const MINH_SESSION = {
  id: 'preview-minh@example.com',
  email: 'minh@example.com',
  displayName: 'Minh',
};

const FOOD_CATEGORY_ID = '11111111-1111-4111-8111-111111111111';

interface MockConfig {
  enabled: boolean;
  totalAmount: string;
  startDate: string;
  days: number;
  includedCategoryIds: string[];
  updatedAt: string;
}

interface MockTransaction {
  type: 'EXPENSE';
  amount: string;
  transactionDate: string;
  category: { id: string; name: string; kind: string; icon: string | null; color: string | null };
}

function enabledConfig(overrides: Partial<MockConfig> = {}): MockConfig {
  return {
    enabled: true,
    totalAmount: '2000000.00',
    startDate: toLocalDateKey(),
    days: 30,
    includedCategoryIds: [FOOD_CATEGORY_ID],
    updatedAt: '2026-12-19T00:00:00.000Z',
    ...overrides,
  };
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Mocks `/categories`, `/daily-budget-config` and `/transactions` with an in-memory config. */
function setupBackend(
  options: { config?: MockConfig | null; transactions?: MockTransaction[] } = {},
) {
  let config: MockConfig | null = options.config ?? null;
  const transactions = options.transactions ?? [];

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();

    if (url.includes('/categories')) {
      return jsonResponse({
        data: [{ id: FOOD_CATEGORY_ID, name: 'Ăn uống', isArchived: false }],
      });
    }
    if (url.includes('/daily-budget-config') && method === 'GET') {
      return config ? jsonResponse(config) : new Response(null, { status: 200 });
    }
    if (url.includes('/daily-budget-config') && method === 'PATCH') {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        enabled: boolean;
        totalAmount: string;
        startDate: string;
        days: number;
        includedCategoryIds: string[];
      };
      config = {
        enabled: body.enabled,
        totalAmount: Number(body.totalAmount).toFixed(2),
        startDate: body.startDate,
        days: body.days,
        includedCategoryIds: body.includedCategoryIds,
        updatedAt: new Date().toISOString(),
      };
      return jsonResponse(config);
    }
    if (url.includes('/budgets?')) {
      return jsonResponse({ data: [], summary: null });
    }
    if (url.includes('/transactions')) {
      return jsonResponse({
        data: transactions,
        meta: { page: 1, pageSize: 100, total: transactions.length, totalPages: 1 },
      });
    }
    throw new Error(`Unexpected fetch to ${url}`);
  });

  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, getConfig: () => config };
}

function renderApp(initialPath = '/budgets') {
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(MINH_SESSION));
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <App />
    </MemoryRouter>,
  );
}

afterEach(() => {
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe('Daily budget feature visibility', () => {
  it('is disabled by default on /budgets and shows only the explanation plus enable control', async () => {
    setupBackend({ config: null });
    renderApp('/budgets?tab=daily');

    expect(screen.getByRole('heading', { level: 1, name: 'Ngân sách' })).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: 'Hạn mức chi tiêu mỗi ngày' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Đang tắt')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bật hạn mức chi tiêu' })).toBeInTheDocument();

    expect(
      screen.queryByRole('heading', { name: 'Thiết lập hạn mức chi tiêu' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Tóm tắt hạn mức ngày' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Lịch hạn mức chi tiêu' })).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('keeps the Dashboard widget hidden while the feature is off', async () => {
    const backend = setupBackend({ config: null });
    renderApp('/dashboard');

    await waitFor(() => expect(backend.fetchMock).toHaveBeenCalled());
    expect(
      screen.queryByRole('heading', { name: 'Hạn mức chi tiêu hôm nay' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Xem lịch ngân sách/ })).not.toBeInTheDocument();
  });

  it('navigates from the sidebar Ngân sách link to /budgets', async () => {
    setupBackend({ config: null });
    const user = userEvent.setup();
    renderApp('/dashboard');

    await user.click(screen.getByRole('link', { name: 'Ngân sách' }));

    expect(screen.getByRole('heading', { level: 1, name: 'Ngân sách' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ngân sách' })).toHaveAttribute('aria-current', 'page');
  });
});

describe('Daily budget enable and configuration flow', () => {
  it('enables the feature with defaults and persists it through the API', async () => {
    const backend = setupBackend({ config: null });
    const user = userEvent.setup();
    renderApp('/budgets?tab=daily');

    await user.click(await screen.findByRole('button', { name: 'Bật hạn mức chi tiêu' }));

    expect(
      await screen.findByRole('heading', { name: 'Thiết lập hạn mức chi tiêu' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Tóm tắt hạn mức ngày' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Lịch hạn mức chi tiêu' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Đã bật hạn mức chi tiêu mỗi ngày.');

    const summary = screen.getByRole('region', { name: 'Tóm tắt hạn mức ngày' });
    const todayCard = within(summary).getByRole('group', { name: 'Hạn mức hôm nay' });
    expect(within(todayCard).getByText('66.667đ')).toBeInTheDocument();
    expect(within(todayCard).getByText('Trung bình 66.666đ/ngày · 30 ngày')).toBeInTheDocument();

    expect(backend.getConfig()).toMatchObject({
      enabled: true,
      totalAmount: '2000000.00',
      days: 30,
      includedCategoryIds: [FOOD_CATEGORY_ID],
    });
  });

  it('saves 60.000đ over 2 days, shows 30.000đ/day, and rebalances the next day to 10.000đ after 50.000đ spending', async () => {
    const today = toLocalDateKey();
    const backend = setupBackend({
      config: null,
      transactions: [
        {
          type: 'EXPENSE',
          amount: '50000.00',
          transactionDate: today,
          category: {
            id: FOOD_CATEGORY_ID,
            name: 'Ăn uống',
            kind: 'EXPENSE',
            icon: null,
            color: null,
          },
        },
      ],
    });
    const user = userEvent.setup();
    renderApp('/budgets?tab=daily');

    await user.click(await screen.findByRole('button', { name: 'Bật hạn mức chi tiêu' }));
    await screen.findByRole('heading', { name: 'Thiết lập hạn mức chi tiêu' });

    const amountInput = screen.getByLabelText('Tổng ngân sách');
    await user.clear(amountInput);
    await user.type(amountInput, '60000');
    expect(amountInput).toHaveValue('60.000');

    fireEvent.change(screen.getByLabelText('Số ngày'), { target: { value: '2' } });
    expect(screen.getByLabelText('Số ngày')).toHaveValue(2);

    await user.click(screen.getByRole('button', { name: 'Lưu thiết lập' }));

    const summary = await screen.findByRole('region', { name: 'Tóm tắt hạn mức ngày' });
    await waitFor(() => {
      expect(
        within(within(summary).getByRole('group', { name: 'Đã chi hôm nay' })).getByText('50.000đ'),
      ).toBeInTheDocument();
    });

    expect(
      within(within(summary).getByRole('group', { name: 'Hạn mức hôm nay' })).getByText('30.000đ'),
    ).toBeInTheDocument();
    const tomorrowCard = within(summary).getByRole('group', { name: 'Ngày mai' });
    expect(within(tomorrowCard).getByText('10.000đ')).toBeInTheDocument();
    expect(within(tomorrowCard).getByText('Đã điều chỉnh từ 30.000đ')).toBeInTheDocument();

    const reminder = screen.getByRole('region', { name: 'Nhắc nhở hạn mức ngày' });
    expect(within(reminder).getByText('Hôm nay đã vượt hạn mức 20.000đ')).toBeInTheDocument();
    expect(within(reminder).getByText(/Ngày mai .* còn 10\.000đ\/ngày/)).toBeInTheDocument();

    const todayCell = document.querySelector(`[data-date="${today}"]`);
    expect(todayCell).not.toBeNull();
    expect(todayCell).toHaveAttribute('aria-label', expect.stringContaining('hạn mức 30.000đ'));
    expect(todayCell).toHaveAttribute('aria-label', expect.stringContaining('đã chi 50.000đ'));
    expect(todayCell).toHaveAttribute(
      'aria-label',
      expect.stringContaining('vượt hạn mức 20.000đ'),
    );

    expect(backend.getConfig()).toMatchObject({
      enabled: true,
      totalAmount: '60000.00',
      days: 2,
      startDate: today,
    });
  });

  it('turns the feature back off and hides the calendar and overview', async () => {
    const backend = setupBackend({ config: enabledConfig() });
    const user = userEvent.setup();
    renderApp('/budgets?tab=daily');

    expect(
      await screen.findByRole('region', { name: 'Lịch hạn mức chi tiêu' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('switch', { name: 'Bật hạn mức chi tiêu mỗi ngày' }));

    expect(
      await screen.findByRole('heading', { name: 'Hạn mức chi tiêu mỗi ngày' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Tóm tắt hạn mức ngày' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Lịch hạn mức chi tiêu' })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Đã tắt hạn mức chi tiêu mỗi ngày.');

    expect(backend.getConfig()?.enabled).toBe(false);
  });
});

describe('Dashboard daily-budget widget', () => {
  it('appears only when enabled and shows today/tomorrow allowances linked to /budgets', async () => {
    setupBackend({ config: enabledConfig({ totalAmount: '60000.00', days: 2 }) });
    renderApp('/dashboard');

    const widget = await screen.findByRole('region', { name: 'Hạn mức chi tiêu hôm nay' });
    expect(within(widget).getByText('Hạn mức hôm nay')).toBeInTheDocument();
    expect(within(widget).getByText('Đã chi hôm nay')).toBeInTheDocument();
    expect(widget).toHaveTextContent('30.000đ');
    const link = within(widget).getByRole('link', { name: /Xem lịch ngân sách/ });
    expect(link).toHaveAttribute('href', '/budgets?tab=daily');
  });

  it('shows the overspend warning when real spending exceeds today’s allowance', async () => {
    const today = toLocalDateKey();
    setupBackend({
      config: enabledConfig({ totalAmount: '60000.00', days: 2 }),
      transactions: [
        {
          type: 'EXPENSE',
          amount: '50000.00',
          transactionDate: today,
          category: {
            id: FOOD_CATEGORY_ID,
            name: 'Ăn uống',
            kind: 'EXPENSE',
            icon: null,
            color: null,
          },
        },
      ],
    });
    renderApp('/dashboard');

    const widget = await screen.findByRole('region', { name: 'Hạn mức chi tiêu hôm nay' });
    await waitFor(() => {
      expect(within(widget).getByText('Vượt hôm nay')).toBeInTheDocument();
    });
    expect(widget).toHaveTextContent('20.000đ');
    expect(widget).toHaveTextContent(/Ngày mai được điều chỉnh còn 10\.000đ\/ngày/);
  });
});
