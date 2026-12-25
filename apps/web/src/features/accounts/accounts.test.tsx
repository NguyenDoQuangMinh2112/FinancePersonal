import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AccountActivityItemDto, AccountDetailDto, AccountDto } from '@finmate/contracts';
import { App } from '@/app/App';
import { SESSION_STORAGE_KEY } from '@/features/auth/return-to';
import { todayDateKey } from '@/features/transactions/format';

const SESSION = { id: 'preview-minh@example.com', email: 'minh@example.com', displayName: 'Minh' };

const CASH_ID = '11111111-1111-4111-8111-111111111111';
const BANK_ID = '22222222-2222-4222-8222-222222222222';
const OLD_ID = '33333333-3333-4333-8333-333333333333';
const TRANSFER_ID = '44444444-4444-4444-8444-444444444444';
const TXN_ID = '55555555-5555-4555-8555-555555555555';
const SALARY_ID = '66666666-6666-4666-8666-666666666666';

function account(
  overrides: Partial<AccountDto> & Pick<AccountDto, 'id' | 'name' | 'type' | 'balance'>,
): AccountDto {
  return {
    openingBalance: '0.00',
    currency: 'VND',
    color: null,
    icon: null,
    notes: null,
    isArchived: false,
    archivedAt: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

const CASH = account({ id: CASH_ID, name: 'Ví tiền mặt', type: 'CASH', balance: '1250000.00' });
const BANK = account({ id: BANK_ID, name: 'Vietcombank', type: 'BANK', balance: '15000000.00' });
const OLD = account({
  id: OLD_ID,
  name: 'Ví cũ',
  type: 'E_WALLET',
  balance: '0.00',
  isArchived: true,
});
const LIST = {
  data: [CASH, BANK, OLD],
  summary: { totalBalance: '16250000.00', liquidBalance: '16250000.00' },
};

const DETAIL: AccountDetailDto = {
  ...BANK,
  composition: {
    openingBalance: '10000000.00',
    income: '8000000.00',
    refunds: '0.00',
    expenses: '2000000.00',
    transfersIn: '0.00',
    transfersOut: '1000000.00',
    currentBalance: '15000000.00',
  },
  activityCount: 27,
};

function activityItem(
  overrides: Partial<AccountActivityItemDto> &
    Pick<AccountActivityItemDto, 'id' | 'kind' | 'description'>,
): AccountActivityItemDto {
  return {
    businessDate: '2026-12-20',
    subtype: 'EXPENSE',
    amount: '250000.00',
    direction: 'OUT',
    category: null,
    transfer: null,
    counterpartyAccount: null,
    counterpartyName: null,
    runningBalance: '15000000.00',
    createdAt: '2026-12-20T03:00:00.000Z',
    ...overrides,
  };
}

const ACTIVITY_PAGE_1 = {
  data: [
    activityItem({
      id: TXN_ID,
      kind: 'TRANSACTION',
      description: 'Ăn trưa',
      category: { id: 'cat-food', name: 'Ăn uống', icon: null, color: null },
    }),
    activityItem({
      id: TRANSFER_ID,
      kind: 'TRANSFER',
      subtype: 'GENERAL',
      description: 'Rút tiền mặt',
      amount: '1000000.00',
      businessDate: '2026-12-18',
      counterpartyAccount: { id: CASH_ID, name: 'Ví tiền mặt', type: 'CASH' },
      counterpartyName: 'Ví tiền mặt',
    }),
  ],
  meta: { page: 1, pageSize: 25, total: 27, totalPages: 2 },
};

const ACTIVITY_PAGE_2 = {
  data: [
    activityItem({
      id: SALARY_ID,
      kind: 'TRANSACTION',
      subtype: 'INCOME',
      direction: 'IN',
      description: 'Lương tháng 11',
      amount: '8000000.00',
    }),
  ],
  meta: { page: 2, pageSize: 25, total: 27, totalPages: 2 },
};

type Handler = (method: string, url: URL, body: unknown) => Response | undefined;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function apiError(status: number, code: string): Response {
  return json({ error: { code, message: code, details: null, requestId: 'req_test' } }, status);
}

/** Routes stubbed `fetch` calls; anything unhandled answers 404 like a missing record. */
function stubApi(handler: Handler) {
  const calls: Array<{ method: string; path: string; body: unknown }> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      const method = init?.method ?? 'GET';
      const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
      calls.push({ method, path: `${url.pathname}${url.search}`, body });
      return handler(method, url, body) ?? apiError(404, 'NOT_FOUND');
    }),
  );
  return calls;
}

const listOnly: Handler = (method, url) =>
  method === 'GET' && url.pathname === '/api/v1/accounts' ? json(LIST) : undefined;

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

describe('Accounts page', () => {
  it('shows API balances, filters by type and keeps archived accounts collapsed', async () => {
    stubApi(listOnly);
    const user = userEvent.setup();
    renderApp('/accounts');

    expect(await screen.findByRole('link', { name: 'Vietcombank' })).toHaveAttribute(
      'href',
      `/accounts/${BANK_ID}`,
    );
    const summary = screen.getByRole('region', { name: 'Tổng quan số dư' });
    expect(within(summary).getAllByText('16.250.000đ')).toHaveLength(2);
    expect(screen.queryByRole('link', { name: 'Ví cũ' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ngân hàng' }));
    expect(screen.getByRole('button', { name: 'Ngân hàng' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByRole('link', { name: 'Ví tiền mặt' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Vietcombank' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Tất cả' }));
    await user.click(screen.getByRole('button', { name: 'Tài khoản đã lưu trữ (1)' }));
    expect(screen.getByRole('link', { name: 'Ví cũ' })).toHaveAttribute(
      'href',
      `/accounts/${OLD_ID}`,
    );
  });

  it('creates an account with a whole-VND opening balance and a colour', async () => {
    const calls = stubApi((method, url) => {
      if (method === 'POST' && url.pathname === '/api/v1/accounts') {
        return json(
          account({ id: 'new', name: 'MoMo', type: 'E_WALLET', balance: '200000.00' }),
          201,
        );
      }
      return listOnly(method, url, undefined);
    });
    const user = userEvent.setup();
    renderApp('/accounts');
    await screen.findByRole('link', { name: 'Vietcombank' });

    await user.click(screen.getByRole('button', { name: 'Thêm tài khoản' }));
    const dialog = screen.getByRole('dialog', { name: 'Thêm tài khoản' });
    await user.type(within(dialog).getByLabelText(/Tên tài khoản/), 'MoMo');
    await user.selectOptions(within(dialog).getByLabelText('Loại tài khoản'), 'E_WALLET');
    await user.type(within(dialog).getByLabelText('Số dư ban đầu'), '200000');
    await user.click(within(dialog).getByRole('radio', { name: 'Xanh dương' }));
    await user.click(within(dialog).getByRole('button', { name: 'Lưu tài khoản' }));

    expect(await screen.findByText('Đã thêm tài khoản.')).toBeInTheDocument();
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
      name: 'MoMo',
      type: 'E_WALLET',
      openingBalance: '200000.00',
      color: '#3E6BE0',
      notes: null,
    });
  });

  it('validates and submits a transfer between active accounts', async () => {
    const calls = stubApi((method, url) => {
      if (method === 'POST' && url.pathname === '/api/v1/transfers') {
        return json({ id: TRANSFER_ID }, 201);
      }
      return listOnly(method, url, undefined);
    });
    const user = userEvent.setup();
    renderApp('/accounts');
    await screen.findByRole('link', { name: 'Vietcombank' });

    await user.click(screen.getByRole('button', { name: 'Chuyển khoản từ Vietcombank' }));
    const dialog = screen.getByRole('dialog', { name: 'Chuyển khoản' });
    const to = within(dialog).getByLabelText(/^Đến tài khoản/);
    expect(within(dialog).getByLabelText(/^Từ tài khoản/)).toHaveValue(BANK_ID);
    expect(within(to).queryByRole('option', { name: /Ví cũ/ })).not.toBeInTheDocument();

    await user.selectOptions(to, BANK_ID);
    await user.type(within(dialog).getByLabelText(/^Số tiền/), '1000000');
    expect(within(dialog).queryByText('Sau khi lưu')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Chuyển tiền' }));
    expect(
      within(dialog).getByText('Tài khoản nguồn và tài khoản đích phải khác nhau.'),
    ).toBeInTheDocument();
    expect(to).toHaveFocus();
    expect(calls.some((call) => call.method === 'POST')).toBe(false);

    await user.selectOptions(to, CASH_ID);
    const preview = within(dialog).getByText('Sau khi lưu').parentElement;
    expect(preview).toHaveTextContent('Số dư Vietcombank sẽ là 14.000.000đ (hiện có 15.000.000đ).');
    expect(preview).toHaveTextContent('Số dư Ví tiền mặt sẽ là 2.250.000đ (hiện có 1.250.000đ).');
    await user.type(within(dialog).getByLabelText(/^Mô tả/), 'Rút tiền mặt');
    await user.click(within(dialog).getByRole('button', { name: 'Chuyển tiền' }));

    expect(await screen.findByText('Đã chuyển khoản.')).toBeInTheDocument();
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
      fromAccountId: BANK_ID,
      toAccountId: CASH_ID,
      amount: '1000000.00',
      transferDate: todayDateKey(),
      description: 'Rút tiền mặt',
    });
  });

  it('welcomes a first-time user with Milo and explains the page and the opening balance', async () => {
    stubApi((method, url) =>
      method === 'GET' && url.pathname === '/api/v1/accounts'
        ? json({ data: [], summary: { totalBalance: '0.00', liquidBalance: '0.00' } })
        : undefined,
    );
    const user = userEvent.setup();
    renderApp('/accounts');

    const emptyTitle = await screen.findByText('Thêm tài khoản đầu tiên');
    const emptyState = emptyTitle.parentElement?.parentElement as HTMLElement;
    expect(within(emptyState).getByRole('img', { name: 'Milo chào mừng' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Hướng dẫn nhanh' })).toHaveTextContent(
      'Mỗi tài khoản là một nơi giữ tiền của bạn',
    );

    await user.click(within(emptyState).getByRole('button', { name: 'Thêm tài khoản' }));
    const dialog = screen.getByRole('dialog', { name: 'Thêm tài khoản' });
    expect(within(dialog).getByLabelText('Số dư ban đầu')).toHaveAccessibleDescription(
      'Số dư ban đầu là vốn chủ sở hữu ban đầu, không phải thu nhập.',
    );
    expect(
      within(dialog).getByRole('button', { name: 'Giải thích: Số dư ban đầu' }),
    ).toHaveAccessibleDescription(/số tiền đang có trong tài khoản khi bạn bắt đầu theo dõi/);
  });

  it('previews the current balance when the opening balance of an account changes', async () => {
    stubApi(listOnly);
    const user = userEvent.setup();
    renderApp('/accounts');

    await user.click(await screen.findByRole('button', { name: 'Sửa tài khoản Vietcombank' }));
    const dialog = screen.getByRole('dialog', { name: 'Sửa tài khoản' });
    const type = within(dialog).getByLabelText('Loại tài khoản');
    expect(type).toBeDisabled();
    expect(type).toHaveAccessibleDescription('Không thể đổi loại tài khoản sau khi tạo.');
    expect(within(dialog).queryByText('Sau khi lưu')).not.toBeInTheDocument();

    await user.type(within(dialog).getByLabelText('Số dư ban đầu'), '1000000');
    expect(within(dialog).getByText('Sau khi lưu').parentElement).toHaveTextContent(
      'Số dư hiện tại của Vietcombank sẽ là 16.000.000đ (hiện có 15.000.000đ)',
    );
  });

  it('keeps a saved colour that is no longer in the palette selectable', async () => {
    stubApi((method, url, body) =>
      method === 'GET' && url.pathname === '/api/v1/accounts'
        ? json({ ...LIST, data: [{ ...BANK, color: '#7C5CF0' }] })
        : listOnly(method, url, body),
    );
    const user = userEvent.setup();
    renderApp('/accounts');

    await user.click(await screen.findByRole('button', { name: 'Sửa tài khoản Vietcombank' }));
    expect(screen.getByRole('radio', { name: 'Màu đang dùng' })).toBeChecked();
  });

  it('suggests archiving when the API refuses to delete a used account', async () => {
    const calls = stubApi((method, url) => {
      if (method === 'DELETE') return apiError(409, 'ACCOUNT_HAS_ACTIVITY');
      if (method === 'PATCH') return json({ ...CASH, isArchived: true });
      return listOnly(method, url, undefined);
    });
    const user = userEvent.setup();
    renderApp('/accounts');
    await screen.findByRole('link', { name: 'Ví tiền mặt' });

    await user.click(screen.getByRole('button', { name: 'Xoá tài khoản Ví tiền mặt' }));
    const dialog = screen.getByRole('dialog', { name: 'Xoá tài khoản?' });
    await user.click(within(dialog).getByRole('button', { name: 'Xoá tài khoản' }));
    expect(await within(dialog).findByText(/Hãy lưu trữ tài khoản này/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Lưu trữ tài khoản' }));
    expect(await screen.findByText('Đã lưu trữ tài khoản.')).toBeInTheDocument();
    expect(calls.find((call) => call.method === 'PATCH')).toMatchObject({
      path: `/api/v1/accounts/${CASH_ID}`,
      body: { isArchived: true },
    });
  });
});

describe('Account detail page', () => {
  it('shows the composition, paginates activity and edits only changed transfer fields', async () => {
    const calls = stubApi((method, url) => {
      if (method === 'GET' && url.pathname === `/api/v1/accounts/${BANK_ID}`) return json(DETAIL);
      if (method === 'GET' && url.pathname === `/api/v1/accounts/${BANK_ID}/activity`) {
        return json(url.searchParams.get('page') === '2' ? ACTIVITY_PAGE_2 : ACTIVITY_PAGE_1);
      }
      if (method === 'PATCH' && url.pathname === `/api/v1/transfers/${TRANSFER_ID}`) {
        return json({ id: TRANSFER_ID });
      }
      return listOnly(method, url, undefined);
    });
    const user = userEvent.setup();
    renderApp(`/accounts/${BANK_ID}`);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Vietcombank' }),
    ).toBeInTheDocument();
    const opening = screen.getByText('Số dư đầu kỳ').parentElement;
    expect(opening).toHaveTextContent('10.000.000đ');
    expect(screen.getByRole('link', { name: 'Xem giao dịch của tài khoản' })).toHaveAttribute(
      'href',
      `/transactions?accountId=${BANK_ID}&period=all`,
    );
    expect(await screen.findByRole('link', { name: 'Ăn trưa' })).toHaveAttribute(
      'href',
      `/transactions/${TXN_ID}`,
    );
    expect(screen.getByText('Hiển thị 1–2 trên 27')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Sửa chuyển khoản Rút tiền mặt' }));
    const dialog = screen.getByRole('dialog', { name: 'Sửa chuyển khoản' });
    await waitFor(() =>
      expect(within(dialog).getByLabelText(/^Từ tài khoản/)).toHaveValue(BANK_ID),
    );
    expect(within(dialog).getByLabelText(/^Đến tài khoản/)).toHaveValue(CASH_ID);
    const amount = within(dialog).getByLabelText(/^Số tiền/);
    await user.clear(amount);
    await user.type(amount, '1200000');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await screen.findByText('Đã cập nhật chuyển khoản.')).toBeInTheDocument();
    expect(calls.find((call) => call.method === 'PATCH')?.body).toEqual({ amount: '1200000.00' });

    await user.click(screen.getByRole('button', { name: /Trang sau/ }));
    expect(await screen.findByRole('link', { name: 'Lương tháng 11' })).toBeInTheDocument();
    expect(
      calls.some((call) => call.path.startsWith(`/api/v1/accounts/${BANK_ID}/activity?page=2`)),
    ).toBe(true);
  });

  it('shows a not-found state for a missing account', async () => {
    stubApi(() => undefined);
    renderApp(`/accounts/${OLD_ID}`);

    expect(
      await screen.findByRole('heading', { name: 'Không tìm thấy tài khoản' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Quay lại danh sách tài khoản' })).toHaveAttribute(
      'href',
      '/accounts',
    );
  });
});
