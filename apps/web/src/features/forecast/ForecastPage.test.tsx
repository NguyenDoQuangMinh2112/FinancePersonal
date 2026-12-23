import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ForecastMonthDto, ForecastResponseDto } from '@finmate/contracts';
import { App } from '@/app/App';
import { SESSION_STORAGE_KEY } from '@/features/auth/return-to';

const SESSION = { id: 'preview-minh@example.com', email: 'minh@example.com', displayName: 'Minh' };

function month(key: string, closing: string, overrides: Partial<ForecastMonthDto> = {}) {
  return {
    month: key,
    openingLiquidBalance: '10000000.00',
    baselineIncome: '15000000.00',
    baselineExpenses: '12000000.00',
    plannedShopping: '0.00',
    plannedEvents: '0.00',
    adjustmentIncome: '0.00',
    adjustmentExpenses: '0.00',
    totalIncome: '15000000.00',
    totalExpenses: '12000000.00',
    netCashFlow: '3000000.00',
    closingLiquidBalance: closing,
    negativeCashFlow: false,
    ...overrides,
  };
}

const RESULT: ForecastResponseDto = {
  currency: 'VND',
  horizon: {
    startMonth: '2027-01',
    horizonMonths: 12,
    startDate: '2027-01-01',
    endDate: '2027-12-31',
  },
  assumptions: {
    baselineMode: 'TRAILING_3_MONTHS',
    trailingMonths: ['2026-09', '2026-10', '2026-11'],
    monthlyIncome: '15000000.00',
    monthlyExpenses: '12000000.00',
    openingLiquidBalance: '10000000.00',
    openingLiquidBalanceSource: 'DERIVED_CURRENT',
    includePlannedShopping: true,
    includePlannedEvents: true,
    safetyBuffer: '0.00',
  },
  months: [
    month('2027-01', '13000000.00'),
    month('2027-02', '-500000.00', {
      totalExpenses: '28500000.00',
      netCashFlow: '-13500000.00',
      negativeCashFlow: true,
    }),
  ],
  totals: {
    income: '30000000.00',
    expenses: '40500000.00',
    netCashFlow: '-10500000.00',
    plannedShopping: '0.00',
    plannedEvents: '0.00',
    adjustmentIncome: '0.00',
    adjustmentExpenses: '0.00',
    endingLiquidBalance: '-500000.00',
    minimumLiquidBalance: '-500000.00',
    negativeCashFlowMonths: ['2027-02'],
  },
  annualAssessment: [
    {
      year: 2027,
      annualSavingsTarget: '36000000.00',
      projectedAnnualSavings: '30000000.00',
      attainmentPercent: '83.33',
      variance: '-6000000.00',
      complete: true,
    },
  ],
  unscheduledShoppingTotal: '0.00',
  warnings: [
    {
      code: 'NEGATIVE_BALANCE',
      month: '2027-02',
      message: 'Projected closing balance is negative.',
    },
  ],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Stubs `fetch`; every simulate call answers with `respond(body)` (default: RESULT). */
function stubSimulate(respond: (body: unknown) => Response = () => json(RESULT)) {
  const bodies: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      if (init?.method === 'POST' && url.pathname === '/api/v1/forecast/simulate') {
        const body: unknown = JSON.parse(String(init.body));
        bodies.push(body);
        return respond(body);
      }
      return json({ error: { code: 'NOT_FOUND', message: 'x', details: null } }, 404);
    }),
  );
  return bodies;
}

function renderForecast() {
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(SESSION));
  return render(
    <MemoryRouter initialEntries={['/forecast']}>
      <App />
    </MemoryRouter>,
  );
}

afterEach(() => {
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe('Forecast page', () => {
  it('shows the error state instead of crashing when the API answers with an empty body', async () => {
    stubSimulate(() => new Response(null, { status: 200 }));
    renderForecast();

    expect(await screen.findByText('Không thể chạy dự báo. Vui lòng thử lại.')).toBeInTheDocument();
  });

  it('runs the default scenario on load and labels the results as an estimate', async () => {
    const bodies = stubSimulate();
    renderForecast();

    expect(await screen.findByText('Ước tính — không phải số liệu thực tế')).toBeInTheDocument();
    expect(bodies).toEqual([
      {
        horizonMonths: 12,
        baselineMode: 'TRAILING_3_MONTHS',
        includePlannedShopping: true,
        includePlannedEvents: true,
        safetyBuffer: '0.00',
        adjustments: [],
      },
    ]);
    expect(screen.getByRole('heading', { level: 1, name: 'Dự báo tài chính' })).toBeInTheDocument();
    expect(screen.getAllByText('-500.000đ').length).toBeGreaterThan(0);
    expect(screen.getByText('Tháng 2/2027: số dư khả dụng dự kiến bị âm.')).toBeInTheDocument();
    expect(screen.getByText('Còn thiếu 6.000.000đ')).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getByRole('rowheader', { name: /Tháng 2\/2027/ })).toBeInTheDocument();
    expect(
      screen.getByText('Trung bình Tháng 9/2026, Tháng 10/2026, Tháng 11/2026'),
    ).toBeInTheDocument();
  });

  it('explains each input and previews the custom baseline and adjustments before running', async () => {
    const bodies = stubSimulate();
    const user = userEvent.setup();
    renderForecast();
    await screen.findByText('Ước tính — không phải số liệu thực tế');

    expect(screen.getByRole('region', { name: 'Hướng dẫn nhanh' })).toHaveTextContent(
      'Lập kế hoạch cho các tháng tới',
    );
    expect(screen.getByLabelText('Khoảng dự báo')).toHaveAccessibleDescription(
      'Bắt đầu từ Tháng 1/2027. Đổi lựa chọn là dự báo chạy lại ngay.',
    );
    // The hint shows the balance the server derived from the accounts on the last run.
    expect(screen.getByLabelText('Số dư khả dụng đầu kỳ')).toHaveAccessibleDescription(
      'Để trống để dùng số dư hiện tại của các tài khoản (10.000.000đ).',
    );
    expect(
      screen.getByRole('checkbox', { name: 'Bao gồm mua sắm dự kiến' }),
    ).toHaveAccessibleDescription(/ngày dự kiến mua/);

    // Custom baseline is prefilled from the last run (15M income, 12M expenses): 3M/month × 12.
    await user.click(screen.getByRole('button', { name: 'Tùy chỉnh' }));
    expect(screen.getByLabelText(/Thu nhập hằng tháng/)).toHaveAccessibleDescription(
      /nhập 0 nếu không có/,
    );
    expect(
      await screen.findByText(
        'Mỗi tháng dư 3.000.000đ, tức dư 36.000.000đ sau 12 tháng (chưa tính mua sắm, sự kiện và điều chỉnh).',
      ),
    ).toBeInTheDocument();

    // A monthly preset spans the whole horizon, so its total is amount × 12.
    await user.click(screen.getByRole('button', { name: 'Tiết kiệm thêm mỗi tháng' }));
    await user.type(screen.getByLabelText('Số tiền điều chỉnh 1'), '2000000');
    expect(
      screen.getByText(
        'Chi thêm 2.000.000đ × 12 tháng = 24.000.000đ (Tháng 1/2027 – Tháng 12/2027).',
      ),
    ).toBeInTheDocument();
    // Previews never run the forecast on their own.
    expect(bodies).toHaveLength(2);
  });

  it('sends custom baseline and adjustments, and marks edited results as stale until re-run', async () => {
    const bodies = stubSimulate();
    const user = userEvent.setup();
    renderForecast();
    await screen.findByText('Ước tính — không phải số liệu thực tế');

    // Switching the baseline mode re-runs immediately, prefilled from the last baseline.
    await user.click(screen.getByRole('button', { name: 'Tùy chỉnh' }));
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toMatchObject({
      baselineMode: 'CUSTOM',
      customMonthlyIncome: '15000000.00',
      customMonthlyExpenses: '12000000.00',
    });

    await user.click(screen.getByRole('button', { name: 'Chuyến du lịch thêm' }));
    await user.type(screen.getByLabelText('Số tiền điều chỉnh 1'), '20000000');
    await user.selectOptions(screen.getByLabelText('Tháng bắt đầu 1'), '2027-03');
    expect(screen.getByText('Kết quả cũ — chạy lại để cập nhật')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Chạy dự báo' }));
    await waitFor(() => expect(bodies).toHaveLength(3));
    expect(bodies[2]).toMatchObject({
      adjustments: [
        {
          label: 'Chuyến du lịch thêm',
          direction: 'EXPENSE',
          amount: '20000000.00',
          startMonth: '2027-03',
          endMonth: null,
        },
      ],
    });
    await waitFor(() =>
      expect(screen.queryByText('Kết quả cũ — chạy lại để cập nhật')).not.toBeInTheDocument(),
    );
  });

  it('blocks invalid rows client-side and maps server 422 issues to fields', async () => {
    let reject = false;
    const bodies = stubSimulate(() =>
      reject
        ? json(
            {
              error: {
                code: 'VALIDATION_ERROR',
                message: 'Request validation failed.',
                details: {
                  issues: [
                    {
                      path: 'adjustments.0.startMonth',
                      message: 'startMonth must be within the forecast horizon.',
                      code: 'custom',
                    },
                  ],
                },
              },
            },
            422,
          )
        : json(RESULT),
    );
    const user = userEvent.setup();
    renderForecast();
    await screen.findByText('Ước tính — không phải số liệu thực tế');

    await user.click(screen.getByRole('button', { name: 'Thêm điều chỉnh' }));
    await user.click(screen.getByRole('button', { name: 'Chạy dự báo' }));
    expect(screen.getByText('Nhập tên điều chỉnh (tối đa 80 ký tự).')).toBeInTheDocument();
    expect(screen.getByText('Nhập số tiền lớn hơn 0đ.')).toBeInTheDocument();
    expect(screen.getByText('Dữ liệu chưa hợp lệ')).toBeInTheDocument();
    expect(bodies).toHaveLength(1);

    await user.type(screen.getByLabelText('Tên điều chỉnh 1'), 'Sửa xe');
    await user.type(screen.getByLabelText('Số tiền điều chỉnh 1'), '3000000');
    reject = true;
    await user.click(screen.getByRole('button', { name: 'Chạy dự báo' }));

    expect(await screen.findByText('Chọn tháng bắt đầu trong khoảng dự báo.')).toBeInTheDocument();
    expect(bodies).toHaveLength(2);
    // The previous results stay on screen, marked stale.
    expect(screen.getByText('Kết quả cũ — chạy lại để cập nhật')).toBeInTheDocument();
  });
});
