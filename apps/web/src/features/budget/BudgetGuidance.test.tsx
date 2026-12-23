import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { CategoryDto } from '@finmate/contracts';
import { BudgetFormModal } from './BudgetFormModal';
import { BudgetSettingsCard } from './BudgetSettingsCard';
import type { DailyBudgetConfig } from './types';

const FOOD_ID = '11111111-1111-4111-8111-111111111111';

const CATEGORIES: CategoryDto[] = [
  {
    id: FOOD_ID,
    kind: 'EXPENSE',
    name: 'Ăn uống',
    icon: null,
    color: null,
    isSystem: true,
    isArchived: false,
    sortOrder: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

const DAILY_CONFIG: DailyBudgetConfig = {
  enabled: true,
  totalAmount: 2_000_000,
  startDate: '2027-03-01',
  days: 30,
  includedCategoryIds: [FOOD_ID],
  updatedAt: '2027-03-01T00:00:00.000Z',
};

function bannerWith(text: RegExp): HTMLElement {
  const banner = screen.getByText(text).closest<HTMLElement>('[data-slot="alert-banner"]');
  expect(banner).not.toBeNull();
  return banner!;
}

function renderBudgetForm(onSubmit = vi.fn()) {
  return render(
    <BudgetFormModal
      mode="create"
      year={2027}
      month={3}
      categories={CATEGORIES}
      initialNotes={null}
      initialItems={[]}
      submitting={false}
      serverError={null}
      onClose={vi.fn()}
      onSubmit={onSubmit}
    />,
  );
}

function renderDailySettings(onSave = vi.fn()) {
  return render(
    <BudgetSettingsCard
      config={DAILY_CONFIG}
      categories={[{ id: FOOD_ID, name: 'Ăn uống' }]}
      defaultStartDate="2027-03-01"
      onSave={onSave}
      onDisable={vi.fn()}
    />,
  );
}

describe('Monthly budget form guidance', () => {
  it('explains the fields and previews each limit per day of the selected month', async () => {
    const user = userEvent.setup();
    renderBudgetForm();

    expect(screen.getByLabelText('Ghi chú')).toHaveAccessibleDescription(/Không bắt buộc/);
    expect(
      screen.getByRole('group', { name: 'Các khoản chi trong tháng' }),
    ).toHaveAccessibleDescription(/số tiền tối đa bạn định chi/);
    expect(screen.queryByText('Xem trước')).not.toBeInTheDocument();
    expect(screen.getByText('Sau khi lưu')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Danh mục khoản 1'), FOOD_ID);
    await user.type(screen.getByLabelText('Số tiền kế hoạch khoản 1'), '3100000');

    const banner = bannerWith(/Tháng 3\/2027 có 31 ngày/);
    expect(within(banner).getByText('Xem trước')).toBeInTheDocument();
    expect(banner).toHaveTextContent('Ăn uống: 100.000đ/ngày');
    expect(banner).toHaveTextContent('Sau khi lưu:');
  });

  it('moves focus to the first invalid field when the form is rejected', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderBudgetForm(onSubmit);

    await user.type(screen.getByLabelText('Số tiền kế hoạch khoản 1'), '500000');
    await user.click(screen.getByRole('button', { name: 'Tạo ngân sách' }));

    const category = screen.getByLabelText('Danh mục khoản 1');
    expect(category).toHaveFocus();
    expect(category).toHaveAccessibleDescription('Chọn danh mục chi tiêu.');
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('Daily allowance settings guidance', () => {
  it('previews the period and the daily allowance from the current inputs', () => {
    renderDailySettings();

    const amount = screen.getByLabelText('Tổng ngân sách');
    expect(amount).toHaveAccessibleDescription(/cho phép chi trong cả kỳ/);
    expect(bannerWith(/Kỳ 01\/03\/2027 – 30\/03\/2027/)).toHaveTextContent('66.666đ');

    fireEvent.change(amount, { target: { value: '60000' } });
    fireEvent.change(screen.getByLabelText('Số ngày'), { target: { value: '2' } });
    expect(bannerWith(/Kỳ 01\/03\/2027 – 02\/03\/2027/)).toHaveTextContent(
      '(2 ngày): trung bình mỗi ngày được chi 30.000đ',
    );

    fireEvent.change(amount, { target: { value: '' } });
    expect(screen.queryByText(/^Kỳ /)).not.toBeInTheDocument();
    expect(screen.getByText('Sau khi lưu')).toBeInTheDocument();
  });

  it('focuses the first invalid field and keeps its hint next to the error', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    renderDailySettings(onSave);

    await user.clear(screen.getByLabelText('Tổng ngân sách'));
    await user.click(screen.getByRole('button', { name: 'Lưu thiết lập' }));

    const amount = screen.getByLabelText('Tổng ngân sách');
    expect(amount).toHaveFocus();
    expect(amount).toHaveAccessibleDescription(
      /cho phép chi trong cả kỳ.*Nhập tổng ngân sách lớn hơn 0đ\./,
    );
    expect(onSave).not.toHaveBeenCalled();
  });
});
