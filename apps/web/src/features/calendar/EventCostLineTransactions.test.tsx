import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dateKeyInZone } from '@/features/dashboard/dashboard-api';
import { setAccessToken } from '@/lib/api-client';
import { CostLineTransactionActions } from './components/CostLineTransactionActions';
import type { EventCostLine } from './types';

const TZ = 'Asia/Ho_Chi_Minh';

const LINE: EventCostLine = {
  id: 'line-1',
  title: 'Vé xe',
  category: 'Di chuyển',
  categoryId: 'cat-1',
  plannedAmount: 500000,
  actualAmount: 0,
};

const LINKED_LINE: EventCostLine = {
  ...LINE,
  actualAmount: 450000,
  transaction: {
    id: 'tx-9',
    type: 'EXPENSE',
    amount: '450000.00',
    refundedAmount: '0.00',
    transactionDate: '2027-03-18',
    description: 'Vé xe Phương Trang',
    account: { id: 'acc-1', name: 'Vietcombank' },
  },
};

interface Call {
  method: string;
  path: string;
  search: URLSearchParams;
  body: unknown;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Routes the cost-line endpoints; `overrides` replaces the response for `METHOD path`. */
function stubApi(overrides: Record<string, () => Response> = {}) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      const method = init?.method ?? 'GET';
      const path = url.pathname.replace(/^\/api\/v1/, '');
      calls.push({
        method,
        path,
        search: url.searchParams,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      const override = overrides[`${method} ${path}`];
      if (override) return override();
      if (path === '/categories') {
        return json({
          data: [{ id: 'cat-1', kind: 'EXPENSE', name: 'Di chuyển', isArchived: false }],
        });
      }
      if (path === '/accounts') {
        return json({
          data: [
            {
              id: 'acc-1',
              name: 'Vietcombank',
              type: 'BANK',
              isArchived: false,
              balance: '2000000.00',
            },
            { id: 'acc-old', name: 'Ví cũ', type: 'CASH', isArchived: true },
          ],
        });
      }
      if (path === '/transactions') {
        return json({
          data: [
            {
              id: 'tx-1',
              type: 'EXPENSE',
              amount: '320000.00',
              transactionDate: '2027-03-17',
              description: 'Taxi sân bay',
              account: { id: 'acc-1', name: 'Vietcombank', type: 'BANK' },
              category: { id: 'cat-1', name: 'Di chuyển', kind: 'EXPENSE' },
              links: { eventId: null },
            },
            {
              id: 'tx-2',
              type: 'EXPENSE',
              amount: '150000.00',
              transactionDate: '2027-03-16',
              description: 'Ăn tối sinh nhật',
              account: { id: 'acc-1', name: 'Vietcombank', type: 'BANK' },
              category: { id: 'cat-2', name: 'Ăn uống', kind: 'EXPENSE' },
              links: { eventId: 'ev-other' },
            },
          ],
          meta: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
        });
      }
      if (method === 'POST' && path === '/event-expenses/line-1/create-transaction') {
        return json({ expenseLine: {}, transaction: { id: 'tx-new' } }, 201);
      }
      if (method === 'POST' && path === '/event-expenses/line-1/link-transaction') {
        return json({});
      }
      if (method === 'DELETE' && path === '/event-expenses/line-1/link') return json({});
      return json({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    }),
  );
  return calls;
}

function renderActions(line: EventCostLine) {
  const onDone = vi.fn();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <CostLineTransactionActions line={line} timeZone={TZ} onDone={onDone} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return onDone;
}

beforeEach(() => {
  setAccessToken('jwt-1');
});

afterEach(() => {
  vi.unstubAllGlobals();
  setAccessToken(null);
});

describe('Event cost line ↔ transaction actions', () => {
  it('records a new expense from the line defaults', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    const onDone = renderActions(LINE);

    expect(
      screen.getByRole('button', { name: 'Giải thích: ghi chi thực tế cho Vé xe' }),
    ).toHaveAccessibleDescription(/nên số dư không đổi/);
    await user.click(screen.getByRole('button', { name: 'Tạo giao dịch cho Vé xe' }));
    const dialog = screen.getByRole('dialog', { name: 'Tạo giao dịch cho khoản chi' });
    expect(within(dialog).getByLabelText('Mô tả')).toHaveValue('Vé xe');
    expect(within(dialog).getByLabelText('Số tiền')).toHaveAccessibleDescription(
      'Số tiền thật đã chi; điền sẵn bằng số dự kiến của khoản này.',
    );
    // Archived accounts are not offered.
    await within(dialog).findByRole('option', { name: 'Vietcombank' });
    expect(within(dialog).queryByRole('option', { name: 'Ví cũ' })).toBeNull();
    expect(within(dialog).getByLabelText('Danh mục')).toHaveValue('cat-1');

    await user.selectOptions(within(dialog).getByLabelText('Tài khoản'), 'acc-1');
    const afterSave = within(dialog).getByText('Sau khi lưu').closest('[data-slot="alert-banner"]');
    expect(afterSave).toHaveTextContent(
      'Chi phí thực tế của “Vé xe”: 500.000đ (dự kiến 500.000đ).',
    );
    expect(afterSave).toHaveTextContent('Số dư “Vietcombank”: 2.000.000đ → 1.500.000đ.');
    await user.click(within(dialog).getByRole('button', { name: 'Ghi giao dịch' }));

    await waitFor(() =>
      expect(onDone).toHaveBeenCalledWith('Đã ghi giao dịch 500.000đ cho “Vé xe”.'),
    );
    expect(calls.find((call) => call.method === 'POST')).toEqual(
      expect.objectContaining({
        path: '/event-expenses/line-1/create-transaction',
        body: {
          amount: '500000.00',
          transactionDate: dateKeyInZone(new Date(), TZ),
          accountId: 'acc-1',
          categoryId: 'cat-1',
          description: 'Vé xe',
        },
      }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('links an existing expense picked from recent EXPENSE transactions', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    const onDone = renderActions(LINE);

    await user.click(screen.getByRole('button', { name: 'Liên kết giao dịch có sẵn cho Vé xe' }));
    const dialog = screen.getByRole('dialog', { name: 'Liên kết giao dịch có sẵn' });
    await within(dialog).findByText('Taxi sân bay');
    const listCall = calls.find((call) => call.path === '/transactions');
    expect(listCall?.search.get('type')).toBe('EXPENSE');
    // A transaction already attached to another event cannot be picked.
    expect(within(dialog).getByText('Đã gắn sự kiện')).toBeInTheDocument();
    expect(
      within(dialog).queryByRole('button', { name: 'Liên kết giao dịch Ăn tối sinh nhật' }),
    ).toBeNull();

    await user.click(
      within(dialog).getByRole('button', { name: 'Liên kết giao dịch Taxi sân bay' }),
    );

    await waitFor(() =>
      expect(onDone).toHaveBeenCalledWith('Đã liên kết “Taxi sân bay” với khoản chi “Vé xe”.'),
    );
    expect(calls).toContainEqual(
      expect.objectContaining({
        method: 'POST',
        path: '/event-expenses/line-1/link-transaction',
        body: { transactionId: 'tx-1' },
      }),
    );
  });

  it('shows a linked transaction and unlinks only after confirmation', async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    const onDone = renderActions(LINKED_LINE);

    expect(screen.getByRole('link', { name: 'Vé xe Phương Trang' })).toHaveAttribute(
      'href',
      '/transactions/tx-9',
    );
    await user.click(screen.getByRole('button', { name: 'Bỏ liên kết giao dịch của Vé xe' }));
    const dialog = screen.getByRole('dialog', { name: 'Bỏ liên kết giao dịch?' });
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false);

    await user.click(within(dialog).getByRole('button', { name: 'Bỏ liên kết' }));

    await waitFor(() =>
      expect(onDone).toHaveBeenCalledWith('Đã bỏ liên kết giao dịch khỏi “Vé xe”.'),
    );
    expect(calls).toContainEqual(
      expect.objectContaining({ method: 'DELETE', path: '/event-expenses/line-1/link' }),
    );
  });

  it('keeps the picker open with the API error inline when linking fails', async () => {
    const user = userEvent.setup();
    stubApi({
      'POST /event-expenses/line-1/link-transaction': () =>
        json({ error: { code: 'TRANSACTION_ALREADY_LINKED', message: 'Already linked.' } }, 409),
    });
    const onDone = renderActions(LINE);

    await user.click(screen.getByRole('button', { name: 'Liên kết giao dịch có sẵn cho Vé xe' }));
    const dialog = screen.getByRole('dialog', { name: 'Liên kết giao dịch có sẵn' });
    await user.click(
      await within(dialog).findByRole('button', { name: 'Liên kết giao dịch Taxi sân bay' }),
    );

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Giao dịch đã được liên kết với một khoản chi khác.',
    );
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Liên kết giao dịch có sẵn' })).toBeInTheDocument();
  });
});
