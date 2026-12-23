import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAccessToken } from '@/lib/api-client';
import { MarkPurchasedDialog } from './components/MarkPurchasedDialog';
import type { ShoppingItem } from './types';

// The "Xem trước" block only exists against the real API (preview stores write no ledger
// expense). The setup file already imported src modules with the preview flag: re-evaluate them.
vi.hoisted(() => {
  vi.resetModules();
});
vi.mock('@/lib/runtime-mode', () => ({ USE_PREVIEW_STORES: false }));

const ITEM: ShoppingItem = {
  id: 'item-1',
  name: 'Nồi chiên không dầu',
  estimatedPrice: 2_500_000,
  actualPrice: null,
  plannedDate: null,
  priority: 'MEDIUM',
  eventId: null,
  savingsGoalId: null,
  status: 'PLANNED',
  purchasedAt: null,
  createdAt: '2026-12-01T09:00:00.000Z',
};

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  setAccessToken('jwt-1');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input), 'http://localhost').pathname.replace(/^\/api\/v1/, '');
      if (path === '/accounts') {
        return json({
          data: [{ id: 'acc-1', name: 'Vietcombank', balance: '12000000.00', isArchived: false }],
        });
      }
      if (path === '/categories') {
        return json({
          data: [
            { id: 'cat-1', kind: 'EXPENSE', name: 'Mua sắm', isArchived: false },
            { id: 'cat-2', kind: 'EXPENSE', name: 'Ăn uống', isArchived: false },
          ],
        });
      }
      if (path === '/budgets') {
        return json({
          data: [
            {
              id: 'budget-1',
              items: [
                {
                  id: 'line-1',
                  category: { id: 'cat-1', name: 'Mua sắm' },
                  plannedAmount: '6000000.00',
                  actualAmount: '3000000.00',
                },
              ],
            },
          ],
          summary: null,
        });
      }
      return new Response(null, { status: 404 });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  setAccessToken(null);
});

describe('MarkPurchasedDialog (API mode)', () => {
  it('explains each field and previews the expense, balance and budget impact', async () => {
    const user = userEvent.setup();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <MarkPurchasedDialog item={ITEM} onClose={vi.fn()} onSubmit={vi.fn()} />
      </QueryClientProvider>,
    );

    await screen.findByRole('option', { name: 'Vietcombank' });
    const price = screen.getByLabelText(/Giá thực tế/);
    expect(price).toHaveAccessibleDescription(
      'Số tiền bạn đã thực trả, kể cả khi khác giá dự kiến.',
    );
    expect(screen.getByLabelText('Ngày mua')).toHaveAccessibleDescription(
      'Khoản chi được tính vào ngân sách và báo cáo của tháng có ngày này.',
    );
    expect(screen.queryByText('Xem trước')).not.toBeInTheDocument();

    await user.type(price, '2000000');
    const preview = (await screen.findByText('Xem trước')).closest('[data-slot="alert-banner"]');
    expect(preview).toHaveTextContent(
      'Ghi 1 khoản chi 2.000.000đ từ “Vietcombank”, danh mục “Mua sắm”',
    );
    expect(preview).toHaveTextContent('Số dư “Vietcombank”: 12.000.000đ → 10.000.000đ.');
    expect(
      await screen.findByText(/đã chi 5\.000\.000đ \/ 6\.000\.000đ \(83,3%\) — còn 1\.000\.000đ\./),
    ).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Danh mục chi'), 'cat-2');
    expect(preview).toHaveTextContent('chưa có ngân sách cho danh mục “Ăn uống”.');
  });
});
