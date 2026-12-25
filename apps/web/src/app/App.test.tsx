import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SESSION_STORAGE_KEY } from '@/features/auth/return-to';
import { createGoalsFakeApi } from '@/features/goals/goals-fake-api';
import { App } from './App';

const MINH_SESSION = {
  id: 'preview-minh@example.com',
  email: 'minh@example.com',
  displayName: 'Minh',
};

afterEach(() => {
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

// The Dashboard's daily-budget widget calls the real API; stub a harmless empty
// response so unrelated routing/UI tests never hit the network.
function stubNetwork() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status: 200 })),
  );
}

function renderApp(initialPath = '/dashboard') {
  stubNetwork();
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(MINH_SESSION));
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

    expect(screen.getByRole('heading', { level: 1, name: 'Xin chào Minh' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
  });

  it('redirects unknown paths to the Dashboard preview', () => {
    renderApp('/khong-ton-tai');

    expect(screen.getByRole('heading', { level: 1, name: 'Xin chào Minh' })).toBeInTheDocument();
  });

  it('sends unauthenticated visitors from the Dashboard to the Login screen', () => {
    stubNetwork();
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <App />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'Chào mừng trở lại!' }),
    ).toBeInTheDocument();
  });
});

describe('Dashboard preview', () => {
  it('renders the hero greeting, tagline and long Vietnamese date', () => {
    renderApp();

    const heading = screen.getByRole('heading', { level: 1, name: 'Xin chào Minh' });
    expect(heading).toHaveTextContent('Xin chào Minh');
    expect(
      screen.getByText('“Hiểu rõ chi tiêu, chủ động chạm tới mọi mục tiêu!”'),
    ).toBeInTheDocument();
    expect(screen.getByText('Thứ Ba, 15 tháng 12, 2026')).toBeInTheDocument();
  });

  it('renders the month summary with deltas and budget progress', () => {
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

    expect(within(chartCard).getByText('Thu nhập')).toBeInTheDocument();
    expect(within(chartCard).getByText('Chi tiêu')).toBeInTheDocument();
    expect(within(chartCard).getByText('Tiết kiệm')).toBeInTheDocument();

    await user.click(within(chartCard).getByRole('button', { name: 'Xem dạng bảng' }));

    const table = within(chartCard).getByRole('table', {
      name: 'Thu nhập, chi tiêu và tiết kiệm theo tháng - năm 2027',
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
    expect(within(events).getByText('Tết Nguyên Đán')).toBeInTheDocument();
    expect(within(events).getByText('53 ngày')).toBeInTheDocument();
    expect(within(events).getByText('Du lịch Đà Lạt')).toBeInTheDocument();
    expect(within(events).getByText('95 ngày')).toBeInTheDocument();
    expect(within(events).getByText('Sinh nhật Minh')).toBeInTheDocument();
    expect(within(events).getByText('236 ngày')).toBeInTheDocument();
    expect(within(events).getByText('Giáng sinh')).toBeInTheDocument();
    expect(within(events).getByText('358 ngày')).toBeInTheDocument();
  });

  it('renders the annual goal, category breakdown, shopping plan and spending alert', () => {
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

  it('links quick capture, KPI and report cards to their modules', () => {
    renderApp();

    const capture = sectionOfHeading('Ghi chi tiêu nhanh');
    expect(within(capture).getByRole('link', { name: 'Ghi với Milo' })).toHaveAttribute(
      'href',
      '/assistant',
    );

    const kpis = screen.getByRole('region', { name: 'Tóm tắt tài chính tháng này' });
    const kpiLinks: ReadonlyArray<readonly [RegExp, string]> = [
      [/Thu nhập/, '/transactions?type=INCOME'],
      [/Chi tiêu/, '/transactions?type=EXPENSE'],
      [/Tiết kiệm/, '/financial'],
      [/Ngân sách còn lại/, '/budgets'],
    ];
    for (const [name, href] of kpiLinks) {
      expect(within(kpis).getByRole('link', { name })).toHaveAttribute('href', href);
    }

    expect(
      within(sectionOfHeading('Tình hình tài chính năm 2027')).getByRole('link', {
        name: 'Xem báo cáo',
      }),
    ).toHaveAttribute('href', '/reports?tab=annual&year=2027');
    expect(
      within(sectionOfHeading('Chi tiêu theo danh mục')).getByRole('link', {
        name: 'Xem báo cáo',
      }),
    ).toHaveAttribute('href', '/reports?tab=monthly');
    expect(
      within(sectionOfHeading('Mục tiêu năm 2027')).getByRole('link', {
        name: 'Xem dự báo cuối năm',
      }),
    ).toHaveAttribute('href', '/forecast');
  });

  it('lists recent activity linked to each record and to the full feed', () => {
    renderApp();

    const activity = sectionOfHeading('Hoạt động gần đây');
    expect(within(activity).getByRole('link', { name: 'Xem tất cả' })).toHaveAttribute(
      'href',
      '/activity',
    );
    expect(within(activity).getByRole('link', { name: 'Milo: Ăn trưa 45.000đ' })).toHaveAttribute(
      'href',
      '/assistant',
    );
    expect(within(activity).getByRole('link', { name: 'Nạp tiền vào quỹ' })).toHaveAttribute(
      'href',
      '/savings/sg-emergency',
    );
    expect(within(activity).getByRole('link', { name: 'Tạo ngân sách tháng' })).toHaveAttribute(
      'href',
      '/budgets',
    );
  });
});

describe('Sidebar', () => {
  it('keeps out-of-scope modules disabled in a folded “Sắp ra mắt” group', async () => {
    const user = userEvent.setup();
    renderApp();

    expect(screen.queryByRole('button', { name: /Du lịch/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sắp ra mắt' }));

    for (const label of ['Du lịch', 'Công nợ & Quỹ', 'Khoản khác']) {
      expect(screen.getByRole('button', { name: `${label}, sắp ra mắt` })).toBeDisabled();
    }
  });

  it('links every built finance module and collapses nav groups', async () => {
    const user = userEvent.setup();
    renderApp();

    expect(screen.getByRole('link', { name: 'Báo cáo' })).toHaveAttribute('href', '/reports');

    const financeToggle = screen.getByRole('button', { name: 'Tài chính' });
    expect(financeToggle).toHaveAttribute('aria-expanded', 'true');
    await user.click(financeToggle);
    expect(financeToggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link', { name: 'Giao dịch' })).not.toBeInTheDocument();

    await user.click(financeToggle);
    expect(screen.getByRole('link', { name: 'Giao dịch' })).toHaveAttribute(
      'href',
      '/transactions',
    );
    expect(screen.getByRole('link', { name: 'Tài khoản' })).toHaveAttribute('href', '/accounts');
  });

  it('renders the Trợ lý AI callout card and opens the assistant', async () => {
    const user = userEvent.setup();
    renderApp();

    const assistantLink = screen.getByRole('link', { name: 'Trợ lý AI' });
    expect(assistantLink).toHaveAttribute('href', '/assistant');
    expect(assistantLink).toHaveClass('assistant-sidebar-card');
    expect(within(assistantLink).getByText('Người bạn đồng hành tài chính')).toBeInTheDocument();
    expect(within(assistantLink).queryByText('Online')).not.toBeInTheDocument();
    expect(assistantLink.querySelector('img')).toHaveAttribute('src', '/milo/WELCOME.webp');

    await user.click(assistantLink);
    expect(
      await screen.findByRole('heading', { name: 'Trò chuyện với Milo về tài chính' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Trợ lý AI' })).toHaveAttribute('aria-current', 'page');
  });
});

describe('Header controls', () => {
  it('opens the demo notifications popover, marks all read and follows a notification link', async () => {
    const user = userEvent.setup();
    renderApp();

    const bell = screen.getByRole('button', { name: 'Thông báo, 3 chưa đọc' });
    await user.click(bell);

    const dialog = screen.getByRole('dialog', { name: 'Thông báo' });
    expect(within(dialog).getByText('3 mới')).toBeInTheDocument();
    expect(within(dialog).getByText('Ngân sách Ăn uống đã dùng 82%')).toBeInTheDocument();
    expect(within(dialog).getByText('Sự kiện “Du lịch Đà Lạt” sắp tới')).toBeInTheDocument();
    expect(within(dialog).getByText('Mục tiêu năm đã đạt 25%')).toBeInTheDocument();
    expect(screen.queryByText(/Increment 14/)).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Đánh dấu tất cả đã đọc' }));
    expect(screen.getByRole('status')).toHaveTextContent('Đã đánh dấu tất cả thông báo là đã đọc.');
    expect(bell).toHaveAccessibleName('Thông báo, 0 chưa đọc');
    expect(within(dialog).getByRole('button', { name: 'Đánh dấu tất cả đã đọc' })).toBeDisabled();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Thông báo' })).not.toBeInTheDocument();

    await user.click(bell);
    await user.click(
      within(screen.getByRole('dialog', { name: 'Thông báo' })).getByRole('button', {
        name: /Ngân sách Ăn uống/,
      }),
    );
    expect(screen.queryByRole('dialog', { name: 'Thông báo' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Ngân sách' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^Thông báo, \d+ chưa đọc$/ }));
    await user.click(screen.getByRole('button', { name: 'Xem tất cả hoạt động' }));
    expect(
      screen.getByRole('heading', { level: 1, name: 'Hoạt động gần đây' }),
    ).toBeInTheDocument();
  });

  it('opens the account menu for the signed-in user and links to Settings', async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole('button', { name: 'Tài khoản của Minh' }));
    const menu = screen.getByRole('menu', { name: 'Tài khoản' });
    expect(within(menu).getByText('Minh')).toBeInTheDocument();
    expect(within(menu).getByText('minh@example.com')).toBeInTheDocument();
    expect(within(menu).getByText('Tài khoản cá nhân · Bản xem trước')).toBeInTheDocument();
    expect(within(menu).getAllByRole('menuitem')).toHaveLength(3);

    await user.click(within(menu).getByRole('menuitem', { name: 'Hồ sơ cá nhân' }));
    expect(screen.queryByRole('menu', { name: 'Tài khoản' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Cài đặt' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Hồ sơ' })).toHaveAttribute('aria-selected', 'true');
  });

  it('opens the global search dialog from the search control', async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }));
    const dialog = screen.getByRole('dialog', { name: 'Tìm kiếm' });
    expect(
      within(dialog).getByRole('combobox', { name: 'Tìm giao dịch hoặc trang' }),
    ).toHaveFocus();
    expect(within(dialog).getByRole('option', { name: 'Ngân sách' })).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

describe('Dashboard card actions', () => {
  it('opens the calendar and shopping screens from the Dashboard cards', async () => {
    const user = userEvent.setup();
    renderApp();

    const events = sectionOfHeading('Sự kiện sắp tới');
    await user.click(within(events).getByRole('link', { name: 'Xem tất cả' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Lịch & Sự kiện' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Lịch & Sự kiện' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await user.click(screen.getByRole('link', { name: 'Dashboard' }));
    const shopping = sectionOfHeading('Kế hoạch mua sắm');
    await user.click(within(shopping).getByRole('link', { name: 'Xem tất cả' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Mua sắm' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mua sắm' })).toHaveAttribute('aria-current', 'page');
  });

  it('opens the budgets screen from the spending alert', async () => {
    const user = userEvent.setup();
    renderApp();

    const alert = screen.getByRole('region', { name: 'Cảnh báo chi tiêu' });
    await user.click(within(alert).getByRole('link', { name: 'Xem chi tiết' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Ngân sách' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ngân sách' })).toHaveAttribute('aria-current', 'page');
  });

  it('opens the annual goals screen from the Dashboard card', async () => {
    const user = userEvent.setup();
    renderApp();
    vi.stubGlobal('fetch', vi.fn(createGoalsFakeApi().fetch));

    const goal = sectionOfHeading('Mục tiêu năm 2027');
    await user.click(within(goal).getByRole('link', { name: 'Xem chi tiết' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Mục tiêu năm' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mục tiêu năm' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(
      await screen.findByRole('heading', { name: 'Tiết kiệm 120.000.000đ' }),
    ).toBeInTheDocument();
  });

  it('opens the savings screen from the sidebar', async () => {
    const user = userEvent.setup();
    renderApp();
    vi.stubGlobal('fetch', vi.fn(createGoalsFakeApi().fetch));

    await user.click(screen.getByRole('link', { name: 'Tiết kiệm' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Tiết kiệm' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Tiết kiệm' })).toHaveAttribute('aria-current', 'page');
    expect(await screen.findByRole('heading', { name: 'Quỹ khẩn cấp' })).toBeInTheDocument();
  });

  it('auto-dismisses the status toast', () => {
    vi.useFakeTimers();
    try {
      renderApp();
      fireEvent.click(screen.getByRole('button', { name: 'Thông báo, 3 chưa đọc' }));
      fireEvent.click(screen.getByRole('button', { name: 'Đánh dấu tất cả đã đọc' }));
      expect(screen.getByRole('status')).toHaveTextContent(
        'Đã đánh dấu tất cả thông báo là đã đọc.',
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
