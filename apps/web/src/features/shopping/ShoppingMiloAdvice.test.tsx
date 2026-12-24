import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAccessToken } from '@/lib/api-client';
import { ShoppingMiloAdvice } from './ShoppingMiloAdvice';

const ITEM_ID = '11111111-1111-4111-8111-111111111111';

function renderAdvice() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ShoppingMiloAdvice itemId={ITEM_ID} itemName="Tai nghe" />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  setAccessToken(null);
});

describe('ShoppingMiloAdvice', () => {
  it('does not call the AI endpoint until the user presses "Hỏi Milo"', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        itemId: ITEM_ID,
        verdict: 'BUY_NOW',
        impactSummary: {
          price: '2000000.00',
          balanceAfterPurchase: '3000000.00',
          balanceImpactPercent: '40.0',
          budgetRemainingAfter: '6000000.00',
          budgetImpactPercent: '40.0',
          upcomingHoliday: null,
        },
        miloAdvice: 'Bạn có thể mua ngay, số dư vẫn ổn.',
        miloMood: 'happy',
        cached: false,
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('jwt-1');

    renderAdvice();
    expect(fetchMock).not.toHaveBeenCalled();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Hỏi Milo về Tai nghe' }));

    expect(await screen.findByText('Mua được ngay')).toBeInTheDocument();
    expect(screen.getByText('Bạn có thể mua ngay, số dư vẫn ổn.')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(String(url)).toContain(`/shopping-items/${ITEM_ID}/ai-evaluate`);
    expect(init.method).toBe('POST');
  });

  it('shows the SAVE_WEEKLY verdict with the weekly saving target', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          itemId: ITEM_ID,
          verdict: 'SAVE_WEEKLY',
          weeklySavingTarget: '375000.00',
          impactSummary: {
            price: '2000000.00',
            balanceAfterPurchase: '-1500000.00',
            balanceImpactPercent: '400.0',
            budgetRemainingAfter: null,
            budgetImpactPercent: null,
            upcomingHoliday: null,
          },
          miloAdvice: 'Hãy tích 375.000đ mỗi tuần trong 4 tuần.',
          miloMood: 'warning',
          cached: false,
        }),
      ),
    );
    setAccessToken('jwt-1');

    renderAdvice();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Hỏi Milo về Tai nghe' }));

    expect(await screen.findByText('Tích góp từng tuần')).toBeInTheDocument();
    expect(screen.getByText(/tích 375\.000đ\/tuần/)).toBeInTheDocument();
  });

  it('surfaces an API error without crashing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json(
          { error: { code: 'RATE_LIMITED', message: 'slow down', details: null, requestId: 'r' } },
          { status: 429 },
        ),
      ),
    );
    setAccessToken('jwt-1');

    renderAdvice();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Hỏi Milo về Tai nghe' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/thao tác quá nhanh/i);
  });
});
