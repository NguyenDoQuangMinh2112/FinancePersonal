import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/App';
import { SESSION_STORAGE_KEY } from '@/features/auth/return-to';
import { setAccessToken } from '@/lib/api-client';
import { ANNUAL_REPORT, monthlyReport } from './report-fixtures';

const SESSION = { id: 'preview-minh@example.com', email: 'minh@example.com', displayName: 'Minh' };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function apiError(status: number, code: string): Response {
  return json({ error: { code, message: code, details: null, requestId: 'req_test' } }, status);
}

type Handler = (method: string, url: URL, init?: RequestInit) => Response | undefined;

function stubApi(handler: Handler) {
  const calls: Array<{ method: string; path: string; init?: RequestInit }> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      const method = init?.method ?? 'GET';
      calls.push({ method, path: `${url.pathname}${url.search}`, init });
      return handler(method, url, init) ?? apiError(404, 'NOT_FOUND');
    }),
  );
  return calls;
}

/** Monthly/annual JSON for any requested period; `/export` is left to the caller. */
const reportsApi: Handler = (method, url) => {
  if (method !== 'GET') return undefined;
  const year = Number(url.searchParams.get('year'));
  if (url.pathname === '/api/v1/reports/monthly') {
    const month = Number(url.searchParams.get('month'));
    return json(
      month === 11
        ? monthlyReport(year, month, {
            summary: { ...monthlyReport(year, month).summary, income: '18000000.00' },
          })
        : monthlyReport(year, month),
    );
  }
  if (url.pathname === '/api/v1/reports/annual') return json(ANNUAL_REPORT);
  return undefined;
};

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

// jsdom has no object URLs; the download helper only needs stable stubs.
const createObjectURL = vi.fn(() => 'blob:report');
URL.createObjectURL = createObjectURL;
URL.revokeObjectURL = vi.fn();

afterEach(() => {
  window.localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  setAccessToken(null);
});

describe('Reports page', () => {
  it('offers the email digest from the report header', async () => {
    stubApi(reportsApi);
    renderApp('/reports?tab=monthly&year=2026&month=12');

    expect(screen.getByRole('link', { name: 'Nhận báo cáo qua email' })).toHaveAttribute(
      'href',
      '/settings?tab=notifications#email-digest',
    );
    await screen.findByRole('region', { name: 'Tổng quan tháng 12/2026' });
  });

  it('shows the monthly report and keeps tab and period in the URL', async () => {
    stubApi(reportsApi);
    const user = userEvent.setup();
    renderApp('/reports?tab=monthly&year=2026&month=12');

    expect(screen.getByRole('heading', { level: 1, name: 'Báo cáo' })).toBeInTheDocument();
    const kpis = await screen.findByRole('region', { name: 'Tổng quan tháng 12/2026' });
    expect(within(kpis).getByText('20.000.000đ')).toBeInTheDocument();
    expect(within(kpis).getByText('+16.700.000đ')).toBeInTheDocument();
    expect(within(kpis).getByText('Chi 3.500.000đ · Hoàn 200.000đ')).toBeInTheDocument();

    expect(screen.getByText('Chi tiêu ngoài ngân sách: 500.000đ')).toBeInTheDocument();
    // Guidance: page intro and how the budget comparison and planned savings are computed.
    expect(screen.getByRole('region', { name: 'Hướng dẫn nhanh' })).toHaveTextContent(
      'Báo cáo tổng hợp thu, chi và tiết kiệm',
    );
    expect(
      screen.getByRole('button', { name: 'Giải thích: So sánh ngân sách' }),
    ).toHaveAccessibleDescription(/Tỷ lệ sử dụng = Thực tế ÷ Kế hoạch/);
    expect(
      within(kpis).getByRole('button', { name: 'Giải thích: Tiết kiệm kế hoạch' }),
    ).toHaveAccessibleDescription(/mục tiêu năm theo số tiền/);
    expect(
      screen.getByText('Phần chi ở các danh mục chưa có hạn mức trong tháng này.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xem theo danh mục' })).toHaveAttribute(
      'href',
      '/budgets?tab=monthly&year=2026&month=12',
    );
    const refundRow = screen.getByRole('row', { name: /Mua sắm/ });
    expect(within(refundRow).getByText('Hoàn tiền ròng')).toBeInTheDocument();
    expect(within(refundRow).getByText('-200.000đ')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Tháng trước' }));
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/reports?tab=monthly&year=2026&month=11',
    );
    expect(
      within(await screen.findByRole('region', { name: 'Tổng quan tháng 11/2026' })).getByText(
        '18.000.000đ',
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Năm' }));
    expect(screen.getByRole('tab', { name: 'Năm' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('location')).toHaveTextContent('tab=annual&year=2026');
    const annual = await screen.findByRole('region', { name: 'Tổng quan năm 2026' });
    expect(within(annual).getByText('-20.000.000đ')).toBeInTheDocument();
    const monthRow = (month: number) =>
      screen.getByRole('button', { name: `Xem báo cáo tháng ${month}/2026` }).closest('tr')!;
    expect(within(monthRow(3)).getByText('Tốt nhất')).toBeVisible();
    expect(within(monthRow(7)).getByText('Kém nhất')).toBeVisible();
    expect(within(monthRow(1)).queryByText(/Tốt nhất|Kém nhất/)).toBeNull();
    expect(screen.getByText('Tiết kiệm mua xe')).toBeInTheDocument();
    expect(screen.getByText('30.000.000đ / 50.000.000đ')).toBeInTheDocument();
    expect(
      within(annual).getByRole('button', { name: 'Giải thích: Mục tiêu tiết kiệm năm' }),
    ).toHaveAccessibleDescription(/tiết kiệm thực tế từ đầu năm đến nay ÷ mục tiêu/);

    await user.click(screen.getByRole('button', { name: 'Xem báo cáo tháng 3/2026' }));
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/reports?tab=monthly&year=2026&month=3',
    );
    expect(await screen.findByRole('region', { name: 'Tổng quan tháng 3/2026' })).toBeVisible();
  });

  it('points an empty year and empty goal lists to their next step', async () => {
    const emptyYear = {
      ...ANNUAL_REPORT,
      summary: { ...ANNUAL_REPORT.summary, transactionCount: 0 },
      annualGoals: [],
      savingsGoals: [],
    };
    stubApi((method, url, init) =>
      url.pathname === '/api/v1/reports/annual' ? json(emptyYear) : reportsApi(method, url, init),
    );
    renderApp('/reports?tab=annual&year=2026');

    await screen.findByRole('region', { name: 'Tổng quan năm 2026' });
    expect(screen.getByRole('link', { name: 'Thêm giao dịch' })).toHaveAttribute(
      'href',
      '/transactions?new=1',
    );
    expect(screen.getByRole('link', { name: 'Tạo mục tiêu năm' })).toHaveAttribute(
      'href',
      '/goals',
    );
    expect(screen.getByRole('link', { name: 'Tạo quỹ tiết kiệm' })).toHaveAttribute(
      'href',
      '/savings',
    );
  });

  it('downloads exports with the session token, retrying once after a refresh', async () => {
    let exportAttempts = 0;
    const calls = stubApi((method, url, init) => {
      if (url.pathname === '/api/v1/auth/refresh') return json({ accessToken: 'jwt-2' });
      if (url.pathname === '/api/v1/reports/monthly/export') {
        if (url.searchParams.get('format') === 'pdf') return apiError(500, 'INTERNAL_ERROR');
        exportAttempts += 1;
        const auth = new Headers(init?.headers).get('Authorization');
        if (auth !== 'Bearer jwt-2') return apiError(401, 'TOKEN_EXPIRED');
        return new Response('xlsx-bytes', {
          status: 200,
          headers: { 'Content-Disposition': 'attachment; filename="bao-cao-2026-12.xlsx"' },
        });
      }
      return reportsApi(method, url, init);
    });
    const downloads: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloads.push(this.download);
    });
    const user = userEvent.setup();
    renderApp('/reports?year=2026&month=12');
    await screen.findByRole('region', { name: 'Tổng quan tháng 12/2026' });
    setAccessToken('jwt-1');

    await user.click(screen.getByRole('button', { name: 'Xuất Excel' }));
    expect(await screen.findByText('Đã tải báo cáo Excel.')).toBeInTheDocument();
    expect(exportAttempts).toBe(2);
    expect(downloads).toEqual(['bao-cao-2026-12.xlsx']);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const exportCalls = calls.filter((call) => call.path.includes('/export'));
    expect(exportCalls[0]?.path).toBe(
      '/api/v1/reports/monthly/export?year=2026&format=xlsx&month=12',
    );
    expect(new Headers(exportCalls[0]?.init?.headers).get('Authorization')).toBe('Bearer jwt-1');
    expect(exportCalls[0]?.init?.credentials).toBe('include');

    await user.click(screen.getByRole('button', { name: 'Xuất PDF' }));
    expect(
      await screen.findByText('Máy chủ gặp sự cố. Vui lòng thử lại sau ít phút.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Xuất PDF' })).toBeEnabled());
    expect(downloads).toHaveLength(1);
  });

  it('runs "Milo phân tích" on demand and shows the cached insight card', async () => {
    const calls = stubApi((method, url) => {
      if (method === 'POST' && url.pathname === '/api/v1/reports/ai-insights') {
        return json({
          month: '2026-12',
          dataHash: 'a'.repeat(64),
          cached: false,
          headline: 'Tháng 12 tiết kiệm tốt',
          highlights: ['Thu 20 triệu', 'Chi 8 triệu', 'Tiết kiệm 12 triệu'],
          actionableTips: ['Duy trì nhịp chi', 'Đặt hạn mức ăn uống'],
          miloMood: 'happy',
          metrics: {
            totalIncome: '20000000.00',
            totalExpense: '8000000.00',
            netSavings: '12000000.00',
            savingsRatePercent: '60.0',
            burnRatePerDay: '347826.08',
            projectedMonthEndExpense: '10782608.48',
            daysElapsed: 23,
            daysInMonth: 31,
            previousMonthExpense: null,
            expenseChangePercent: null,
            topCategories: [],
            spikes: [],
          },
        });
      }
      return reportsApi(method, url);
    });
    const user = userEvent.setup();
    renderApp('/reports?year=2026&month=12');
    await screen.findByRole('region', { name: 'Tổng quan tháng 12/2026' });
    setAccessToken('jwt-1');

    // No AI call happens on page load.
    expect(calls.some((call) => call.path.includes('/reports/ai-insights'))).toBe(false);

    await user.click(screen.getByRole('button', { name: /Milo phân tích tháng này/ }));
    expect(await screen.findByText('Tháng 12 tiết kiệm tốt')).toBeInTheDocument();
    expect(screen.getByText('Thu 20 triệu')).toBeInTheDocument();
    expect(screen.getByText('Duy trì nhịp chi')).toBeInTheDocument();
    const aiCall = calls.find((call) => call.path.includes('/reports/ai-insights'));
    expect(aiCall?.method).toBe('POST');
    expect(JSON.parse(String(aiCall?.init?.body))).toEqual({ month: '2026-12' });
  });
});
