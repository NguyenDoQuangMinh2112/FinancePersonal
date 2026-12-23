import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BudgetDto, BudgetItemDto, BudgetListResponse } from '@finmate/contracts';
import { App } from '@/app/App';
import { SESSION_STORAGE_KEY } from '@/features/auth/return-to';

const SESSION = { id: 'preview-minh@example.com', email: 'minh@example.com', displayName: 'Minh' };

const FOOD_ID = '11111111-1111-4111-8111-111111111111';
const RENT_ID = '22222222-2222-4222-8222-222222222222';
const BUDGET_ID = '33333333-3333-4333-8333-333333333333';

const CATEGORY_REFS = {
  [FOOD_ID]: { id: FOOD_ID, name: 'Ăn uống', icon: null, color: '#F59E0B' },
  [RENT_ID]: { id: RENT_ID, name: 'Nhà ở', icon: null, color: null },
};

const CATEGORIES = Object.values(CATEGORY_REFS).map((category, index) => ({
  ...category,
  kind: 'EXPENSE',
  isSystem: true,
  isArchived: false,
  sortOrder: index,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}));

const MARCH_BUDGET: BudgetDto = {
  id: BUDGET_ID,
  year: 2027,
  month: 3,
  currency: 'VND',
  notes: 'Tháng có sinh nhật mẹ',
  items: [
    {
      id: 'item-food',
      category: CATEGORY_REFS[FOOD_ID],
      plannedAmount: '3000000.00',
      actualAmount: '3300000.00',
      remaining: '-300000.00',
      utilizationPercent: '110.0',
      status: 'OVER',
    },
    {
      id: 'item-rent',
      category: CATEGORY_REFS[RENT_ID],
      plannedAmount: '5000000.00',
      actualAmount: '2000000.00',
      remaining: '3000000.00',
      utilizationPercent: '40.0',
      status: 'OK',
    },
  ],
  totals: {
    planned: '8000000.00',
    actual: '5300000.00',
    remaining: '2700000.00',
    utilizationPercent: '66.3',
    status: 'OK',
  },
  createdAt: '2027-03-01T00:00:00.000Z',
  updatedAt: '2027-03-01T00:00:00.000Z',
};

interface BudgetInput {
  year: number;
  month: number;
  notes: string | null;
  items: Array<{ categoryId: string; plannedAmount: string }>;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** In-memory `/budgets` API plus the endpoints the page shell touches. */
function setupBackend(initial: BudgetDto[] = []) {
  const budgets = new Map(initial.map((budget) => [`${budget.year}-${budget.month}`, budget]));
  const requests: Array<{ method: string; path: string; body: unknown }> = [];

  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      const method = (init?.method ?? 'GET').toUpperCase();
      const body: unknown = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ method, path: url.pathname, body });

      if (url.pathname.endsWith('/categories')) return json({ data: CATEGORIES });
      if (url.pathname.endsWith('/budgets') && method === 'GET') {
        const budget = budgets.get(
          `${url.searchParams.get('year')}-${url.searchParams.get('month')}`,
        );
        const response: BudgetListResponse = budget
          ? { data: [budget], summary: { ...budget.totals, unbudgetedNetExpenses: '450000.00' } }
          : { data: [], summary: null };
        return json(response);
      }
      if (url.pathname.endsWith('/budgets') && method === 'POST') {
        const created = body as BudgetInput;
        const items: BudgetItemDto[] = created.items.map((item, index) => ({
          id: `new-${index}`,
          category: CATEGORY_REFS[item.categoryId as keyof typeof CATEGORY_REFS],
          plannedAmount: item.plannedAmount,
          actualAmount: '0.00',
          remaining: item.plannedAmount,
          utilizationPercent: '0.0',
          status: 'OK',
        }));
        const budget: BudgetDto = {
          ...MARCH_BUDGET,
          id: '44444444-4444-4444-8444-444444444444',
          year: created.year,
          month: created.month,
          notes: created.notes,
          items,
          // Single-line budgets in these tests: totals equal the one line.
          totals: {
            planned: created.items[0]!.plannedAmount,
            actual: '0.00',
            remaining: created.items[0]!.plannedAmount,
            utilizationPercent: '0.0',
            status: 'OK',
          },
        };
        budgets.set(`${budget.year}-${budget.month}`, budget);
        return json(budget, 201);
      }
      const byId = [...budgets.entries()].find(([, budget]) =>
        url.pathname.endsWith(`/budgets/${budget.id}`),
      );
      if (byId && method === 'PATCH') {
        const patch = body as Partial<BudgetInput>;
        const updated: BudgetDto = {
          ...byId[1],
          notes: patch.notes ?? byId[1].notes,
          items: byId[1].items.map((item) => {
            const next = patch.items?.find((line) => line.categoryId === item.category.id);
            return next ? { ...item, plannedAmount: next.plannedAmount } : item;
          }),
        };
        budgets.set(byId[0], updated);
        return json(updated);
      }
      if (byId && method === 'DELETE') {
        budgets.delete(byId[0]);
        return new Response(null, { status: 204 });
      }
      if (url.pathname.endsWith('/daily-budget-config')) return new Response(null, { status: 200 });
      if (url.pathname.endsWith('/transactions')) {
        return json({ data: [], meta: { page: 1, pageSize: 100, total: 0, totalPages: 0 } });
      }
      throw new Error(`Unexpected fetch to ${method} ${url.pathname}`);
    }),
  );
  return { requests };
}

function renderApp(initialPath: string) {
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(SESSION));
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

describe('Monthly budget tab', () => {
  it('is the default tab and switches to the daily allowance tab', async () => {
    setupBackend();
    const user = userEvent.setup();
    renderApp('/budgets?year=2027&month=3');

    expect(screen.getByRole('tab', { name: 'Ngân sách tháng' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(
      await screen.findByRole('heading', { name: 'Chưa có ngân sách tháng 3/2027' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Ngân sách là kế hoạch. Nó không làm thay đổi số dư.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Hạn mức ngày' }));
    expect(
      await screen.findByRole('heading', { name: 'Hạn mức chi tiêu mỗi ngày' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Hạn mức ngày' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('shows the API summary, unbudgeted spending and per-category status', async () => {
    setupBackend([MARCH_BUDGET]);
    renderApp('/budgets?tab=monthly&year=2027&month=3');

    const heading = await screen.findByRole('heading', { name: 'Ngân sách tháng 3/2027' });
    const card = heading.closest('section')!;
    const overview = screen.getByRole('region', { name: 'Tổng quan ngân sách tháng 3/2027' });

    expect(within(overview).getByText('8.000.000đ')).toBeInTheDocument();
    expect(within(overview).getByText('5.300.000đ')).toBeInTheDocument();
    expect(within(overview).getByText('2.700.000đ')).toBeInTheDocument();
    expect(within(overview).getByText('66,3%')).toBeInTheDocument();
    expect(overview).toHaveTextContent('Chi tiêu chưa có trong ngân sách tháng này: 450.000đ');

    expect(within(card).getByText('Vượt 300.000đ')).toBeInTheDocument();
    expect(within(card).getByText('Còn 3.000.000đ')).toBeInTheDocument();
    expect(
      within(card).getByRole('progressbar', { name: 'Tỷ lệ sử dụng Ăn uống' }),
    ).toHaveAttribute('aria-valuenow', '100');
  });

  it('explains the page and how the summary numbers are computed', async () => {
    setupBackend([MARCH_BUDGET]);
    const user = userEvent.setup();
    renderApp('/budgets?year=2027&month=3');

    const guide = screen.getByRole('region', { name: 'Hướng dẫn nhanh' });
    expect(guide).toHaveTextContent('Ngân sách không làm thay đổi số dư tài khoản.');
    await user.click(within(guide).getByRole('button', { name: 'Xem cách dùng' }));
    expect(within(guide).getByText(/% đã dùng = Thực tế ÷ Số tiền kế hoạch × 100/)).toBeVisible();

    const overview = await screen.findByRole('region', {
      name: 'Tổng quan ngân sách tháng 3/2027',
    });
    expect(
      within(overview).getByRole('button', { name: 'Giải thích: Tỷ lệ sử dụng' }),
    ).toHaveAccessibleDescription(/Thực tế ÷ Đã lên kế hoạch × 100/);
    expect(
      within(overview).getByRole('button', {
        name: 'Giải thích: Chi tiêu chưa có trong ngân sách',
      }),
    ).toHaveAccessibleDescription(/chưa có trong ngân sách này/);
  });

  it('creates a budget for an empty month with the entered category lines', async () => {
    const backend = setupBackend();
    const user = userEvent.setup();
    renderApp('/budgets?year=2027&month=4');

    await user.click(await screen.findByRole('button', { name: 'Tạo ngân sách' }));
    const dialog = screen.getByRole('dialog', { name: 'Tạo ngân sách tháng 4 năm 2027' });
    await user.selectOptions(within(dialog).getByLabelText('Danh mục khoản 1'), FOOD_ID);
    await user.type(within(dialog).getByLabelText('Số tiền kế hoạch khoản 1'), '2500000');
    await user.click(within(dialog).getByRole('button', { name: 'Tạo ngân sách' }));

    expect(
      await screen.findByRole('heading', { name: 'Ngân sách tháng 4/2027' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Đã tạo ngân sách tháng.')).toBeInTheDocument();
    expect(backend.requests.find((request) => request.method === 'POST')?.body).toEqual({
      year: 2027,
      month: 4,
      notes: null,
      items: [{ categoryId: FOOD_ID, plannedAmount: '2500000.00' }],
    });
  });

  it("copies last month's category lines into a new budget", async () => {
    setupBackend([MARCH_BUDGET]);
    const user = userEvent.setup();
    renderApp('/budgets?year=2027&month=4');

    await user.click(await screen.findByRole('button', { name: 'Tạo ngân sách' }));
    const dialog = screen.getByRole('dialog', { name: 'Tạo ngân sách tháng 4 năm 2027' });
    await user.click(within(dialog).getByRole('button', { name: 'Sao chép từ tháng trước' }));

    expect(
      await within(dialog).findByText('Đã sao chép 2 danh mục từ tháng trước.'),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Danh mục khoản 1')).toHaveValue(FOOD_ID);
    expect(within(dialog).getByLabelText('Số tiền kế hoạch khoản 1')).toHaveValue('3.000.000');
    expect(within(dialog).getByLabelText('Danh mục khoản 2')).toHaveValue(RENT_ID);
    expect(within(dialog).getByLabelText('Số tiền kế hoạch khoản 2')).toHaveValue('5.000.000');
  });

  it('edits the planned amounts and deletes the budget after confirmation', async () => {
    const backend = setupBackend([MARCH_BUDGET]);
    const user = userEvent.setup();
    renderApp('/budgets?year=2027&month=3');

    await user.click(await screen.findByRole('button', { name: 'Sửa' }));
    const dialog = screen.getByRole('dialog', { name: 'Chỉnh sửa ngân sách tháng 3 năm 2027' });
    const amount = within(dialog).getByLabelText('Số tiền kế hoạch khoản 1');
    await user.clear(amount);
    await user.type(amount, '3500000');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const patch = backend.requests.find((request) => request.method === 'PATCH');
    expect(patch?.path).toMatch(new RegExp(`/budgets/${BUDGET_ID}$`));
    expect(patch?.body).toEqual({
      notes: 'Tháng có sinh nhật mẹ',
      items: [
        { categoryId: FOOD_ID, plannedAmount: '3500000.00' },
        { categoryId: RENT_ID, plannedAmount: '5000000.00' },
      ],
    });

    await user.click(screen.getByRole('button', { name: 'Xóa' }));
    const confirm = screen.getByRole('dialog', { name: 'Xóa ngân sách tháng 3/2027?' });
    await user.click(within(confirm).getByRole('button', { name: 'Xóa ngân sách' }));

    expect(
      await screen.findByRole('heading', { name: 'Chưa có ngân sách tháng 3/2027' }),
    ).toBeInTheDocument();
    expect(
      backend.requests.some(
        (request) => request.method === 'DELETE' && request.path.endsWith(`/budgets/${BUDGET_ID}`),
      ),
    ).toBe(true);
  });
  it('asks for a new category when a budget line uses an archived category', async () => {
    const archivedId = '55555555-5555-4555-8555-555555555555';
    const backend = setupBackend([
      {
        ...MARCH_BUDGET,
        items: [
          ...MARCH_BUDGET.items,
          {
            ...MARCH_BUDGET.items[1]!,
            id: 'item-archived',
            category: { id: archivedId, name: 'Danh mục cũ', icon: null, color: null },
          },
        ],
      },
    ]);
    const user = userEvent.setup();
    renderApp('/budgets?year=2027&month=3');

    await user.click(await screen.findByRole('button', { name: 'Sửa' }));
    const dialog = screen.getByRole('dialog', { name: 'Chỉnh sửa ngân sách tháng 3 năm 2027' });
    expect(within(dialog).getByText(/đã được lưu trữ/)).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Danh mục khoản 3')).toHaveValue('');

    await user.click(within(dialog).getByRole('button', { name: 'Lưu thay đổi' }));
    expect(within(dialog).getByText('Chọn danh mục chi tiêu.')).toBeInTheDocument();
    expect(backend.requests.some((request) => request.method === 'PATCH')).toBe(false);
  });
});
