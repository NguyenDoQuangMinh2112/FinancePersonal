import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MonthlyReportDto } from '@finmate/contracts';
import { App } from '@/app/App';
import { SESSION_STORAGE_KEY } from '@/features/auth/return-to';
import { ANNUAL_REPORT, monthlyReport } from '@/features/reports/report-fixtures';

const SESSION = { id: 'preview-minh@example.com', email: 'minh@example.com', displayName: 'Minh' };
const BANK_ID = '22222222-2222-4222-8222-222222222222';

const ACCOUNTS = {
  data: [
    {
      id: BANK_ID,
      name: 'Vietcombank',
      type: 'BANK',
      openingBalance: '0.00',
      currency: 'VND',
      balance: '15000000.00',
      color: null,
      icon: null,
      notes: null,
      isArchived: false,
      archivedAt: null,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'acc-old',
      name: 'Ví cũ',
      type: 'E_WALLET',
      openingBalance: '0.00',
      currency: 'VND',
      balance: '0.00',
      color: null,
      icon: null,
      notes: null,
      isArchived: true,
      archivedAt: '2026-12-02T00:00:00.000Z',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-02T00:00:00.000Z',
    },
  ],
  summary: { totalBalance: '15000000.00', liquidBalance: '15000000.00' },
};

const EMPTY_SUMMARY: MonthlyReportDto['summary'] = {
  income: '0.00',
  grossExpenses: '0.00',
  refunds: '0.00',
  netExpenses: '0.00',
  netCashFlow: '0.00',
  actualSavings: '0.00',
  plannedSavings: '0.00',
  savingsVariance: '0.00',
  transactionCount: 0,
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const NO_ACCOUNTS = { data: [], summary: { totalBalance: '0.00', liquidBalance: '0.00' } };

/** `monthFor` decides the monthly report per requested month. */
function stubApi(
  monthFor: (year: number, month: number) => MonthlyReportDto,
  accounts: unknown = ACCOUNTS,
) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost');
      const year = Number(url.searchParams.get('year'));
      if (url.pathname === '/api/v1/reports/monthly') {
        return json(monthFor(year, Number(url.searchParams.get('month'))));
      }
      if (url.pathname === '/api/v1/reports/annual') return json(ANNUAL_REPORT);
      if (url.pathname === '/api/v1/accounts') return json(accounts);
      return json(
        { error: { code: 'NOT_FOUND', message: 'x', details: null, requestId: 'r' } },
        404,
      );
    }),
  );
}

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

function renderApp(path: string) {
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(SESSION));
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

describe('Financial overview page', () => {
  it('combines the month, 12-month trend, accounts and previous-month comparison', async () => {
    stubApi((year, month) =>
      month === 11
        ? monthlyReport(year, month, {
            categories: [
              {
                category: { id: 'cat-food', name: 'Ăn uống', icon: null, color: null },
                grossExpenses: '2000000.00',
                refunds: '0.00',
                netExpenses: '2000000.00',
                sharePercent: '80.0',
              },
              {
                category: { id: 'cat-fun', name: 'Giải trí', icon: null, color: null },
                grossExpenses: '500000.00',
                refunds: '0.00',
                netExpenses: '500000.00',
                sharePercent: '20.0',
              },
            ],
          })
        : monthlyReport(year, month),
    );
    const user = userEvent.setup();
    renderApp('/financial?year=2026&month=12');

    expect(
      screen.getByRole('heading', { level: 1, name: 'Tổng quan tài chính' }),
    ).toBeInTheDocument();
    const kpis = await screen.findByRole('region', { name: 'Chỉ số tháng 12/2026' });
    expect(within(kpis).getByText('20.000.000đ')).toBeInTheDocument();
    expect(within(kpis).getByText('70%')).toBeInTheDocument();
    // Guidance: page intro, the gross/refund split behind "ròng", and how each figure is computed.
    expect(screen.getByRole('region', { name: 'Hướng dẫn nhanh' })).toHaveTextContent(
      'Bức tranh tài chính của bạn trong một tháng',
    );
    expect(within(kpis).getByText('Chi 3.500.000đ · Hoàn 200.000đ')).toBeInTheDocument();
    expect(
      within(kpis).getByRole('button', { name: 'Giải thích: Dòng tiền ròng' }),
    ).toHaveAccessibleDescription(/^Thu nhập − Chi tiêu ròng\./);
    expect(
      screen.getByRole('button', { name: 'Giải thích: Tổng quan tài khoản' }),
    ).toHaveAccessibleDescription(/Tiền khả dụng là phần có thể chi ngay/);

    expect(await screen.findByRole('link', { name: 'Vietcombank' })).toHaveAttribute(
      'href',
      `/accounts/${BANK_ID}`,
    );
    expect(screen.queryByText('Ví cũ')).not.toBeInTheDocument();

    const compare = await screen.findByRole('table', {
      name: 'Chi tiêu ròng theo danh mục: tháng 11/2026 và tháng 12/2026',
    });
    const foodRow = within(compare).getByRole('row', { name: /Ăn uống/ });
    expect(within(foodRow).getByText('2.000.000đ')).toBeInTheDocument();
    expect(within(foodRow).getByText('3.500.000đ')).toBeInTheDocument();
    const previousOnly = within(compare).getByRole('row', { name: /Giải trí/ });
    expect(within(previousOnly).getByText('-')).toBeInTheDocument();

    expect(screen.getByRole('link', { name: /Mở báo cáo đầy đủ/ })).toHaveAttribute(
      'href',
      '/reports?tab=monthly&year=2026&month=12',
    );

    const november = await screen.findByRole('button', {
      name: 'Tháng 11/2026: dòng tiền ròng +3.000.000đ',
    });
    expect(screen.getByRole('button', { name: /^Tháng 12\/2026/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(november);
    expect(screen.getByTestId('location')).toHaveTextContent('/financial?year=2026&month=11');
    expect(await screen.findByRole('region', { name: 'Chỉ số tháng 11/2026' })).toBeVisible();
  });

  it('shows the empty-month, no-budget and no-account states with their next step', async () => {
    stubApi(
      (year, month) =>
        monthlyReport(year, month, {
          summary: EMPTY_SUMMARY,
          budgetTotals: null,
          unbudgetedNetExpenses: '0.00',
          categories: [],
        }),
      NO_ACCOUNTS,
    );
    renderApp('/financial?year=2026&month=12');

    expect(await screen.findByText(/Chưa có hoạt động trong tháng này/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Thêm giao dịch' })).toHaveAttribute(
      'href',
      '/transactions?new=1',
    );
    expect(await screen.findByRole('link', { name: 'Thêm tài khoản' })).toHaveAttribute(
      'href',
      '/accounts',
    );
    expect(screen.getByRole('link', { name: /Chưa có ngân sách/ })).toHaveAttribute(
      'href',
      '/budgets?tab=monthly&year=2026&month=12',
    );
    expect(await screen.findByText('Chưa có hoạt động trong tháng trước.')).toBeInTheDocument();
    expect(screen.getByText('Chưa có chi tiêu trong kỳ này.')).toBeInTheDocument();
  });
});
