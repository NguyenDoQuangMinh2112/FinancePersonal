import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/App';
import { SESSION_STORAGE_KEY } from '@/features/auth/return-to';
import { AnnualGoalCard } from './components/AnnualGoalCard';
import { CategoryDonutCard } from './components/CategoryDonutCard';
import { GETTING_STARTED_STORAGE_KEY, GettingStartedCard } from './components/GettingStartedCard';
import { ShoppingPlanCard } from './components/ShoppingPlanCard';
import { UpcomingEventsCard } from './components/UpcomingEventsCard';

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Minimal API for the checklist: counts are what the steps are ticked from. */
function stubChecklistApi({
  accounts,
  transactions,
  savingsGoals,
}: {
  accounts: number;
  transactions: number;
  savingsGoals: number;
}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const { pathname } = new URL(String(input), 'http://localhost');
    if (pathname.endsWith('/accounts')) {
      return json({
        data: Array.from({ length: accounts }, (_, index) => ({
          id: `a${index}`,
          isArchived: false,
        })),
      });
    }
    if (pathname.endsWith('/transactions')) {
      return json({ data: [], meta: { page: 1, pageSize: 1, total: transactions, totalPages: 1 } });
    }
    if (pathname.endsWith('/savings-goals')) {
      return json({
        data: Array.from({ length: savingsGoals }, (_, index) => ({ id: `s${index}` })),
      });
    }
    throw new Error(`Unexpected fetch to ${pathname}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderChecklist(hasBudget: boolean) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <GettingStartedCard hasBudget={hasBudget} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe('Dashboard guidance', () => {
  it('explains the page and how each KPI is computed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes('/categories')
          ? json({ data: [] })
          : new Response(null, { status: 200 }),
      ),
    );
    window.localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        id: 'preview-minh@example.com',
        email: 'minh@example.com',
        displayName: 'Minh',
      }),
    );
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <App />
      </MemoryRouter>,
    );

    const guide = screen.getByRole('region', { name: 'Hướng dẫn nhanh' });
    expect(guide).toHaveTextContent('Bức tranh tài chính tháng này của bạn');
    await user.click(within(guide).getByRole('button', { name: 'Xem cách dùng' }));
    expect(within(guide).getByText(/Tiết kiệm = Thu nhập − Chi tiêu/)).toBeVisible();

    const kpis = screen.getByRole('region', { name: 'Tóm tắt tài chính tháng này' });
    expect(
      within(kpis).getByRole('button', { name: 'Giải thích: Tiết kiệm' }),
    ).toHaveAccessibleDescription(/Thu nhập − Chi tiêu của tháng này/);
    expect(
      within(kpis).getByRole('button', { name: 'Giải thích: Ngân sách còn lại' }),
    ).toHaveAccessibleDescription(/trừ số đã chi ở các danh mục có trong ngân sách/);
    // The (i) sits outside the card link, so the link keeps its own name and target.
    expect(within(kpis).getByRole('link', { name: /Tiết kiệm/ })).toHaveAttribute(
      'href',
      '/financial',
    );
  });
});

describe('GettingStartedCard', () => {
  it('ticks steps from real data and links each open step to where it is done', async () => {
    stubChecklistApi({ accounts: 1, transactions: 0, savingsGoals: 0 });
    renderChecklist(false);

    const card = await screen.findByRole('region', { name: 'Bắt đầu từ đâu?' });
    expect(within(card).getByText('Đã xong 1/4 bước')).toBeInTheDocument();
    expect(within(card).getByText('1. Thêm tài khoản')).toBeInTheDocument();
    expect(within(card).getByText('Đã xong')).toBeInTheDocument();
    expect(within(card).queryByRole('link', { name: /Thêm tài khoản/ })).not.toBeInTheDocument();
    expect(within(card).getByRole('link', { name: '2. Ghi giao dịch đầu tiên' })).toHaveAttribute(
      'href',
      '/transactions?new=1',
    );
    expect(within(card).getByRole('link', { name: '3. Tạo ngân sách' })).toHaveAttribute(
      'href',
      '/budgets',
    );
    expect(within(card).getByRole('link', { name: '4. Tạo quỹ tiết kiệm' })).toHaveAttribute(
      'href',
      '/savings',
    );
  });

  it('stays hidden once dismissed, without loading anything again', async () => {
    const fetchMock = stubChecklistApi({ accounts: 0, transactions: 0, savingsGoals: 0 });
    const user = userEvent.setup();
    const { unmount } = renderChecklist(false);

    const card = await screen.findByRole('region', { name: 'Bắt đầu từ đâu?' });
    await user.click(within(card).getByRole('button', { name: 'Ẩn gợi ý bắt đầu' }));
    expect(screen.queryByRole('region', { name: 'Bắt đầu từ đâu?' })).not.toBeInTheDocument();
    expect(window.localStorage.getItem(GETTING_STARTED_STORAGE_KEY)).toBe('hidden');
    unmount();

    fetchMock.mockClear();
    renderChecklist(false);
    expect(screen.queryByRole('region', { name: 'Bắt đầu từ đâu?' })).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('hides for good when every step is done', async () => {
    const fetchMock = stubChecklistApi({ accounts: 2, transactions: 5, savingsGoals: 1 });
    renderChecklist(true);

    await waitFor(() =>
      expect(window.localStorage.getItem(GETTING_STARTED_STORAGE_KEY)).toBe('hidden'),
    );
    expect(fetchMock).toHaveBeenCalled();
    expect(screen.queryByRole('region', { name: 'Bắt đầu từ đâu?' })).not.toBeInTheDocument();
  });
});

describe('Dashboard empty states', () => {
  it('tells a new user what to do next on each empty card', () => {
    render(
      <MemoryRouter>
        <CategoryDonutCard categories={{ total: 0, periodLabel: 'Tháng này', items: [] }} />
        <UpcomingEventsCard events={[]} onViewAll={() => undefined} />
        <ShoppingPlanCard items={[]} onViewAll={() => undefined} />
        <AnnualGoalCard
          goal={{
            year: 2027,
            saved: 0,
            target: 0,
            progressPct: 0,
            monthsLeft: 9,
            averageMonthly: 0,
            statusTitle: 'Chưa đặt mục tiêu tiết kiệm năm',
            statusNote: '',
          }}
          onViewDetail={() => undefined}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('Chưa có khoản chi nào trong tháng này.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ghi giao dịch' })).toHaveAttribute(
      'href',
      '/transactions?new=1',
    );
    expect(screen.getByRole('link', { name: 'Thêm sự kiện' })).toHaveAttribute(
      'href',
      '/calendar?new=1',
    );
    expect(screen.getByRole('link', { name: 'Thêm món cần mua' })).toHaveAttribute(
      'href',
      '/shopping?new=1',
    );
    expect(screen.getByRole('link', { name: 'Đặt mục tiêu năm' })).toHaveAttribute(
      'href',
      '/goals?year=2027',
    );
    expect(screen.queryByText(/tháng để hoàn thành mục tiêu/)).not.toBeInTheDocument();
  });
});
