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

const TXN_ID = '55555555-5555-4555-8555-555555555555';
const STAMP = '2026-12-20T03:00:00.000Z';
const coffee = {
  id: TXN_ID,
  type: 'EXPENSE',
  amount: '45000.00',
  currency: 'VND',
  transactionDate: '2026-12-20',
  description: 'Cà phê sáng',
  account: { id: 'a1', name: 'Ví Momo', type: 'E_WALLET' },
  category: { id: 'c1', name: 'Ăn uống', kind: 'EXPENSE', icon: null, color: null },
  refundedAmount: null,
  remainingRefundable: null,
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

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Transactions return `coffee` for searches (an empty page otherwise); everything else an empty 200. */
function stubApi(): URL[] {
  const calls: URL[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost');
      calls.push(url);
      if (url.pathname.endsWith('/transactions')) {
        const hit = url.searchParams.get('search') !== null;
        return json({
          data: hit ? [coffee] : [],
          meta: { page: 1, pageSize: 20, total: hit ? 1 : 0, totalPages: hit ? 1 : 0 },
        });
      }
      if (url.pathname.endsWith('/categories') || url.pathname.endsWith('/accounts'))
        return json({ data: [] });
      return new Response(null, { status: 200 });
    }),
  );
  return calls;
}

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

describe('Global search', () => {
  it('opens with Ctrl+K, finds transactions and sends Enter to the filtered ledger', async () => {
    const calls = stubApi();
    const user = userEvent.setup();
    renderAt('/dashboard');

    await user.keyboard('{Control>}k{/Control}');
    const dialog = screen.getByRole('dialog', { name: 'Tìm kiếm' });
    const input = within(dialog).getByRole('combobox', { name: 'Tìm giao dịch hoặc trang' });
    expect(input).toHaveFocus();

    await user.type(input, 'cà phê');
    expect(await within(dialog).findByRole('option', { name: /Cà phê sáng/ })).toBeInTheDocument();
    const search = calls.find((url) => url.searchParams.get('search') === 'cà phê');
    expect(search?.searchParams.get('pageSize')).toBe('5');

    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(
        `/transactions?q=${encodeURIComponent('cà phê')}`,
      ),
    );
    expect(screen.queryByRole('dialog', { name: 'Tìm kiếm' })).not.toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: /Tìm/ })).toHaveValue('cà phê');
  });

  it('opens from the button, filters pages without diacritics and closes on Escape', async () => {
    stubApi();
    const user = userEvent.setup();
    renderAt('/dashboard');

    const trigger = screen.getByRole('button', { name: 'Tìm kiếm' });
    await user.click(trigger);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Tìm kiếm' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    await user.click(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Tìm kiếm' });
    await user.type(within(dialog).getByRole('combobox'), 'mua sam');
    await user.keyboard('{ArrowDown}');
    expect(within(dialog).getByRole('option', { name: 'Mua sắm' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/shopping$/);
    expect(screen.getByRole('heading', { level: 1, name: 'Mua sắm' })).toBeInTheDocument();
  });
});

describe('Quick add', () => {
  it('opens the create dialog of the chosen module and clears the ?new flag', async () => {
    stubApi();
    const user = userEvent.setup();
    renderAt('/dashboard');

    await user.click(screen.getByRole('button', { name: 'Thêm nhanh' }));
    const menu = screen.getByRole('menu', { name: 'Thêm nhanh' });
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Giao dịch', 'Sự kiện', 'Mua sắm', 'Hỏi Milo']);

    await user.click(within(menu).getByRole('menuitem', { name: 'Giao dịch' }));
    expect(await screen.findByRole('dialog', { name: 'Thêm giao dịch' })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(/^\/transactions$/),
    );

    await user.click(screen.getByRole('button', { name: 'Đóng' }));
    await user.click(screen.getByRole('button', { name: 'Thêm nhanh' }));
    await user.click(screen.getByRole('menuitem', { name: 'Sự kiện' }));
    expect(await screen.findByRole('dialog', { name: 'Thêm sự kiện' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/calendar$/));
  });
});

describe('Account menu', () => {
  it('shows the account email and confirms before signing out', async () => {
    stubApi();
    const user = userEvent.setup();
    renderAt('/dashboard');

    const account = screen.getByRole('button', { name: 'Tài khoản của Minh' });
    await user.click(account);
    const menu = screen.getByRole('menu', { name: 'Tài khoản' });
    expect(within(menu).getByText('minh@example.com')).toBeInTheDocument();

    await user.click(within(menu).getByRole('menuitem', { name: 'Đăng xuất' }));
    const confirm = screen.getByRole('alertdialog', { name: 'Đăng xuất khỏi FinMate?' });
    expect(within(confirm).getByRole('button', { name: 'Hủy' })).toHaveFocus();
    await user.click(within(confirm).getByRole('button', { name: 'Hủy' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(account).toHaveFocus();
    expect(screen.getByRole('heading', { level: 1, name: 'Xin chào Minh' })).toBeInTheDocument();

    await user.click(account);
    await user.click(screen.getByRole('menuitem', { name: 'Đăng xuất' }));
    await user.click(
      within(screen.getByRole('alertdialog', { name: 'Đăng xuất khỏi FinMate?' })).getByRole(
        'button',
        { name: 'Đăng xuất' },
      ),
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Chào mừng trở lại!' }),
    ).toBeInTheDocument();
  });
});
