import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/App';
import { SESSION_STORAGE_KEY } from '@/features/auth/return-to';

const MINH_SESSION = {
  id: 'preview-minh@example.com',
  email: 'minh@example.com',
  displayName: 'Minh',
};

const ACCOUNT_ID = '33333333-3333-4333-8333-333333333333';
const CATEGORY_ID = '44444444-4444-4444-8444-444444444444';
const TXN_ID = '55555555-5555-4555-8555-555555555555';
const REFUND_ID = '66666666-6666-4666-8666-666666666666';
const STAMP = '2026-12-20T03:00:00.000Z';

const account = {
  id: ACCOUNT_ID,
  name: 'Ví Momo',
  type: 'E_WALLET',
  openingBalance: '0.00',
  currency: 'VND',
  balance: '100000.00',
  color: null,
  icon: null,
  notes: null,
  isArchived: false,
  archivedAt: null,
  createdAt: STAMP,
  updatedAt: STAMP,
};

const category = {
  id: CATEGORY_ID,
  kind: 'EXPENSE',
  name: 'Ăn uống',
  icon: '🍜',
  color: null,
  isSystem: true,
  isArchived: false,
  sortOrder: 1,
  createdAt: STAMP,
  updatedAt: STAMP,
};

const listItem = {
  id: TXN_ID,
  type: 'EXPENSE',
  amount: '450000.00',
  currency: 'VND',
  transactionDate: '2026-12-20',
  description: 'Ăn lẩu cuối tuần',
  account: { id: ACCOUNT_ID, name: 'Ví Momo', type: 'E_WALLET' },
  category: { id: CATEGORY_ID, name: 'Ăn uống', kind: 'EXPENSE', icon: '🍜', color: null },
  refundedAmount: '50000.00',
  remainingRefundable: '400000.00',
  attachmentsCount: 0,
  createdBy: { userId: 'user-1', displayName: 'Minh' },
  createdAt: STAMP,
  updatedAt: STAMP,
  links: {
    originalTransactionId: null,
    recurringRuleId: null,
    eventId: null,
    shoppingItemId: null,
  },
};

const detail = {
  ...listItem,
  notes: 'Đi cùng nhóm bạn',
  account: { ...listItem.account, isArchived: false },
  refunds: [
    {
      id: REFUND_ID,
      amount: '50000.00',
      transactionDate: '2026-12-21',
      description: 'Hoàn tiền voucher',
      createdAt: STAMP,
    },
  ],
  attachments: [],
  links: {
    originalTransaction: null,
    recurring: null,
    event: null,
    shoppingItem: null,
    assistantCapture: null,
  },
  deletedAt: null,
};

const ONE_PAGE = { page: 1, pageSize: 20, total: 1, totalPages: 1 };

interface ApiCall {
  method: string;
  url: URL;
  body: unknown;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Routes stubbed API calls: `route` handles the test's endpoints, lookups get fixtures, the rest an empty 200. */
function stubApi(route: (call: ApiCall) => Response | undefined): ApiCall[] {
  const calls: ApiCall[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const call: ApiCall = {
        method: init?.method ?? 'GET',
        url: new URL(String(input), 'http://localhost'),
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      };
      calls.push(call);
      const routed = route(call);
      if (routed) return routed;
      if (call.url.pathname.endsWith('/categories')) return json({ data: [category] });
      if (call.url.pathname.endsWith('/accounts')) return json({ data: [account] });
      return new Response(null, { status: 200 });
    }),
  );
  return calls;
}

const isList = (call: ApiCall) =>
  call.method === 'GET' && call.url.pathname.endsWith('/transactions');

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

function renderAt(path: string) {
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(MINH_SESSION));
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
}

afterEach(() => {
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe('TransactionsPage', () => {
  it('applies the account deep link and writes filter changes to the URL', async () => {
    const calls = stubApi((call) =>
      isList(call) ? json({ data: [listItem], meta: ONE_PAGE }) : undefined,
    );
    const user = userEvent.setup();
    renderAt(`/transactions?accountId=${ACCOUNT_ID}&period=all`);

    const row = await screen.findByRole('link', { name: /Ăn lẩu cuối tuần/ });
    expect(row).toHaveAttribute('href', `/transactions/${TXN_ID}`);
    expect(within(row).getByText('-450.000đ')).toBeInTheDocument();
    expect(screen.getByText('Hiển thị 1–1 trên 1')).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Bỏ lọc Tài khoản: Ví Momo' }),
    ).toBeInTheDocument();
    const firstList = calls.find(isList);
    expect(firstList?.url.searchParams.get('accountId')).toBe(ACCOUNT_ID);
    expect(firstList?.url.searchParams.has('from')).toBe(false);

    await user.selectOptions(screen.getByLabelText('Loại'), 'EXPENSE');

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(
        `/transactions?accountId=${ACCOUNT_ID}&period=all&type=EXPENSE`,
      ),
    );
    await waitFor(() =>
      expect(
        calls.some((call) => isList(call) && call.url.searchParams.get('type') === 'EXPENSE'),
      ).toBe(true),
    );
    expect(screen.getByRole('button', { name: 'Bỏ lọc Loại: Chi tiêu' })).toBeInTheDocument();
  });

  it('opens the extra filters on demand and keeps them open while one is in use', async () => {
    stubApi((call) => (isList(call) ? json({ data: [listItem], meta: ONE_PAGE }) : undefined));
    const user = userEvent.setup();
    renderAt('/transactions');

    const toggle = await screen.findByRole('button', { name: 'Bộ lọc' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await user.selectOptions(screen.getByLabelText('Loại'), 'EXPENSE');
    await waitFor(() => expect(toggle).toHaveAttribute('aria-expanded', 'true'));
    expect(toggle).toBeDisabled();
  });

  it('shows the first-run empty state when nothing was ever recorded', async () => {
    stubApi((call) =>
      isList(call)
        ? json({ data: [], meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 } })
        : undefined,
    );
    renderAt('/transactions');

    expect(
      await screen.findByRole('button', { name: 'Thêm giao dịch đầu tiên' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Không có giao dịch phù hợp với bộ lọc')).not.toBeInTheDocument();
  });

  it('asks before saving a transaction that would overdraw the account', async () => {
    const calls = stubApi((call) => {
      if (call.method === 'POST' && call.url.pathname.endsWith('/transactions')) {
        return call.url.searchParams.get('dryRun') === 'true'
          ? json({
              valid: true,
              warnings: [
                {
                  code: 'ACCOUNT_NEGATIVE',
                  message: 'Account balance would become negative',
                  projectedBalance: '-150000.00',
                },
              ],
              projectedAccountBalance: '-150000.00',
            })
          : json({ ...detail, id: REFUND_ID, refunds: [] }, 201);
      }
      return isList(call) ? json({ data: [listItem], meta: ONE_PAGE }) : undefined;
    });
    const user = userEvent.setup();
    renderAt('/transactions');
    await screen.findByRole('link', { name: /Ăn lẩu cuối tuần/ });

    await user.click(screen.getByRole('button', { name: 'Thêm giao dịch' }));
    const dialog = await screen.findByRole('dialog', { name: 'Thêm giao dịch' });
    await user.type(within(dialog).getByLabelText(/^Số tiền/), '250000');
    await waitFor(() =>
      expect(within(dialog).getByRole('option', { name: 'Ví Momo' })).toBeInTheDocument(),
    );
    await user.selectOptions(within(dialog).getByLabelText(/^Danh mục/), CATEGORY_ID);
    await user.selectOptions(within(dialog).getByLabelText(/^Tài khoản/), ACCOUNT_ID);
    await user.type(within(dialog).getByLabelText(/^Mô tả/), 'Mua sách');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu giao dịch' }));

    expect(await within(dialog).findByText('Số dư tài khoản sẽ bị âm')).toBeInTheDocument();
    expect(within(dialog).getByText('-150.000đ')).toBeInTheDocument();
    expect(calls.filter((call) => call.method === 'POST')).toHaveLength(1);

    await user.click(within(dialog).getByRole('button', { name: 'Vẫn lưu' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const posts = calls.filter((call) => call.method === 'POST');
    expect(posts).toHaveLength(2);
    expect(posts[1]?.url.searchParams.has('dryRun')).toBe(false);
    expect(posts[1]?.body).toMatchObject({
      type: 'EXPENSE',
      amount: '250000.00',
      categoryId: CATEGORY_ID,
      accountId: ACCOUNT_ID,
      description: 'Mua sách',
      notes: null,
    });
    expect(await screen.findByText('Đã thêm giao dịch.')).toBeInTheDocument();
  });

  it('explains the page and each field, and previews the account balance after saving', async () => {
    stubApi((call) => (isList(call) ? json({ data: [listItem], meta: ONE_PAGE }) : undefined));
    const user = userEvent.setup();
    renderAt('/transactions');
    await screen.findByRole('link', { name: /Ăn lẩu cuối tuần/ });
    expect(screen.getByRole('region', { name: 'Hướng dẫn nhanh' })).toHaveTextContent(
      'Nơi ghi mọi khoản tiền vào (thu nhập) và tiền ra (chi tiêu).',
    );

    await user.click(screen.getByRole('button', { name: 'Thêm giao dịch' }));
    const dialog = await screen.findByRole('dialog', { name: 'Thêm giao dịch' });
    const amount = within(dialog).getByLabelText(/^Số tiền/);
    expect(amount).toHaveAccessibleDescription(
      'Luôn nhập số dương; loại giao dịch quyết định tiền vào hay ra.',
    );
    expect(
      within(dialog).getByRole('group', { name: 'Loại giao dịch' }),
    ).toHaveAccessibleDescription(/Thu nhập là tiền vào/);
    await waitFor(() =>
      expect(within(dialog).getByRole('option', { name: 'Ví Momo' })).toBeInTheDocument(),
    );
    expect(within(dialog).queryByText('Sau khi lưu')).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Thu nhập' }));
    await user.type(amount, '250000');
    await user.selectOptions(within(dialog).getByLabelText(/^Tài khoản/), ACCOUNT_ID);

    const preview = within(dialog).getByText('Sau khi lưu').parentElement;
    expect(preview).toHaveTextContent('Số dư Ví Momo sẽ là 350.000đ (hiện có 100.000đ).');
    expect(preview).toHaveTextContent(
      /Khoản thu được cộng vào thu nhập tháng \d{2}\/\d{4} trong Báo cáo và Dashboard\./,
    );
  });
});

describe('TransactionDetailPage', () => {
  it('shows the transaction with its refunds and records a new refund', async () => {
    const calls = stubApi((call) => {
      if (call.method === 'POST' && call.url.pathname.endsWith(`/transactions/${TXN_ID}/refunds`)) {
        return json(
          {
            refund: { id: 'refund-2' },
            original: {
              id: TXN_ID,
              amount: '450000.00',
              refundedAmount: '450000.00',
              remainingRefundable: '0.00',
            },
          },
          201,
        );
      }
      return call.method === 'GET' && call.url.pathname.endsWith(`/transactions/${TXN_ID}`)
        ? json(detail)
        : undefined;
    });
    const user = userEvent.setup();
    renderAt(`/transactions/${TXN_ID}`);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ăn lẩu cuối tuần' }),
    ).toBeInTheDocument();
    expect(screen.getByText('-450.000đ')).toBeInTheDocument();
    expect(screen.getByText('Đi cùng nhóm bạn')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ví Momo' })).toHaveAttribute(
      'href',
      `/accounts/${ACCOUNT_ID}`,
    );
    expect(screen.getByRole('link', { name: /Hoàn tiền voucher/ })).toHaveAttribute(
      'href',
      `/transactions/${REFUND_ID}`,
    );

    await user.click(screen.getByRole('button', { name: 'Thêm hoàn tiền' }));
    const dialog = await screen.findByRole('dialog', { name: 'Thêm hoàn tiền' });
    await user.click(within(dialog).getByRole('button', { name: 'Dùng số còn lại 400.000đ' }));
    await user.click(within(dialog).getByRole('button', { name: 'Lưu hoàn tiền' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const refundPost = calls.find((call) => call.method === 'POST');
    expect(refundPost?.url.pathname).toMatch(new RegExp(`/transactions/${TXN_ID}/refunds$`));
    expect(refundPost?.body).toMatchObject({
      amount: '400000.00',
      description: 'Hoàn tiền: Ăn lẩu cuối tuần',
    });
    expect(await screen.findByText('Đã thêm khoản hoàn tiền.')).toBeInTheDocument();
  });

  it('keeps type and account fixed when editing and previews only the amount difference', async () => {
    stubApi((call) =>
      call.method === 'GET' && call.url.pathname.endsWith(`/transactions/${TXN_ID}`)
        ? json(detail)
        : undefined,
    );
    const user = userEvent.setup();
    renderAt(`/transactions/${TXN_ID}`);

    await user.click(await screen.findByRole('button', { name: 'Sửa' }));
    const dialog = await screen.findByRole('dialog', { name: 'Sửa giao dịch' });
    expect(within(dialog).getByRole('button', { name: 'Chi tiêu' })).toBeDisabled();
    const account = within(dialog).getByLabelText(/^Tài khoản/);
    expect(account).toBeDisabled();
    expect(account).toHaveAccessibleDescription('Tạo lại để đổi tài khoản hoặc loại giao dịch.');
    expect(within(dialog).getByLabelText(/^Danh mục/)).toHaveAccessibleDescription(
      'Đã hoàn 50.000đ nên không thể đổi danh mục.',
    );

    const amount = within(dialog).getByLabelText(/^Số tiền/);
    await user.clear(amount);
    await user.type(amount, '500000');
    expect(await within(dialog).findByText(/Số dư Ví Momo sẽ là/)).toHaveTextContent(
      'Số dư Ví Momo sẽ là 50.000đ (hiện có 100.000đ).',
    );
  });

  it('blocks deleting an expense that already has refunds', async () => {
    stubApi((call) =>
      call.method === 'GET' && call.url.pathname.endsWith(`/transactions/${TXN_ID}`)
        ? json(detail)
        : undefined,
    );
    const user = userEvent.setup();
    renderAt(`/transactions/${TXN_ID}`);

    await user.click(await screen.findByRole('button', { name: 'Xoá' }));
    const dialog = await screen.findByRole('dialog', { name: 'Xoá giao dịch?' });

    expect(within(dialog).getByText('Chưa thể xoá giao dịch này')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Xoá giao dịch' })).toBeDisabled();
  });

  it('shows "Không tìm thấy giao dịch" for a missing transaction', async () => {
    stubApi((call) =>
      call.url.pathname.endsWith(`/transactions/${TXN_ID}`)
        ? json(
            {
              error: {
                code: 'NOT_FOUND',
                message: 'Transaction not found',
                details: {},
                requestId: 'req-1',
              },
            },
            404,
          )
        : undefined,
    );
    renderAt(`/transactions/${TXN_ID}`);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Không tìm thấy giao dịch' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Về danh sách giao dịch' })).toHaveAttribute(
      'href',
      '/transactions',
    );
  });

  it('treats a malformed id as not found without calling the API', async () => {
    const calls = stubApi(() => undefined);
    renderAt('/transactions/khong-hop-le');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Không tìm thấy giao dịch' }),
    ).toBeInTheDocument();
    expect(calls.some((call) => call.url.pathname.includes('/transactions/'))).toBe(false);
  });
});
