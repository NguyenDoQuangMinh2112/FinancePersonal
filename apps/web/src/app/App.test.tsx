import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';

function renderApp(initialPath = '/dashboard') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <App />
    </MemoryRouter>,
  );
}

function sectionOfHeading(name: string): HTMLElement {
  const heading = screen.getByRole('heading', { name });
  const section = heading.closest('section');
  if (!section) throw new Error(`No <section> found for heading "${name}"`);
  return section;
}

describe('App routing', () => {
  it('redirects the root path to the Dashboard preview', () => {
    renderApp('/');

    expect(
      screen.getByRole('heading', { level: 1, name: 'Xin chào Minh & Linh' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
  });

  it('redirects unknown paths to the Dashboard preview', () => {
    renderApp('/khong-ton-tai');

    expect(
      screen.getByRole('heading', { level: 1, name: 'Xin chào Minh & Linh' }),
    ).toBeInTheDocument();
  });
});

describe('Dashboard preview', () => {
  it('renders the hero greeting, tagline and long Vietnamese date', () => {
    renderApp();

    expect(
      screen.getByRole('heading', { level: 1, name: 'Xin chào Minh & Linh' }),
    ).toHaveTextContent('Xin chào Minh & Linh 👋');
    expect(
      screen.getByText('“Cùng nhau lập kế hoạch, cùng nhau chạm tới mục tiêu!”'),
    ).toBeInTheDocument();
    expect(screen.getByText('Thứ Ba, 15 tháng 12, 2026')).toBeInTheDocument();
  });

  it('renders the four pastel KPI cards with deltas and budget progress', () => {
    renderApp();

    const kpis = screen.getByRole('region', { name: 'Tóm tắt tài chính tháng này' });

    expect(within(kpis).getByText('Thu nhập')).toBeInTheDocument();
    expect(within(kpis).getByText('32.500.000đ')).toBeInTheDocument();
    expect(within(kpis).getByText('+8%')).toBeInTheDocument();

    expect(within(kpis).getByText('Chi tiêu')).toBeInTheDocument();
    expect(within(kpis).getByText('26.200.000đ')).toBeInTheDocument();
    expect(within(kpis).getByText('+5%')).toBeInTheDocument();

    expect(within(kpis).getByText('Tiết kiệm')).toBeInTheDocument();
    expect(within(kpis).getByText('6.300.000đ')).toBeInTheDocument();
    expect(within(kpis).getByText('+12%')).toBeInTheDocument();

    expect(within(kpis).getByText('Ngân sách còn lại')).toBeInTheDocument();
    expect(within(kpis).getByText('3.700.000đ')).toBeInTheDocument();
    const budgetBar = within(kpis).getByRole('progressbar', {
      name: 'Đã dùng 68% ngân sách tháng',
    });
    expect(budgetBar).toHaveAttribute('aria-valuenow', '68');
  });

  it('switches the finance chart between ranges and an accessible table alternative', async () => {
    const user = userEvent.setup();
    renderApp();

    const chartCard = sectionOfHeading('Tình hình tài chính năm 2027');
    const rangeGroup = within(chartCard).getByRole('group', {
      name: 'Khoảng thời gian hiển thị',
    });
    const range12 = within(rangeGroup).getByRole('button', { name: '12 tháng' });
    const range6 = within(rangeGroup).getByRole('button', { name: '6 tháng' });
    const range3 = within(rangeGroup).getByRole('button', { name: '3 tháng' });

    expect(range12).toHaveAttribute('aria-pressed', 'true');
    expect(
      within(chartCard).getByRole('img', {
        name: 'Biểu đồ cột thu nhập, chi tiêu và đường tiết kiệm 12 tháng năm 2027',
      }),
    ).toBeInTheDocument();

    // Inline SVG chart is accompanied by legend labels.
    expect(within(chartCard).getByText('Thu nhập')).toBeInTheDocument();
    expect(within(chartCard).getByText('Chi tiêu')).toBeInTheDocument();
    expect(within(chartCard).getByText('Tiết kiệm')).toBeInTheDocument();

    await user.click(within(chartCard).getByRole('button', { name: 'Xem dạng bảng' }));

    const table = within(chartCard).getByRole('table', {
      name: 'Thu nhập, chi tiêu và tiết kiệm theo tháng — năm 2027',
    });
    expect(within(table).getAllByRole('row')).toHaveLength(13);

    const aprilRow = within(table).getByRole('rowheader', { name: 'T4' }).closest('tr');
    expect(aprilRow).not.toBeNull();
    expect(within(aprilRow as HTMLElement).getByText('29.0tr')).toBeInTheDocument();
    expect(within(aprilRow as HTMLElement).getByText('34.0tr')).toBeInTheDocument();
    expect(within(aprilRow as HTMLElement).getByText('−5.0tr')).toBeInTheDocument();

    await user.click(range6);
    expect(range6).toHaveAttribute('aria-pressed', 'true');
    expect(range12).toHaveAttribute('aria-pressed', 'false');
    expect(within(table).getAllByRole('row')).toHaveLength(7);
    expect(within(table).queryByRole('rowheader', { name: 'T6' })).not.toBeInTheDocument();
    expect(within(table).getByRole('rowheader', { name: 'T7' })).toBeInTheDocument();
    expect(within(table).queryByText('−5.0tr')).not.toBeInTheDocument();
    const decemberRow = within(table).getByRole('rowheader', { name: 'T12' }).closest('tr');
    expect(within(decemberRow as HTMLElement).getByText('+6.3tr')).toBeInTheDocument();

    await user.click(range3);
    expect(range3).toHaveAttribute('aria-pressed', 'true');
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(within(table).getByRole('rowheader', { name: 'T10' })).toBeInTheDocument();
    expect(within(table).getByRole('rowheader', { name: 'T11' })).toBeInTheDocument();
    expect(within(table).getByRole('rowheader', { name: 'T12' })).toBeInTheDocument();
    expect(within(table).queryByRole('rowheader', { name: 'T9' })).not.toBeInTheDocument();

    await user.click(within(chartCard).getByRole('button', { name: 'Xem biểu đồ' }));
    expect(
      within(chartCard).getByRole('img', {
        name: 'Biểu đồ cột thu nhập, chi tiêu và đường tiết kiệm 3 tháng năm 2027',
      }),
    ).toBeInTheDocument();
    expect(within(chartCard).getByRole('button', { name: 'Xem dạng bảng' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('renders upcoming events with day countdowns', () => {
    renderApp();

    const events = sectionOfHeading('Sự kiện sắp tới');
    expect(within(events).getByText('14/02/2027 · Valentine')).toBeInTheDocument();
    expect(within(events).getByText('58 ngày')).toBeInTheDocument();
    expect(within(events).getByText('Du lịch Đà Lạt')).toBeInTheDocument();
    expect(within(events).getByText('95 ngày')).toBeInTheDocument();
    expect(within(events).getByText('Sinh nhật Linh')).toBeInTheDocument();
    expect(within(events).getByText('236 ngày')).toBeInTheDocument();
    expect(within(events).getByText('Giáng sinh')).toBeInTheDocument();
    expect(within(events).getByText('358 ngày')).toBeInTheDocument();
  });

  it('renders the annual goal, category donut, shopping plan and spending alert', () => {
    renderApp();

    const goal = sectionOfHeading('Mục tiêu năm 2027');
    expect(within(goal).getByText('25%')).toBeInTheDocument();
    expect(within(goal).getByText('30.000.000đ')).toBeInTheDocument();
    expect(within(goal).getByText('/ 120.000.000đ')).toBeInTheDocument();
    expect(within(goal).getByText('Còn 10 tháng để hoàn thành mục tiêu!')).toBeInTheDocument();
    expect(within(goal).getByText('Bạn đang đi đúng hướng!')).toBeInTheDocument();
    expect(within(goal).getByText('Tiết kiệm trung bình 3.0tr/tháng')).toBeInTheDocument();
    expect(
      within(goal).getByRole('progressbar', { name: 'Tiến độ mục tiêu năm 2027' }),
    ).toHaveAttribute('aria-valuenow', '25');
    expect(
      within(goal).getByRole('img', { name: 'Đã đạt 25% mục tiêu năm 2027' }),
    ).toBeInTheDocument();

    const categories = sectionOfHeading('Chi tiêu theo danh mục');
    expect(
      within(categories).getByRole('img', {
        name: 'Biểu đồ chi tiêu theo danh mục: Ăn uống 32%, Đi chơi 28%, Mua sắm 20%, Di chuyển 12%, Khác 8%',
      }),
    ).toBeInTheDocument();
    expect(within(categories).getByText('26.2tr')).toBeInTheDocument();
    expect(within(categories).getByText('Tháng này')).toBeInTheDocument();
    const categoryShares: ReadonlyArray<readonly [string, string]> = [
      ['Ăn uống', '32%'],
      ['Đi chơi', '28%'],
      ['Mua sắm', '20%'],
      ['Di chuyển', '12%'],
      ['Khác', '8%'],
    ];
    for (const [label, share] of categoryShares) {
      expect(within(categories).getByText(label)).toBeInTheDocument();
      expect(within(categories).getByText(share)).toBeInTheDocument();
    }

    const shopping = sectionOfHeading('Kế hoạch mua sắm');
    expect(within(shopping).getByText('iPhone 16')).toBeInTheDocument();
    expect(within(shopping).getByText('25.000.000đ · Tháng 5')).toBeInTheDocument();
    expect(within(shopping).getByText('Chờ mua')).toBeInTheDocument();
    expect(within(shopping).getByText('Máy giặt')).toBeInTheDocument();
    expect(within(shopping).getByText('8.000.000đ · Tháng 7')).toBeInTheDocument();
    expect(within(shopping).getByText('Đã lên kế hoạch')).toBeInTheDocument();
    expect(within(shopping).getByText('Quà sinh nhật')).toBeInTheDocument();
    expect(within(shopping).getByText('2.000.000đ · Tháng 8')).toBeInTheDocument();
    expect(within(shopping).getByText('Chưa bắt đầu')).toBeInTheDocument();

    const alert = screen.getByRole('region', { name: 'Cảnh báo chi tiêu' });
    expect(within(alert).getByText('Tháng này chi tiêu cao hơn dự kiến 8%')).toBeInTheDocument();
    expect(
      within(alert).getByText(
        'Chủ yếu do chi phí đi chơi và mua sắm tăng. Hãy cân nhắc cắt giảm các khoản không cần thiết nhé!',
      ),
    ).toBeInTheDocument();
  });
});

describe('Sidebar', () => {
  it('shows out-of-scope modules as disabled “Sắp ra mắt” entries', () => {
    renderApp();

    for (const label of ['Du lịch', 'Công nợ & Quỹ', 'Khoản khác']) {
      const entry = screen.getByRole('button', { name: new RegExp(label) });
      expect(entry).toBeDisabled();
      expect(entry).toHaveTextContent(`${label}Sắp ra mắt`);
    }
    expect(screen.getAllByText('Sắp ra mắt')).toHaveLength(3);
  });

  it('notifies on unbuilt modules and collapses nav groups', async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole('button', { name: 'Giao dịch' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Màn hình Giao dịch sẽ ra mắt ở bước tiếp theo.',
    );

    await user.click(screen.getByRole('button', { name: 'Ngân sách' }));
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Màn hình Ngân sách sẽ ra mắt ở bước tiếp theo.',
    );

    const financeToggle = screen.getByRole('button', { name: 'Tài chính' });
    expect(financeToggle).toHaveAttribute('aria-expanded', 'true');
    await user.click(financeToggle);
    expect(financeToggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Giao dịch' })).not.toBeInTheDocument();

    await user.click(financeToggle);
    expect(screen.getByRole('button', { name: 'Giao dịch' })).toBeInTheDocument();
  });
});

describe('Header controls', () => {
  it('opens the demo notifications popover and closes on Escape or action', async () => {
    const user = userEvent.setup();
    renderApp();

    const bell = screen.getByRole('button', { name: 'Thông báo, 3 chưa đọc' });
    await user.click(bell);

    const dialog = screen.getByRole('dialog', { name: 'Thông báo' });
    expect(within(dialog).getByText('3 mới')).toBeInTheDocument();
    expect(within(dialog).getByText('Ngân sách Ăn uống đã dùng 82%')).toBeInTheDocument();
    expect(within(dialog).getByText('Sự kiện “Du lịch Đà Lạt” sắp tới')).toBeInTheDocument();
    expect(within(dialog).getByText('Mục tiêu năm đã đạt 25%')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /Ngân sách Ăn uống/ }));
    expect(screen.queryByRole('dialog', { name: 'Thông báo' })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Chi tiết thông báo sẽ ra mắt cùng module tương ứng.',
    );

    await user.click(bell);
    await user.click(screen.getByRole('button', { name: 'Xem tất cả thông báo' }));
    expect(screen.queryByRole('dialog', { name: 'Thông báo' })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Trung tâm thông báo đầy đủ sẽ ra mắt ở Increment 13.',
    );

    await user.click(bell);
    expect(screen.getByRole('dialog', { name: 'Thông báo' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Thông báo' })).not.toBeInTheDocument();
  });

  it('opens the account menu and explains that sign-in arrives in Increment 1', async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole('button', { name: 'Tài khoản của Minh và Linh' }));
    const menu = screen.getByRole('menu', { name: 'Tài khoản' });
    expect(within(menu).getByText('Minh & Linh')).toBeInTheDocument();
    expect(within(menu).getAllByRole('menuitem')).toHaveLength(3);

    await user.click(within(menu).getByRole('menuitem', { name: 'Đăng xuất' }));
    expect(screen.queryByRole('menu', { name: 'Tài khoản' })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Đăng xuất sẽ khả dụng sau khi có đăng nhập (Increment 1).',
    );
  });

  it('notifies from the search control', async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Tìm kiếm sẽ hoạt động khi có dữ liệu giao dịch.',
    );
  });
});

describe('Dashboard card actions', () => {
  it('notifies from each card call-to-action', async () => {
    const user = userEvent.setup();
    renderApp();

    const events = sectionOfHeading('Sự kiện sắp tới');
    await user.click(within(events).getByRole('button', { name: 'Xem tất cả' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Màn hình Sự kiện sẽ ra mắt ở bước tiếp theo.',
    );

    const goal = sectionOfHeading('Mục tiêu năm 2027');
    await user.click(within(goal).getByRole('button', { name: 'Xem chi tiết' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Màn hình Mục tiêu năm sẽ ra mắt ở bước tiếp theo.',
    );

    const shopping = sectionOfHeading('Kế hoạch mua sắm');
    await user.click(within(shopping).getByRole('button', { name: 'Xem tất cả' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Màn hình Mua sắm sẽ ra mắt ở bước tiếp theo.',
    );

    const alert = screen.getByRole('region', { name: 'Cảnh báo chi tiêu' });
    await user.click(within(alert).getByRole('button', { name: 'Xem chi tiết' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Chi tiết cảnh báo sẽ ra mắt cùng module Ngân sách.',
    );
  });

  it('auto-dismisses the status toast', () => {
    vi.useFakeTimers();
    try {
      renderApp();
      fireEvent.click(screen.getByRole('button', { name: 'Giao dịch' }));
      expect(screen.getByRole('status')).toHaveTextContent(
        'Màn hình Giao dịch sẽ ra mắt ở bước tiếp theo.',
      );

      act(() => {
        vi.advanceTimersByTime(4200);
      });
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
