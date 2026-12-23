import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActivityItemDto, ActivityListResponse } from '@finmate/contracts';
import { App } from '@/app/App';
import { SESSION_STORAGE_KEY } from '@/features/auth/return-to';

const SESSION = { id: 'preview-minh@example.com', email: 'minh@example.com', displayName: 'Minh' };

const TXN_ID = '11111111-1111-4111-8111-111111111111';
const GOAL_ID = '22222222-2222-4222-8222-222222222222';
const ACCOUNT_ID = '33333333-3333-4333-8333-333333333333';

function item(
  overrides: Partial<ActivityItemDto> & Pick<ActivityItemDto, 'id' | 'action' | 'entityType'>,
): ActivityItemDto {
  return {
    actor: { userId: 'u1', displayName: 'Minh' },
    entityId: null,
    summary: 'English audit text',
    metadata: null,
    createdAt: '2026-11-02T03:00:00.000Z',
    ...overrides,
  };
}

const PAGE_1: ActivityListResponse = {
  data: [
    item({ id: '45', action: 'transaction.created', entityType: 'transaction', entityId: TXN_ID }),
    item({
      id: '44',
      action: 'goal.contributed',
      entityType: 'savings_contribution',
      entityId: 'contribution-1',
      metadata: { goalId: GOAL_ID, transferId: 'tr-1' },
    }),
    item({ id: '43', action: 'account.deleted', entityType: 'account', entityId: ACCOUNT_ID }),
  ],
  pageInfo: { nextCursor: '43', hasMore: true },
};

const PAGE_2: ActivityListResponse = {
  data: [item({ id: '42', action: 'budget.created', entityType: 'budget', entityId: 'b-1' })],
  pageInfo: { nextCursor: null, hasMore: false },
};

const EMPTY: ActivityListResponse = { data: [], pageInfo: { nextCursor: null, hasMore: false } };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Stubs `fetch`; `respond` sees each `/activity` request's query string. */
function stubActivity(respond: (query: URLSearchParams, call: number) => Response) {
  const queries: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname !== '/api/v1/activity') return json({}, 200);
      queries.push(url.search);
      return respond(url.searchParams, queries.length);
    }),
  );
  return queries;
}

function renderApp(path: string) {
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(SESSION));
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

afterEach(() => {
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe('Activity page', () => {
  it('lists newest activity with Vietnamese labels, record links and cursor paging', async () => {
    const queries = stubActivity((query) => json(query.get('cursor') === '43' ? PAGE_2 : PAGE_1));
    const user = userEvent.setup();
    renderApp('/activity');

    expect(
      screen.getByRole('heading', { level: 1, name: 'Hoạt động gần đây' }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Thêm giao dịch' })).toHaveAttribute(
      'href',
      `/transactions/${TXN_ID}`,
    );
    expect(screen.getByRole('link', { name: 'Nạp tiền vào quỹ' })).toHaveAttribute(
      'href',
      `/savings/${GOAL_ID}`,
    );
    // A deleted account has no detail page left, so the row opens the module instead.
    expect(screen.getByRole('link', { name: 'Xoá tài khoản' })).toHaveAttribute(
      'href',
      '/accounts',
    );
    expect(screen.queryByText('English audit text')).not.toBeInTheDocument();
    expect(queries).toEqual(['']);

    await user.click(screen.getByRole('button', { name: 'Tải thêm' }));

    expect(await screen.findByRole('link', { name: 'Tạo ngân sách tháng' })).toHaveAttribute(
      'href',
      '/budgets',
    );
    expect(queries).toEqual(['', '?cursor=43']);
    expect(screen.getByRole('link', { name: 'Thêm giao dịch' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tải thêm' })).not.toBeInTheDocument();
  });

  it('filters by record type through the URL and clears an empty filter', async () => {
    const queries = stubActivity((query) =>
      json(query.get('entityType') === 'transaction' ? EMPTY : PAGE_2),
    );
    const user = userEvent.setup();
    renderApp('/activity?type=budget');

    expect(await screen.findByRole('link', { name: 'Tạo ngân sách tháng' })).toBeInTheDocument();
    const filter = screen.getByLabelText('Loại hoạt động');
    expect(filter).toHaveValue('budget');
    expect(queries).toEqual(['?entityType=budget']);

    await user.selectOptions(filter, 'transaction');

    expect(await screen.findByText('Không có hoạt động nào thuộc loại này')).toBeInTheDocument();
    // An empty filter is not a first run: no Milo, just the way back.
    expect(screen.queryByRole('img', { name: 'Milo đang ngủ' })).not.toBeInTheDocument();
    expect(queries).toContain('?entityType=transaction');

    await user.click(screen.getByRole('button', { name: 'Xem tất cả hoạt động' }));

    expect(await screen.findByRole('link', { name: 'Tạo ngân sách tháng' })).toBeInTheDocument();
    expect(screen.getByLabelText('Loại hoạt động')).toHaveValue('');
    expect(queries.at(-1)).toBe('');
  });

  it('shows the load error with a retry, then the empty feed', async () => {
    const queries = stubActivity((_query, call) =>
      call <= 2
        ? json(
            { error: { code: 'INTERNAL_ERROR', message: 'boom', details: null, requestId: 'r' } },
            500,
          )
        : json(EMPTY),
    );
    const user = userEvent.setup();
    renderApp('/activity');

    // One automatic retry for a server error, then the error panel.
    const retry = await screen.findByRole('button', { name: 'Thử lại' }, { timeout: 4000 });
    expect(screen.getByText('Không thể tải dữ liệu')).toBeInTheDocument();

    await user.click(retry);

    // First run: Milo explains the log and offers the first step.
    expect(await screen.findByText('Chưa có hoạt động nào')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Milo đang ngủ' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Thêm giao dịch đầu tiên' })).toHaveAttribute(
      'href',
      '/transactions?new=1',
    );
    expect(screen.getByRole('region', { name: 'Hướng dẫn nhanh' })).toHaveTextContent(
      'Nhật ký giúp bạn kiểm tra lại',
    );
    await waitFor(() => expect(queries).toHaveLength(3));
  });
});
