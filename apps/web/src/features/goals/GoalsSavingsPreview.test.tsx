import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '@/app/App';
import { SESSION_STORAGE_KEY } from '@/features/auth/return-to';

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

async function openEmergencyFund(user: ReturnType<typeof userEvent.setup>) {
  const card = screen.getByRole('article', { name: 'Quỹ khẩn cấp' });
  await user.click(within(card).getByRole('link', { name: 'Xem chi tiết' }));
  return screen.getByRole('heading', { level: 1, name: 'Quỹ khẩn cấp' });
}

afterEach(() => {
  window.localStorage.clear();
});

describe('Annual goals page', () => {
  it('shows the seeded 2027 goals with linked savings progress', () => {
    renderApp('/goals');

    expect(screen.getByRole('heading', { level: 1, name: 'Mục tiêu năm' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Chọn năm mục tiêu' })).toHaveValue('2027');

    const savingsGoal = screen.getByRole('article', { name: 'Tiết kiệm 120.000.000đ' });
    expect(within(savingsGoal).getByText('25%')).toBeInTheDocument();
    expect(within(savingsGoal).getByText('30.000.000đ')).toBeInTheDocument();
    expect(within(savingsGoal).getByText('Quỹ khẩn cấp')).toBeInTheDocument();
    expect(
      within(savingsGoal).getByRole('progressbar', {
        name: 'Tiến độ mục tiêu Tiết kiệm 120.000.000đ',
      }),
    ).toHaveAttribute('aria-valuenow', '25');

    const countGoal = screen.getByRole('article', { name: 'Đi du lịch 3 lần' });
    expect(within(countGoal).getByText('1 lần')).toBeInTheDocument();
    expect(within(countGoal).getByText('/ 3 lần')).toBeInTheDocument();
    expect(within(countGoal).getByText('33%')).toBeInTheDocument();
  });

  it('creates a count goal and records a completed item', async () => {
    const user = userEvent.setup();
    renderApp('/goals');

    await user.click(screen.getByRole('button', { name: 'Thêm mục tiêu' }));
    const dialog = screen.getByRole('dialog', { name: 'Thêm mục tiêu năm 2027' });
    await user.click(within(dialog).getByRole('button', { name: 'Theo số lần' }));
    await user.type(within(dialog).getByLabelText(/Tên mục tiêu/), 'Đọc 12 cuốn sách');
    const targetCount = within(dialog).getByLabelText(/Số lần mục tiêu/);
    await user.clear(targetCount);
    await user.type(targetCount, '12');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu mục tiêu' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const created = screen.getByRole('article', { name: 'Đọc 12 cuốn sách' });
    expect(within(created).getByText('0 lần')).toBeInTheDocument();

    await user.click(within(created).getByRole('button', { name: '+1' }));
    const updated = screen.getByRole('article', { name: 'Đọc 12 cuốn sách' });
    expect(within(updated).getByText('1 lần')).toBeInTheDocument();
    expect(within(updated).getByText('8%')).toBeInTheDocument();
  });

  it('deletes a goal after confirmation', async () => {
    const user = userEvent.setup();
    renderApp('/goals');

    await user.click(screen.getByRole('button', { name: 'Xoá mục tiêu Du lịch Đà Lạt' }));
    const dialog = screen.getByRole('dialog', { name: 'Xoá mục tiêu?' });
    await user.click(within(dialog).getByRole('button', { name: 'Xoá mục tiêu' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Du lịch Đà Lạt' })).not.toBeInTheDocument();
  });

  it('switches plan year and shows the empty state', async () => {
    const user = userEvent.setup();
    renderApp('/goals');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Chọn năm mục tiêu' }), '2026');

    expect(
      screen.getByRole('heading', { name: 'Chưa có mục tiêu nào cho năm 2026' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thêm mục tiêu đầu tiên' })).toBeInTheDocument();
  });
});

describe('Savings page', () => {
  it('shows the seeded funds with target progress', () => {
    renderApp('/savings');

    expect(screen.getByRole('heading', { level: 1, name: 'Tiết kiệm' })).toBeInTheDocument();

    const emergency = screen.getByRole('article', { name: 'Quỹ khẩn cấp' });
    expect(within(emergency).getByText('30.000.000đ')).toBeInTheDocument();
    expect(within(emergency).getByText('50%')).toBeInTheDocument();
    expect(
      within(emergency).getByRole('progressbar', { name: 'Tiến độ quỹ Quỹ khẩn cấp' }),
    ).toHaveAttribute('aria-valuenow', '50');
  });

  it('creates a new savings fund', async () => {
    const user = userEvent.setup();
    renderApp('/savings');

    await user.click(screen.getByRole('button', { name: 'Tạo quỹ tiết kiệm' }));
    const dialog = screen.getByRole('dialog', { name: 'Tạo quỹ tiết kiệm' });
    await user.type(within(dialog).getByLabelText(/Tên quỹ/), 'Mua xe đạp');
    await user.type(within(dialog).getByLabelText(/Số tiền mục tiêu/), '8000000');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu quỹ' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Mua xe đạp' })).toBeInTheDocument();
  });

  it('opens a fund detail and adds a contribution', async () => {
    const user = userEvent.setup();
    renderApp('/savings');

    await openEmergencyFund(user);
    await user.click(screen.getByRole('button', { name: 'Nạp tiền' }));

    const dialog = screen.getByRole('dialog', { name: 'Nạp tiền vào quỹ' });
    await user.type(within(dialog).getByLabelText(/Số tiền/), '5000000');
    await user.click(within(dialog).getByRole('button', { name: 'Xác nhận nạp' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Tiến độ quỹ Quỹ khẩn cấp' })).toHaveAttribute(
      'aria-valuenow',
      '58',
    );
    expect(screen.getByRole('cell', { name: '+5.000.000đ' })).toBeInTheDocument();
  });

  it('rejects a withdrawal larger than the fund balance', async () => {
    const user = userEvent.setup();
    renderApp('/savings');

    await openEmergencyFund(user);
    await user.click(screen.getByRole('button', { name: 'Rút tiền' }));

    const dialog = screen.getByRole('dialog', { name: 'Rút tiền từ quỹ' });
    await user.type(within(dialog).getByLabelText(/Số tiền/), '999999999');
    await user.click(within(dialog).getByRole('button', { name: 'Xác nhận rút' }));

    expect(within(dialog).getByText(/không được vượt quá số dư hiện tại/)).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Rút tiền từ quỹ' })).toBeInTheDocument();
  });

  it('blocks deleting a fund that already has transactions', async () => {
    const user = userEvent.setup();
    renderApp('/savings');

    await openEmergencyFund(user);

    expect(screen.getByRole('button', { name: 'Xoá quỹ' })).toBeDisabled();
    expect(screen.getByText(/Quỹ đã có giao dịch nên không thể xoá/)).toBeInTheDocument();
  });
});
