import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/App';
import { SESSION_STORAGE_KEY } from '@/features/auth/return-to';
import { createGoalsFakeApi } from './goals-fake-api';

const MINH_SESSION = {
  id: 'preview-minh@example.com',
  email: 'minh@example.com',
  displayName: 'Minh',
};

type FakeApi = ReturnType<typeof createGoalsFakeApi>;

/** Renders the app against the in-memory goals/savings API and returns it for assertions. */
function renderApp(initialPath: string, seed?: (api: FakeApi) => void) {
  const api = createGoalsFakeApi();
  seed?.(api);
  vi.stubGlobal('fetch', vi.fn(api.fetch));
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(MINH_SESSION));
  render(
    <MemoryRouter initialEntries={[initialPath]}>
      <App />
    </MemoryRouter>,
  );
  return api;
}

afterEach(() => {
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe('Annual goals page', () => {
  it('renders the API goals and summary strip for the ?year= plan', async () => {
    const api = renderApp('/goals?year=2027');

    expect(screen.getByRole('heading', { level: 1, name: 'Mục tiêu năm' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Chọn năm mục tiêu' })).toHaveValue('2027');

    const amountGoal = await screen.findByRole('article', { name: 'Tiết kiệm 120.000.000đ' });
    expect(within(amountGoal).getByText('30.000.000đ')).toBeInTheDocument();
    expect(within(amountGoal).getByText('25%')).toBeInTheDocument();
    expect(within(amountGoal).getByText('Quỹ khẩn cấp')).toBeInTheDocument();
    expect(
      within(amountGoal).getByRole('progressbar', {
        name: 'Tiến độ mục tiêu Tiết kiệm 120.000.000đ',
      }),
    ).toHaveAttribute('aria-valuenow', '25');

    const countGoal = screen.getByRole('article', { name: 'Đi du lịch 3 lần' });
    expect(within(countGoal).getByText('1 lần')).toBeInTheDocument();
    expect(within(countGoal).getByText('/ 3 lần')).toBeInTheDocument();
    expect(within(countGoal).getByText('33,3%')).toBeInTheDocument();

    const summary = screen.getByRole('region', { name: 'Tổng quan mục tiêu năm 2027' });
    expect(within(summary).getByText('120.000.000đ')).toBeInTheDocument();
    expect(within(summary).getByText('36.000.000đ')).toBeInTheDocument();
    expect(within(summary).getByText('30%')).toBeInTheDocument();
    expect(api.requests).toContainEqual({
      method: 'GET',
      path: '/annual-goals?year=2027',
      body: undefined,
    });
  });

  it('creates a count goal and records progress through count-progress', async () => {
    const user = userEvent.setup();
    const api = renderApp('/goals?year=2027');
    await screen.findByRole('article', { name: 'Đi du lịch 3 lần' });

    await user.click(screen.getByRole('button', { name: 'Thêm mục tiêu' }));
    const dialog = screen.getByRole('dialog', { name: 'Thêm mục tiêu năm 2027' });
    await user.click(within(dialog).getByRole('button', { name: 'Theo số lần' }));
    await user.type(within(dialog).getByLabelText(/Tên mục tiêu/), 'Đọc 12 cuốn sách');
    const targetCount = within(dialog).getByLabelText(/Số lần mục tiêu/);
    await user.clear(targetCount);
    await user.type(targetCount, '12');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu mục tiêu' }));

    const created = await screen.findByRole('article', { name: 'Đọc 12 cuốn sách' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(created).getByText('0 lần')).toBeInTheDocument();
    const createRequest = api.requests.find(
      (request) => request.method === 'POST' && request.path === '/annual-goals',
    );
    expect(createRequest?.body).toMatchObject({
      planYear: 2027,
      metric: 'COUNT',
      title: 'Đọc 12 cuốn sách',
      targetCount: 12,
      startDate: '2027-01-01',
      deadline: '2027-12-31',
    });
    expect(createRequest?.body).not.toHaveProperty('targetAmount');

    await user.click(within(created).getByRole('button', { name: '+1' }));

    expect(await within(created).findByText('1 lần')).toBeInTheDocument();
    expect(within(created).getByText('8,3%')).toBeInTheDocument();
    expect(api.requests).toContainEqual({
      method: 'POST',
      path: expect.stringMatching(/^\/annual-goals\/[^/]+\/count-progress$/),
      body: { currentCount: 1 },
    });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Đã cập nhật 1 / 12'));
  });

  it('syncs the selected year to the URL and shows the empty state', async () => {
    const user = userEvent.setup();
    renderApp('/goals?year=2027');
    await screen.findByRole('article', { name: 'Đi du lịch 3 lần' });

    const currentYear = new Date().getFullYear();
    const emptyYear = String([currentYear - 1, currentYear].find((year) => year !== 2027));
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Chọn năm mục tiêu' }),
      emptyYear,
    );

    expect(
      await screen.findByRole('region', { name: `Chưa có mục tiêu nào cho năm ${emptyYear}` }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thêm mục tiêu đầu tiên' })).toBeInTheDocument();
  });

  it('shows Milo on an empty year and previews the monthly amount of a new goal', async () => {
    const user = userEvent.setup();
    renderApp('/goals?year=2099');

    expect(screen.getByRole('region', { name: 'Hướng dẫn nhanh' })).toHaveTextContent(
      'Đặt đích đến cho cả năm',
    );
    const empty = await screen.findByRole('region', { name: 'Chưa có mục tiêu nào cho năm 2099' });
    expect(within(empty).getByRole('img', { name: 'Milo đang suy nghĩ' })).toBeInTheDocument();

    await user.click(within(empty).getByRole('button', { name: 'Thêm mục tiêu đầu tiên' }));
    const dialog = screen.getByRole('dialog', { name: 'Thêm mục tiêu năm 2099' });
    expect(within(dialog).queryByText('Xem trước')).not.toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/Số tiền mục tiêu/), '120000000');

    // Default period 01/2099 – 12/2099: 120.000.000đ ÷ 12 months, as the API computes it.
    const preview = within(dialog).getByText('Xem trước').parentElement as HTMLElement;
    expect(preview).toHaveTextContent(
      'Để đạt mục tiêu 120.000.000đ trước tháng 12/2099, bạn cần tiết kiệm trung bình khoảng 10.000.000đ mỗi tháng.',
    );
    expect(preview).toHaveTextContent(
      'Cách tính: 120.000.000đ còn thiếu ÷ 12 tháng (tháng 01/2099 – 12/2099).',
    );
    expect(preview).toHaveTextContent('Phân bổ hằng tháng: 10.000.000đ (mục tiêu ÷ 12 tháng).');
    expect(preview).toHaveTextContent('Chưa chọn quỹ liên kết nên tiến độ sẽ ở 0%');
  });
});

describe('Savings pages', () => {
  it('lists active funds and creates a fund with its own savings account', async () => {
    const user = userEvent.setup();
    const api = renderApp('/savings');

    expect(screen.getByRole('heading', { level: 1, name: 'Tiết kiệm' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Lọc trạng thái quỹ' })).toHaveValue('ACTIVE');
    const emergency = await screen.findByRole('article', { name: 'Quỹ khẩn cấp' });
    expect(api.requests).toContainEqual({
      method: 'GET',
      path: '/savings-goals?status=ACTIVE',
      body: undefined,
    });
    expect(within(emergency).getByText('30.000.000đ')).toBeInTheDocument();
    expect(within(emergency).getByText('50%')).toBeInTheDocument();
    expect(
      within(emergency).getByRole('progressbar', { name: 'Tiến độ quỹ Quỹ khẩn cấp' }),
    ).toHaveAttribute('aria-valuenow', '50');
    expect(screen.getByRole('region', { name: 'Hướng dẫn nhanh' })).toHaveTextContent(
      'Mỗi quỹ là một khoản bạn để dành cho một mục tiêu',
    );

    await user.click(screen.getByRole('button', { name: 'Tạo quỹ tiết kiệm' }));
    const dialog = screen.getByRole('dialog', { name: 'Tạo quỹ tiết kiệm' });
    await user.type(within(dialog).getByLabelText(/Tên quỹ/), 'Mua xe đạp');
    await user.type(within(dialog).getByLabelText(/Số tiền mục tiêu/), '8000000');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu quỹ' }));

    expect(await screen.findByRole('article', { name: 'Mua xe đạp' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      api.requests.find((request) => request.method === 'POST' && request.path === '/savings-goals')
        ?.body,
    ).toMatchObject({
      name: 'Mua xe đạp',
      targetAmount: '8000000.00',
      newAccountName: 'Tiết kiệm - Mua xe đạp',
    });
  });

  it('explains the fund fields and previews the monthly amount from the deadline', async () => {
    const user = userEvent.setup();
    renderApp('/savings');
    await screen.findByRole('article', { name: 'Quỹ khẩn cấp' });

    await user.click(screen.getByRole('button', { name: 'Tạo quỹ tiết kiệm' }));
    const dialog = screen.getByRole('dialog', { name: 'Tạo quỹ tiết kiệm' });
    const name = within(dialog).getByLabelText(/Tên quỹ/);
    expect(name).toHaveAttribute('placeholder', 'Ví dụ: Du lịch Nhật Bản 2027');
    expect(name).toHaveAccessibleDescription(/Đặt tên cho mục tiêu bạn muốn tiết kiệm/);

    await user.type(within(dialog).getByLabelText(/Số tiền mục tiêu/), '60000000');
    expect(within(dialog).getByText('Xem trước').parentElement).toHaveTextContent(
      'Không có hạn chót nên FinMate không tính số tiền cần mỗi tháng.',
    );

    // A deadline 11 months after this month spans 12 months, counted from this month.
    const now = new Date();
    const due = new Date(now.getFullYear(), now.getMonth() + 11, 1);
    const month = String(due.getMonth() + 1).padStart(2, '0');
    const deadline = within(dialog).getByLabelText(/Hạn chót/);
    expect(deadline).toHaveAccessibleDescription(/FinMate tính số tiền cần để dành mỗi tháng/);
    fireEvent.change(deadline, { target: { value: `${due.getFullYear()}-${month}-01` } });

    const preview = within(dialog).getByText('Xem trước').parentElement as HTMLElement;
    expect(preview).toHaveTextContent(
      `Để đạt mục tiêu 60.000.000đ trước tháng ${month}/${due.getFullYear()}, bạn cần tiết kiệm trung bình khoảng 5.000.000đ mỗi tháng.`,
    );
    expect(preview).toHaveTextContent('Cách tính: 60.000.000đ còn thiếu ÷ 12 tháng');
    expect(preview).toHaveTextContent(
      'Sau khi lưu, quỹ xuất hiện trong danh sách Tiết kiệm cùng một tài khoản tiết kiệm mới',
    );
  });

  it('shows Milo before the first fund', async () => {
    const user = userEvent.setup();
    renderApp('/savings', (api) => {
      api.savingsGoals.splice(0);
    });

    const empty = await screen.findByRole('region', { name: 'Chưa có quỹ tiết kiệm nào' });
    expect(within(empty).getByRole('img', { name: 'Milo tiết kiệm' })).toBeInTheDocument();
    await user.click(within(empty).getByRole('button', { name: 'Tạo quỹ đầu tiên' }));
    expect(screen.getByRole('dialog', { name: 'Tạo quỹ tiết kiệm' })).toBeInTheDocument();
  });

  it('offers to clear a status filter that matches no fund', async () => {
    const user = userEvent.setup();
    renderApp('/savings?status=PAUSED');

    expect(await screen.findByText(/Không có quỹ nào ở trạng thái/)).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Milo tiết kiệm' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Xoá bộ lọc' }));

    expect(await screen.findByRole('article', { name: 'Quỹ khẩn cấp' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Lọc trạng thái quỹ' })).toHaveValue('ACTIVE');
  });

  it('contributes to a fund from another account on the detail page', async () => {
    const user = userEvent.setup();
    const api = renderApp('/savings/sg-emergency');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Quỹ khẩn cấp' }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('cell', { name: '+30.000.000đ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xoá quỹ' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Nạp tiền' }));
    const dialog = screen.getByRole('dialog', { name: 'Nạp tiền vào quỹ' });
    expect(
      within(dialog).getByText(/không được tính là thu nhập hay chi tiêu/),
    ).toBeInTheDocument();
    await within(dialog).findByRole('option', { name: /Vietcombank/ });
    expect(within(dialog).queryByRole('option', { name: /Tiết kiệm - Quỹ khẩn cấp/ })).toBeNull();
    await user.type(within(dialog).getByLabelText(/Số tiền/), '5000000');
    await user.selectOptions(within(dialog).getByLabelText(/Từ tài khoản/), 'acc-bank');
    await user.click(within(dialog).getByRole('button', { name: 'Xác nhận nạp' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.requests).toContainEqual({
      method: 'POST',
      path: '/savings-goals/sg-emergency/contributions',
      body: expect.objectContaining({
        direction: 'CONTRIBUTE',
        amount: '5000000.00',
        fromAccountId: 'acc-bank',
      }),
    });
    expect(screen.getByRole('progressbar', { name: 'Tiến độ quỹ Quỹ khẩn cấp' })).toHaveAttribute(
      'aria-valuenow',
      '58',
    );
    expect(screen.getByRole('cell', { name: '+5.000.000đ' })).toBeInTheDocument();
  });

  it('shows the API error inline when a withdrawal exceeds the fund balance', async () => {
    const user = userEvent.setup();
    renderApp('/savings/sg-emergency');
    await screen.findByRole('heading', { level: 1, name: 'Quỹ khẩn cấp' });

    await user.click(screen.getByRole('button', { name: 'Rút tiền' }));
    const dialog = screen.getByRole('dialog', { name: 'Rút tiền từ quỹ' });
    await within(dialog).findByRole('option', { name: /Tiền mặt/ });
    await user.type(within(dialog).getByLabelText(/Số tiền/), '999999999');
    await user.selectOptions(within(dialog).getByLabelText(/Về tài khoản/), 'acc-cash');
    await user.click(within(dialog).getByRole('button', { name: 'Xác nhận rút' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Số tiền rút vượt quá số dư hiện tại của quỹ tiết kiệm.',
    );
    expect(screen.getByRole('dialog', { name: 'Rút tiền từ quỹ' })).toBeInTheDocument();
  });
});
