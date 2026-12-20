import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '@/app/App';
import {
  PREVIEW_LEDGER_UPDATED_EVENT,
  previewTransactionsKey,
} from '@/features/assistant/assistant-storage';
import { SESSION_STORAGE_KEY } from '@/features/auth/return-to';
import { toLocalDateKey } from './daily-budget';
import { dailyBudgetStorageKey } from './daily-budget-storage';
import { DEFAULT_INCLUDED_CATEGORY_IDS, type DailyBudgetConfig } from './types';

const MINH_SESSION = {
  id: 'preview-minh@example.com',
  email: 'minh@example.com',
  displayName: 'Minh',
};

const LAN_SESSION = {
  id: 'preview-lan@example.com',
  email: 'lan@example.com',
  displayName: 'Lan',
};

function setSession(session: typeof MINH_SESSION) {
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

function renderApp(initialPath = '/budgets', session = MINH_SESSION) {
  setSession(session);
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <App />
    </MemoryRouter>,
  );
}

function enabledConfig(overrides: Partial<DailyBudgetConfig> = {}): DailyBudgetConfig {
  return {
    enabled: true,
    totalAmount: 60_000,
    startDate: toLocalDateKey(),
    days: 2,
    includedCategoryIds: [...DEFAULT_INCLUDED_CATEGORY_IDS],
    updatedAt: '2026-12-19T00:00:00.000Z',
    ...overrides,
  };
}

function seedBudget(config: DailyBudgetConfig) {
  window.localStorage.setItem(dailyBudgetStorageKey(MINH_SESSION.id), JSON.stringify(config));
}

function seedSpending(amount: number, categoryId = 'food', transactionDate = toLocalDateKey()) {
  window.localStorage.setItem(
    previewTransactionsKey(MINH_SESSION.id),
    JSON.stringify([
      {
        type: 'EXPENSE',
        amount,
        categoryId,
        transactionDate,
      },
    ]),
  );
}

function emitLedgerUpdate() {
  act(() => {
    window.dispatchEvent(new Event(PREVIEW_LEDGER_UPDATED_EVENT));
  });
}

afterEach(() => {
  window.localStorage.clear();
});

describe('Daily budget feature visibility', () => {
  it('is disabled by default on /budgets and shows only the explanation plus enable control', () => {
    renderApp('/budgets');

    expect(screen.getByRole('heading', { level: 1, name: 'Ngân sách' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Hạn mức chi tiêu mỗi ngày' })).toBeInTheDocument();
    expect(screen.getByText('Đang tắt')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bật hạn mức chi tiêu' })).toBeInTheDocument();

    expect(
      screen.queryByRole('heading', { name: 'Thiết lập hạn mức chi tiêu' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Tóm tắt hạn mức ngày' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Lịch hạn mức chi tiêu' })).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('keeps the Dashboard widget hidden while the feature is off', () => {
    renderApp('/dashboard');

    expect(
      screen.queryByRole('heading', { name: 'Hạn mức chi tiêu hôm nay' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Xem lịch ngân sách/ })).not.toBeInTheDocument();
  });

  it('navigates from the sidebar Ngân sách link to /budgets', async () => {
    const user = userEvent.setup();
    renderApp('/dashboard');

    await user.click(screen.getByRole('link', { name: 'Ngân sách' }));

    expect(screen.getByRole('heading', { level: 1, name: 'Ngân sách' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ngân sách' })).toHaveAttribute('aria-current', 'page');
  });
});

describe('Daily budget enable and configuration flow', () => {
  it('enables the feature with defaults and persists it for the signed-in user', async () => {
    const user = userEvent.setup();
    renderApp('/budgets');

    await user.click(screen.getByRole('button', { name: 'Bật hạn mức chi tiêu' }));

    expect(screen.getByRole('heading', { name: 'Thiết lập hạn mức chi tiêu' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Tóm tắt hạn mức ngày' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Lịch hạn mức chi tiêu' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Đã bật hạn mức chi tiêu mỗi ngày.');

    const summary = screen.getByRole('region', { name: 'Tóm tắt hạn mức ngày' });
    const todayCard = within(summary).getByRole('group', { name: 'Hạn mức hôm nay' });
    expect(within(todayCard).getByText('66.667đ')).toBeInTheDocument();
    expect(within(todayCard).getByText('Trung bình 66.666đ/ngày · 30 ngày')).toBeInTheDocument();

    const stored = JSON.parse(
      window.localStorage.getItem(dailyBudgetStorageKey(MINH_SESSION.id)) ?? 'null',
    );
    expect(stored).toMatchObject({
      enabled: true,
      totalAmount: 2_000_000,
      days: 30,
    });
  });

  it('saves 60.000đ over 2 days, shows 30.000đ/day, and rebalances the next day to 10.000đ after 50.000đ spending', async () => {
    const user = userEvent.setup();
    renderApp('/budgets');

    await user.click(screen.getByRole('button', { name: 'Bật hạn mức chi tiêu' }));

    const amountInput = screen.getByLabelText('Tổng ngân sách');
    await user.clear(amountInput);
    await user.type(amountInput, '60000');
    expect(amountInput).toHaveValue('60.000');

    fireEvent.change(screen.getByLabelText('Số ngày'), { target: { value: '2' } });
    expect(screen.getByLabelText('Số ngày')).toHaveValue(2);

    await user.click(screen.getByRole('button', { name: 'Lưu thiết lập' }));

    const summary = screen.getByRole('region', { name: 'Tóm tắt hạn mức ngày' });
    expect(
      within(within(summary).getByRole('group', { name: 'Hạn mức hôm nay' })).getByText('30.000đ'),
    ).toBeInTheDocument();
    expect(
      within(within(summary).getByRole('group', { name: 'Ngày mai' })).getByText('30.000đ'),
    ).toBeInTheDocument();

    const stored = JSON.parse(
      window.localStorage.getItem(dailyBudgetStorageKey(MINH_SESSION.id)) ?? 'null',
    );
    expect(stored).toMatchObject({
      enabled: true,
      totalAmount: 60_000,
      days: 2,
      startDate: toLocalDateKey(),
    });

    seedSpending(50_000);
    emitLedgerUpdate();

    const updatedSummary = screen.getByRole('region', { name: 'Tóm tắt hạn mức ngày' });
    const spentCard = within(updatedSummary).getByRole('group', { name: 'Đã chi hôm nay' });
    expect(within(spentCard).getByText('50.000đ')).toBeInTheDocument();
    expect(within(spentCard).getByText('Vượt 20.000đ')).toBeInTheDocument();

    const tomorrowCard = within(updatedSummary).getByRole('group', { name: 'Ngày mai' });
    expect(within(tomorrowCard).getByText('10.000đ')).toBeInTheDocument();
    expect(within(tomorrowCard).getByText('Đã điều chỉnh từ 30.000đ')).toBeInTheDocument();

    const reminder = screen.getByRole('region', { name: 'Nhắc nhở hạn mức ngày' });
    expect(within(reminder).getByText('Hôm nay đã vượt hạn mức 20.000đ')).toBeInTheDocument();
    expect(within(reminder).getByText(/Ngày mai .* còn 10\.000đ\/ngày/)).toBeInTheDocument();

    const todayCell = document.querySelector(`[data-date="${toLocalDateKey()}"]`);
    expect(todayCell).not.toBeNull();
    expect(todayCell).toHaveAttribute('aria-label', expect.stringContaining('hạn mức 30.000đ'));
    expect(todayCell).toHaveAttribute('aria-label', expect.stringContaining('đã chi 50.000đ'));
    expect(todayCell).toHaveAttribute(
      'aria-label',
      expect.stringContaining('vượt hạn mức 20.000đ'),
    );
  });

  it('turns the feature back off and hides the calendar and overview', async () => {
    const user = userEvent.setup();
    seedBudget(enabledConfig());
    renderApp('/budgets');

    expect(screen.getByRole('region', { name: 'Lịch hạn mức chi tiêu' })).toBeInTheDocument();

    await user.click(screen.getByRole('switch', { name: 'Bật hạn mức chi tiêu mỗi ngày' }));

    expect(screen.getByRole('heading', { name: 'Hạn mức chi tiêu mỗi ngày' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Tóm tắt hạn mức ngày' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Lịch hạn mức chi tiêu' })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Đã tắt hạn mức chi tiêu mỗi ngày.');

    const stored = JSON.parse(
      window.localStorage.getItem(dailyBudgetStorageKey(MINH_SESSION.id)) ?? 'null',
    );
    expect(stored.enabled).toBe(false);
  });

  it('isolates saved budget settings per signed-in user', () => {
    seedBudget(enabledConfig({ totalAmount: 2_000_000, days: 30 }));

    const first = renderApp('/dashboard', MINH_SESSION);
    expect(screen.getByRole('heading', { name: 'Hạn mức chi tiêu hôm nay' })).toBeInTheDocument();
    first.unmount();

    renderApp('/dashboard', LAN_SESSION);
    expect(
      screen.queryByRole('heading', { name: 'Hạn mức chi tiêu hôm nay' }),
    ).not.toBeInTheDocument();
  });
});

describe('Dashboard daily-budget widget', () => {
  it('appears only when enabled and shows today/tomorrow allowances linked to /budgets', () => {
    seedBudget(enabledConfig());
    renderApp('/dashboard');

    const widget = screen.getByRole('region', { name: 'Hạn mức chi tiêu hôm nay' });
    expect(within(widget).getByText('Hạn mức hôm nay')).toBeInTheDocument();
    expect(within(widget).getByText('Đã chi hôm nay')).toBeInTheDocument();
    expect(widget).toHaveTextContent('30.000đ');
    const link = within(widget).getByRole('link', { name: /Xem lịch ngân sách/ });
    expect(link).toHaveAttribute('href', '/budgets');
  });

  it('updates live when confirmed Assistant spending exceeds today’s allowance', () => {
    seedBudget(enabledConfig());
    renderApp('/dashboard');

    const widget = screen.getByRole('region', { name: 'Hạn mức chi tiêu hôm nay' });
    expect(widget).toHaveTextContent('Còn lại hôm nay');
    expect(widget).not.toHaveTextContent('Vượt hôm nay');

    seedSpending(50_000, 'food');
    emitLedgerUpdate();

    const updatedWidget = screen.getByRole('region', { name: 'Hạn mức chi tiêu hôm nay' });
    expect(within(updatedWidget).getByText('Vượt hôm nay')).toBeInTheDocument();
    expect(updatedWidget).toHaveTextContent('20.000đ');
    expect(updatedWidget).toHaveTextContent(/Ngày mai được điều chỉnh còn 10\.000đ\/ngày/);
  });
});
