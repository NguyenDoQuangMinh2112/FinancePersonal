import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '@/app/App';
import { previewTransactionsKey } from '@/features/assistant/assistant-storage';
import { SESSION_STORAGE_KEY } from '@/features/auth/return-to';
import { dailyBudgetStorageKey } from '@/features/budget/daily-budget-storage';
import { toLocalDateKey } from '@/features/budget/daily-budget';
import { DEFAULT_INCLUDED_CATEGORY_IDS } from '@/features/budget/types';
import { BudgetOverrunBanner } from './BudgetOverrunBanner';
import { SavingsGoalCelebrationModal } from './SavingsGoalCelebrationModal';
import { TransactionsEmptyState } from './TransactionsEmptyState';

const MINH_SESSION = {
  id: 'preview-minh@example.com',
  email: 'minh@example.com',
  displayName: 'Minh',
};

function renderApp(initialPath: string) {
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(MINH_SESSION));
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <App />
    </MemoryRouter>,
  );
}

afterEach(() => {
  window.localStorage.clear();
});

describe('Milo integration examples', () => {
  it('renders the sleeping Milo inside the transactions empty state', () => {
    render(
      <TransactionsEmptyState
        title="Chưa có giao dịch nào"
        description="Thêm giao dịch đầu tiên để bắt đầu nhé."
      />,
    );

    expect(screen.getByRole('img', { name: 'Milo đang ngủ' })).toHaveAttribute(
      'src',
      '/milo/SLEEPING.png',
    );
    expect(screen.getByText('Chưa có giao dịch nào')).toBeInTheDocument();
  });

  it('renders the warning Milo with a speech bubble in the budget overrun banner', () => {
    render(<BudgetOverrunBanner speechBubble="Vượt hạn mức rồi!" />);

    const banner = screen.getByRole('region', { name: 'Cảnh báo vượt ngân sách' });
    expect(within(banner).getByRole('img', { name: 'Milo cảnh báo' })).toHaveAttribute(
      'src',
      '/milo/WARNING.png',
    );
    expect(within(banner).getByText('Vượt hạn mức rồi!')).toBeInTheDocument();
  });

  it('renders the celebration Milo inside the savings goal modal', () => {
    render(
      <SavingsGoalCelebrationModal
        goalName="Du lịch Đà Lạt"
        targetAmount={20_000_000}
        onClose={() => undefined}
      />,
    );

    const dialog = screen.getByRole('dialog', {
      name: 'Chúc mừng! Mục tiêu tiết kiệm đã hoàn thành',
    });
    expect(within(dialog).getByRole('img', { name: 'Milo đang ăn mừng' })).toHaveAttribute(
      'src',
      '/milo/CELEBRATION.png',
    );
    expect(dialog).toHaveTextContent('Du lịch Đà Lạt');
    expect(dialog).toHaveTextContent('20.000.000');
  });
});

describe('Milo real screen integrations', () => {
  it('shows the sleeping empty state on a savings fund with no transactions', async () => {
    const user = userEvent.setup();
    renderApp('/savings');

    await user.click(screen.getByRole('button', { name: 'Tạo quỹ tiết kiệm' }));
    const formDialog = screen.getByRole('dialog', { name: 'Tạo quỹ tiết kiệm' });
    await user.type(within(formDialog).getByLabelText(/Tên quỹ/), 'Mua xe đạp');
    await user.type(within(formDialog).getByLabelText(/Số tiền mục tiêu/), '8000000');
    await user.click(within(formDialog).getByRole('button', { name: 'Lưu quỹ' }));

    const fundCard = screen.getByRole('article', { name: 'Mua xe đạp' });
    await user.click(within(fundCard).getByRole('link', { name: 'Xem chi tiết' }));

    expect(await screen.findByText('Chưa có giao dịch nào')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Milo đang ngủ' })).toHaveAttribute(
      'src',
      '/milo/SLEEPING.png',
    );
    expect(screen.getByRole('button', { name: 'Nạp khoản đầu tiên' })).toBeInTheDocument();
  });

  it('shows the warning Milo banner on /budgets when today exceeds the daily allowance', () => {
    const today = toLocalDateKey();
    window.localStorage.setItem(
      dailyBudgetStorageKey(MINH_SESSION.id),
      JSON.stringify({
        enabled: true,
        totalAmount: 60_000,
        startDate: today,
        days: 2,
        includedCategoryIds: [...DEFAULT_INCLUDED_CATEGORY_IDS],
        updatedAt: '2026-12-19T00:00:00.000Z',
      }),
    );
    window.localStorage.setItem(
      previewTransactionsKey(MINH_SESSION.id),
      JSON.stringify([
        { type: 'EXPENSE', amount: 50_000, categoryId: 'food', transactionDate: today },
      ]),
    );

    renderApp('/budgets');

    const reminder = screen.getByRole('region', { name: 'Nhắc nhở hạn mức ngày' });
    expect(within(reminder).getByRole('img', { name: 'Milo cảnh báo' })).toHaveAttribute(
      'src',
      '/milo/WARNING.png',
    );
    expect(within(reminder).getByText(/Hôm nay mình vượt .*20\.000/)).toBeInTheDocument();
  });

  it('opens the celebration modal when a savings contribution reaches the goal', async () => {
    const user = userEvent.setup();
    renderApp('/savings');

    const emergency = screen.getByRole('article', { name: 'Quỹ khẩn cấp' });
    await user.click(within(emergency).getByRole('link', { name: 'Xem chi tiết' }));

    await user.click(screen.getByRole('button', { name: 'Nạp tiền' }));
    const entryDialog = screen.getByRole('dialog', { name: 'Nạp tiền vào quỹ' });
    await user.type(within(entryDialog).getByLabelText(/Số tiền/), '30000000');
    await user.click(within(entryDialog).getByRole('button', { name: 'Xác nhận nạp' }));

    const celebration = screen.getByRole('dialog', {
      name: 'Chúc mừng! Mục tiêu tiết kiệm đã hoàn thành',
    });
    expect(within(celebration).getByRole('img', { name: 'Milo đang ăn mừng' })).toHaveAttribute(
      'src',
      '/milo/CELEBRATION.png',
    );
    expect(within(celebration).getByText(/Quỹ khẩn cấp/)).toBeInTheDocument();

    await user.click(within(celebration).getByRole('button', { name: 'Tuyệt vời!' }));
    expect(
      screen.queryByRole('dialog', { name: 'Chúc mừng! Mục tiêu tiết kiệm đã hoàn thành' }),
    ).not.toBeInTheDocument();
  });
});
