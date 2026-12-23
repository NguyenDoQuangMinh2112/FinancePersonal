import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccountDto, CategoryDto, RecurringRuleDto } from '@finmate/contracts';
import { App } from '@/app/App';
import { SESSION_STORAGE_KEY } from '@/features/auth/return-to';
import { todayDateOnly } from './format';

const STAMP = '2026-12-01T00:00:00.000Z';

function category(id: string, kind: CategoryDto['kind'], name: string, isSystem = false) {
  return {
    id,
    kind,
    name,
    icon: null,
    color: null,
    isSystem,
    isArchived: false,
    sortOrder: 0,
    createdAt: STAMP,
    updatedAt: STAMP,
  } satisfies CategoryDto;
}

const CAT_FOOD = category('11111111-1111-4111-8111-111111111111', 'EXPENSE', 'Ăn uống', true);
const CAT_HOUSING = category('22222222-2222-4222-8222-222222222222', 'EXPENSE', 'Nhà ở');
const CAT_SALARY = category('33333333-3333-4333-8333-333333333333', 'INCOME', 'Lương', true);

const ACCOUNT: AccountDto = {
  id: '44444444-4444-4444-8444-444444444444',
  name: 'Vietcombank',
  type: 'BANK',
  openingBalance: '0.00',
  currency: 'VND',
  balance: '10000000.00',
  color: null,
  icon: null,
  notes: null,
  isArchived: false,
  archivedAt: null,
  createdAt: STAMP,
  updatedAt: STAMP,
};

const SALARY_RULE: RecurringRuleDto = {
  id: '55555555-5555-4555-8555-555555555555',
  type: 'INCOME',
  amount: '15000000.00',
  currency: 'VND',
  category: { id: CAT_SALARY.id, name: 'Lương', kind: 'INCOME' },
  account: { id: ACCOUNT.id, name: 'Vietcombank', type: 'BANK' },
  description: 'Lương tháng',
  notes: null,
  frequency: 'MONTHLY',
  interval: 1,
  startDate: '2026-01-05',
  endDate: null,
  nextOccurrenceDate: '2027-01-05',
  isActive: true,
  createdAt: STAMP,
  updatedAt: STAMP,
};

interface ApiCall {
  method: string;
  path: string;
  body: unknown;
}

/** Routes stubbed `fetch` calls by method + path; unmatched calls get an empty 200. */
function stubApi(handler: (call: ApiCall) => unknown) {
  const calls: ApiCall[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      const call: ApiCall = {
        method: init?.method ?? 'GET',
        path: url.pathname.replace(/^\/api\/v1/, ''),
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      };
      calls.push(call);
      const result = handler(call);
      return new Response(result === undefined ? null : JSON.stringify(result), { status: 200 });
    }),
  );
  return calls;
}

function renderSettings(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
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
  vi.unstubAllGlobals();
});

describe('Settings — tabs', () => {
  it('syncs the tab with ?tab= and cycles all tabs with the arrow keys', async () => {
    stubApi(() => undefined);
    const user = userEvent.setup();
    const { unmount } = renderSettings('/settings?tab=khong-ton-tai');
    expect(screen.getByRole('tab', { name: 'Hồ sơ' })).toHaveAttribute('aria-selected', 'true');
    unmount();

    renderSettings('/settings?tab=recurring');
    const recurringTab = screen.getByRole('tab', { name: 'Giao dịch định kỳ' });
    expect(recurringTab).toHaveAttribute('aria-selected', 'true');
    expect(
      screen.getByRole('heading', { level: 2, name: 'Giao dịch định kỳ' }),
    ).toBeInTheDocument();

    recurringTab.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Thông báo' })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Hồ sơ' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Hồ sơ' })).toHaveFocus();
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(screen.getByRole('tab', { name: 'Giao dịch định kỳ' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    await user.click(screen.getByRole('tab', { name: 'Danh mục' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Danh mục' })).toBeInTheDocument();
  });

  it('explains every tab in the page guide and why the profile fields matter', async () => {
    stubApi(() => undefined);
    const user = userEvent.setup();
    renderSettings('/settings');

    const guide = screen.getByRole('region', { name: 'Hướng dẫn nhanh' });
    expect(within(guide).getByText(/Nơi chỉnh những thiết lập dùng chung/)).toBeVisible();
    await user.click(within(guide).getByRole('button', { name: 'Xem cách dùng' }));
    expect(within(guide).getByText(/^Giao dịch định kỳ: khoản lặp lại/)).toBeVisible();

    expect(screen.getByLabelText('Múi giờ')).toHaveAccessibleDescription(
      'Xác định “hôm nay” của bạn khi tính số liệu tháng này và ngày đến hạn giao dịch định kỳ.',
    );
    expect(screen.getByRole('button', { name: 'Giải thích: Múi giờ' })).toHaveAccessibleDescription(
      /không làm đổi ngày của các giao dịch đã ghi/,
    );
  });
});

describe('Settings — Danh mục', () => {
  it('lists categories and creates a new expense category', async () => {
    const calls = stubApi(({ method, path }) => {
      if (method === 'GET' && path === '/categories') return { data: [CAT_FOOD, CAT_SALARY] };
      if (method === 'POST' && path === '/categories') {
        return category('66666666-6666-4666-8666-666666666666', 'EXPENSE', 'Cà phê');
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderSettings('/settings?tab=categories');

    const list = await screen.findByRole('region', { name: 'Danh sách danh mục' });
    expect(within(list).getByText('Ăn uống')).toBeInTheDocument();
    expect(within(list).getByText('Lương')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Thêm danh mục' }));
    const dialog = screen.getByRole('dialog', { name: 'Thêm danh mục' });
    await user.type(within(dialog).getByLabelText(/Tên danh mục/), 'Cà phê');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu danh mục' }));

    expect(await screen.findByText('Đã thêm danh mục.')).toBeInTheDocument();
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
      kind: 'EXPENSE',
      name: 'Cà phê',
      icon: null,
      color: null,
    });
  });

  it('explains the category fields and focuses the first invalid one on save', async () => {
    const calls = stubApi(({ method, path }) =>
      method === 'GET' && path === '/categories' ? { data: [CAT_FOOD, CAT_SALARY] } : undefined,
    );
    const user = userEvent.setup();
    renderSettings('/settings?tab=categories');

    await screen.findByRole('region', { name: 'Danh sách danh mục' });
    expect(
      screen.getByRole('button', { name: 'Giải thích: Mặc định, lưu trữ và xoá danh mục' }),
    ).toHaveAccessibleDescription(/Chỉ xoá được danh mục chưa được dùng/);
    await user.click(screen.getByRole('button', { name: 'Thêm danh mục' }));
    const dialog = screen.getByRole('dialog', { name: 'Thêm danh mục' });
    const color = within(dialog).getByLabelText(/Màu/);
    expect(color).toHaveAccessibleDescription(
      'Mã màu dạng #RRGGBB, tô chấm màu của danh mục trong Ngân sách và Báo cáo.',
    );

    await user.type(color, 'xanh');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu danh mục' }));
    const name = within(dialog).getByLabelText(/Tên danh mục/);
    expect(name).toHaveFocus();
    expect(name).toHaveAccessibleDescription(/Vui lòng nhập tên danh mục\./);
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
  });
});

describe('Settings — Giao dịch định kỳ', () => {
  it('lists rules and creates a monthly expense rule with the canonical payload', async () => {
    const calls = stubApi(({ method, path }) => {
      if (method === 'GET' && path === '/recurring-transactions') return { data: [SALARY_RULE] };
      if (method === 'GET' && path === '/categories') {
        return { data: [CAT_FOOD, CAT_HOUSING, CAT_SALARY] };
      }
      if (method === 'GET' && path === '/accounts') {
        return { data: [ACCOUNT], summary: { totalBalance: '0.00', liquidBalance: '0.00' } };
      }
      if (method === 'POST' && path === '/recurring-transactions') return SALARY_RULE;
      return undefined;
    });
    const user = userEvent.setup();
    renderSettings('/settings?tab=recurring');

    const list = await screen.findByRole('region', { name: 'Danh sách quy tắc định kỳ' });
    expect(within(list).getByText('Lương tháng')).toBeInTheDocument();
    expect(within(list).getByText('+15.000.000đ')).toBeInTheDocument();
    expect(within(list).getByText('Hàng tháng · kế tiếp 05/01/2027')).toBeInTheDocument();
    expect(within(list).getByText('Đang chạy')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Quy tắc định kỳ mới' }));
    const dialog = screen.getByRole('dialog', { name: 'Quy tắc định kỳ mới' });
    // Income categories are filtered out while the type is "Chi tiêu".
    await within(dialog).findByRole('option', { name: 'Nhà ở' });
    expect(within(dialog).queryByRole('option', { name: 'Lương' })).not.toBeInTheDocument();

    await user.type(within(dialog).getByLabelText(/Số tiền/), '5000000');
    await user.type(within(dialog).getByLabelText(/Mô tả/), 'Tiền nhà');
    await user.selectOptions(within(dialog).getByLabelText(/Danh mục/), CAT_HOUSING.id);
    await within(dialog).findByRole('option', { name: 'Vietcombank' });
    await user.selectOptions(within(dialog).getByLabelText(/Tài khoản/), ACCOUNT.id);
    await user.click(within(dialog).getByRole('button', { name: 'Tạo quy tắc' }));

    expect(await screen.findByText('Đã tạo quy tắc định kỳ.')).toBeInTheDocument();
    expect(
      calls.find((call) => call.method === 'POST' && call.path === '/recurring-transactions')?.body,
    ).toEqual({
      type: 'EXPENSE',
      amount: '5000000.00',
      categoryId: CAT_HOUSING.id,
      accountId: ACCOUNT.id,
      description: 'Tiền nhà',
      notes: null,
      frequency: 'MONTHLY',
      interval: 1,
      startDate: todayDateOnly('Asia/Ho_Chi_Minh'),
      endDate: null,
    });
  });

  it('guides the first rule and previews its next dates and effect', async () => {
    stubApi(({ method, path }) => {
      if (method === 'GET' && path === '/recurring-transactions') return { data: [] };
      if (method === 'GET' && path === '/categories') {
        return { data: [CAT_FOOD, CAT_HOUSING, CAT_SALARY] };
      }
      if (method === 'GET' && path === '/accounts') {
        return { data: [ACCOUNT], summary: { totalBalance: '0.00', liquidBalance: '0.00' } };
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderSettings('/settings?tab=recurring');

    expect(await screen.findByText('Chưa có quy tắc định kỳ nào')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tạo quy tắc đầu tiên' }));
    const dialog = screen.getByRole('dialog', { name: 'Quy tắc định kỳ mới' });
    const amount = within(dialog).getByLabelText(/Số tiền/);
    expect(amount).toHaveAccessibleDescription('Số tiền của mỗi lần ghi, tính bằng đồng.');

    await user.type(amount, '5000000');
    await within(dialog).findByRole('option', { name: 'Vietcombank' });
    await user.selectOptions(within(dialog).getByLabelText(/Tài khoản/), ACCOUNT.id);
    fireEvent.change(within(dialog).getByLabelText(/Ngày bắt đầu/), {
      target: { value: '2099-01-31' },
    });

    // Month-end anchor clamps to 28/02 and returns to 31/03, exactly like the API scheduler.
    expect(
      within(dialog).getByText('Các lần ghi tiếp theo: 31/01/2099, 28/02/2099, 31/03/2099.'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        'Vào mỗi ngày đó, FinMate tự ghi khoản chi 5.000.000đ từ Vietcombank; số dư tài khoản, ngân sách tháng và báo cáo sẽ cập nhật theo.',
      ),
    ).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText(/Ngày kết thúc/), {
      target: { value: '2099-02-28' },
    });
    expect(
      within(dialog).getByText(
        'Các lần ghi tiếp theo: 31/01/2099, 28/02/2099. Sau đó quy tắc kết thúc.',
      ),
    ).toBeInTheDocument();
  });

  it('pauses an active rule without a confirmation step', async () => {
    const pausePath = `/recurring-transactions/${SALARY_RULE.id}/pause`;
    const calls = stubApi(({ method, path }) => {
      if (method === 'GET' && path === '/recurring-transactions') return { data: [SALARY_RULE] };
      if (method === 'POST' && path === pausePath) return { ...SALARY_RULE, isActive: false };
      return undefined;
    });
    const user = userEvent.setup();
    renderSettings('/settings?tab=recurring');

    await user.click(await screen.findByRole('button', { name: 'Tạm dừng quy tắc Lương tháng' }));

    expect(await screen.findByText('Đã tạm dừng quy tắc định kỳ.')).toBeInTheDocument();
    expect(calls.some((call) => call.method === 'POST' && call.path === pausePath)).toBe(true);
  });
});
