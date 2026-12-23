import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '@/app/App';
import { SESSION_STORAGE_KEY } from '@/features/auth/return-to';
import { calendarStorageKey } from '@/features/calendar/calendar-storage';
import type { CalendarData } from '@/features/calendar/types';
import { shoppingStorageKey } from './shopping-storage';
import type { ShoppingData } from './types';

const MINH_SESSION = {
  id: 'preview-minh@example.com',
  email: 'minh@example.com',
  displayName: 'Minh',
};

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>;
}

function renderApp(initialPath: string) {
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(MINH_SESSION));
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
}

afterEach(() => {
  window.localStorage.clear();
});

describe('Shopping page', () => {
  it('shows the seeded items, summary totals and filters', () => {
    renderApp('/shopping');

    expect(screen.getByRole('heading', { level: 1, name: 'Mua sắm' })).toBeInTheDocument();

    const overview = screen.getByRole('region', { name: 'Tổng quan mua sắm' });
    expect(within(overview).getByText('Tổng dự kiến')).toBeInTheDocument();
    expect(within(overview).getByText('36.500.000đ')).toBeInTheDocument();
    expect(within(overview).getByText('5 món đang lên kế hoạch')).toBeInTheDocument();
    expect(within(overview).getByText('Quá hạn')).toBeInTheDocument();
    expect(within(overview).getByText('Đã mua tháng này')).toBeInTheDocument();
    expect(
      within(overview).getByRole('progressbar', { name: 'Tiến độ mua sắm' }),
    ).toBeInTheDocument();

    expect(screen.getByRole('article', { name: 'iPhone 16' })).toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Máy giặt' })).toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Đồng hồ thông minh' })).toBeInTheDocument();

    const list = screen.getByRole('region', { name: 'Danh sách mua sắm' });
    expect(within(list).getByText('Hiển thị 8/8 món')).toBeInTheDocument();
  });

  it('filters by status, event and priority and resets filters', async () => {
    const user = userEvent.setup();
    renderApp('/shopping');

    await user.selectOptions(screen.getByLabelText('Trạng thái'), 'PURCHASED');
    expect(screen.getByRole('article', { name: 'Vali du lịch' })).toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Tai nghe không dây' })).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'iPhone 16' })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Trạng thái'), 'ALL');
    await user.selectOptions(screen.getByLabelText('Sự kiện'), 'ev-dalat-2027');
    expect(screen.getByRole('article', { name: 'Vé máy bay Đà Lạt' })).toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Vali du lịch' })).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Máy giặt' })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Ưu tiên'), 'HIGH');
    expect(screen.getByRole('article', { name: 'Vé máy bay Đà Lạt' })).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Vali du lịch' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Xoá bộ lọc' }));
    expect(screen.getByRole('article', { name: 'iPhone 16' })).toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Máy giặt' })).toBeInTheDocument();
  });

  it('searches items case- and diacritic-insensitively by name, notes and URL', async () => {
    const user = userEvent.setup();
    renderApp('/shopping');

    const search = screen.getByRole('searchbox', { name: 'Tìm kiếm' });
    await user.type(search, 'may bay da lat');
    expect(screen.getByRole('article', { name: 'Vé máy bay Đà Lạt' })).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Vali du lịch' })).not.toBeInTheDocument();
    const list = screen.getByRole('region', { name: 'Danh sách mua sắm' });
    expect(within(list).getByText('Hiển thị 1/8 món')).toBeInTheDocument();

    await user.clear(search);
    await user.type(search, 'giao trong tuan');
    expect(
      screen.getByRole('article', { name: 'Sách kỹ năng quản lý tài chính' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'iPhone 16' })).not.toBeInTheDocument();

    await user.clear(search);
    await user.type(search, 'APPLE.COM');
    expect(screen.getByRole('article', { name: 'iPhone 16' })).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Máy giặt' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Xoá từ khoá tìm kiếm' }));
    expect(search).toHaveValue('');
    expect(screen.getByRole('article', { name: 'Máy giặt' })).toBeInTheDocument();
  });

  it('syncs the event filter with the URL and clears it when filters reset', async () => {
    const user = userEvent.setup();
    renderApp('/shopping');

    expect(screen.getByTestId('location').textContent).toBe('/shopping');
    await user.selectOptions(screen.getByLabelText('Sự kiện'), 'ev-dalat-2027');
    expect(screen.getByLabelText('Sự kiện')).toHaveValue('ev-dalat-2027');
    expect(screen.getByTestId('location').textContent).toBe('/shopping?event=ev-dalat-2027');

    await user.click(screen.getByRole('button', { name: 'Xoá bộ lọc' }));
    expect(screen.getByLabelText('Sự kiện')).toHaveValue('ALL');
    expect(screen.getByTestId('location').textContent).toBe('/shopping');
  });

  it('degrades an unknown event filter to all events and cleans the URL', async () => {
    renderApp('/shopping?event=ev-da-xoa');

    expect(screen.getByLabelText('Sự kiện')).toHaveValue('ALL');
    expect(screen.getByRole('article', { name: 'iPhone 16' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/shopping'));
  });

  it('sorts by price descending', async () => {
    const user = userEvent.setup();
    renderApp('/shopping');

    await user.selectOptions(screen.getByLabelText('Sắp xếp'), 'PRICE_DESC');
    const articles = screen.getAllByRole('article');
    expect(articles[0]).toHaveAccessibleName('iPhone 16');
    expect(articles[1]).toHaveAccessibleName('Máy giặt');
  });

  it('creates a new item with validation and links it to an event and savings goal', async () => {
    const user = userEvent.setup();
    renderApp('/shopping');

    await user.click(screen.getByRole('button', { name: 'Thêm món đồ' }));
    const dialog = screen.getByRole('dialog', { name: 'Thêm món đồ' });

    await user.click(within(dialog).getByRole('button', { name: 'Lưu món đồ' }));
    expect(within(dialog).getByText('Nhập tên món đồ.')).toBeInTheDocument();
    expect(within(dialog).getByText('Nhập giá dự kiến lớn hơn 0đ.')).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText(/Tên món đồ/), 'Máy lọc không khí');
    await user.type(within(dialog).getByLabelText(/Giá dự kiến/), '3500000');
    fireEvent.change(within(dialog).getByLabelText('Ngày dự kiến mua'), {
      target: { value: '2027-04-10' },
    });
    await user.selectOptions(within(dialog).getByLabelText('Ưu tiên'), 'HIGH');
    await user.selectOptions(within(dialog).getByLabelText('Gắn với sự kiện'), 'ev-dalat-2027');
    await user.selectOptions(within(dialog).getByLabelText('Gắn với quỹ tiết kiệm'), 'sg-iphone');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu món đồ' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Đã thêm món đồ vào kế hoạch mua sắm.');
    const created = screen.getByRole('article', { name: 'Máy lọc không khí' });
    expect(within(created).getByText('3.500.000đ')).toBeInTheDocument();
    expect(within(created).getByRole('link', { name: 'Du lịch Đà Lạt' })).toHaveAttribute(
      'href',
      '/events/ev-dalat-2027',
    );
    expect(within(created).getByRole('link', { name: 'Mua iPhone 16' })).toHaveAttribute(
      'href',
      '/savings',
    );
  });

  it('edits an item and cancels or restores it', async () => {
    const user = userEvent.setup();
    renderApp('/shopping');

    await user.click(screen.getByRole('button', { name: 'Sửa Máy giặt' }));
    const dialog = screen.getByRole('dialog', { name: 'Sửa món đồ' });
    const name = within(dialog).getByLabelText(/Tên món đồ/);
    await user.clear(name);
    await user.type(name, 'Máy giặt cửa ngang');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu món đồ' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Máy giặt cửa ngang' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Huỷ món Máy giặt cửa ngang' }));
    const cancelled = screen.getByRole('article', { name: 'Máy giặt cửa ngang' });
    expect(within(cancelled).getByText('Đã huỷ')).toBeInTheDocument();
    expect(within(cancelled).getByText('Đã huỷ')).toHaveClass('line-through');

    await user.click(screen.getByRole('button', { name: 'Khôi phục Máy giặt cửa ngang' }));
    expect(
      within(screen.getByRole('article', { name: 'Máy giặt cửa ngang' })).getByText(
        'Đang lên kế hoạch',
      ),
    ).toBeInTheDocument();
  });

  it('deletes planned items after confirmation while purchased items must be reverted first', async () => {
    const user = userEvent.setup();
    renderApp('/shopping');

    const purchased = screen.getByRole('article', { name: 'Vali du lịch' });
    expect(within(purchased).queryByRole('button', { name: /Xoá/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Xoá Đồng hồ thông minh' }));
    const dialog = screen.getByRole('dialog', { name: 'Xoá món đồ?' });
    await user.click(within(dialog).getByRole('button', { name: 'Xoá món đồ' }));

    expect(screen.queryByRole('article', { name: 'Đồng hồ thông minh' })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Đã xoá “Đồng hồ thông minh” khỏi kế hoạch mua sắm.',
    );
  });

  it('marks an event-linked item purchased, adds an event cost line, then reverts both', async () => {
    const user = userEvent.setup();
    renderApp('/shopping');

    await user.click(screen.getByRole('button', { name: 'Đánh dấu đã mua Vé máy bay Đà Lạt' }));
    const dialog = screen.getByRole('dialog', { name: 'Đánh dấu đã mua' });
    await user.click(within(dialog).getByRole('button', { name: 'Xác nhận đã mua' }));
    expect(within(dialog).getByText('Nhập giá thực tế lớn hơn 0đ.')).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText(/Giá thực tế/), '1100000');
    await user.click(within(dialog).getByRole('button', { name: 'Xác nhận đã mua' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const purchased = screen.getByRole('article', { name: 'Vé máy bay Đà Lạt' });
    expect(within(purchased).getByText('Đã mua')).toBeInTheDocument();
    expect(within(purchased).getByText('Thực tế 1.100.000đ')).toBeInTheDocument();
    expect(within(purchased).queryByRole('button', { name: /Xoá/ })).not.toBeInTheDocument();

    const storedCalendar = JSON.parse(
      window.localStorage.getItem(calendarStorageKey(MINH_SESSION.id)) ?? 'null',
    ) as CalendarData | null;
    const dalat = storedCalendar?.events.find((event) => event.id === 'ev-dalat-2027');
    expect(
      dalat?.costLines.some(
        (line) => line.title === 'Vé máy bay Đà Lạt' && line.actualAmount === 1_100_000,
      ),
    ).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Hoàn tác mua Vé máy bay Đà Lạt' }));
    const reverted = screen.getByRole('article', { name: 'Vé máy bay Đà Lạt' });
    expect(within(reverted).getByText('Đang lên kế hoạch')).toBeInTheDocument();
    expect(within(reverted).queryByText('Thực tế 1.100.000đ')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Đã hoàn tác mua “Vé máy bay Đà Lạt” và trả lại trạng thái đang lên kế hoạch.',
    );

    const storedAfterRevert = JSON.parse(
      window.localStorage.getItem(calendarStorageKey(MINH_SESSION.id)) ?? 'null',
    ) as CalendarData | null;
    const dalatAfter = storedAfterRevert?.events.find((event) => event.id === 'ev-dalat-2027');
    expect(dalatAfter?.costLines.some((line) => line.title === 'Vé máy bay Đà Lạt')).toBe(false);
  });

  it('opens the prefilled create dialog from the event detail link', async () => {
    renderApp('/shopping?event=ev-dalat-2027&new=1');

    const dialog = screen.getByRole('dialog', { name: 'Thêm món đồ' });
    expect(within(dialog).getByLabelText('Gắn với sự kiện')).toHaveValue('ev-dalat-2027');
    expect(screen.getByLabelText('Sự kiện')).toHaveValue('ev-dalat-2027');
    await waitFor(() =>
      expect(screen.getByTestId('location').textContent).toBe('/shopping?event=ev-dalat-2027'),
    );
  });

  it('persists created items per user in localStorage', async () => {
    const user = userEvent.setup();
    renderApp('/shopping');

    await user.click(screen.getByRole('button', { name: 'Thêm món đồ' }));
    const dialog = screen.getByRole('dialog', { name: 'Thêm món đồ' });
    await user.type(within(dialog).getByLabelText(/Tên món đồ/), 'Nồi chiên không dầu');
    await user.type(within(dialog).getByLabelText(/Giá dự kiến/), '1800000');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu món đồ' }));

    const stored = JSON.parse(
      window.localStorage.getItem(shoppingStorageKey(MINH_SESSION.id)) ?? 'null',
    ) as ShoppingData | null;
    const item = stored?.items.find((entry) => entry.name === 'Nồi chiên không dầu');
    expect(item).toMatchObject({
      estimatedPrice: 1_800_000,
      status: 'PLANNED',
      priority: 'MEDIUM',
    });
  });

  it('explains the page, each item field and the planned total after saving', async () => {
    const user = userEvent.setup();
    renderApp('/shopping');

    const guide = screen.getByRole('region', { name: 'Hướng dẫn nhanh' });
    expect(guide).toHaveTextContent('Chỉ khi bạn bấm “Đã mua”, FinMate mới ghi một khoản chi thật');
    await user.click(within(guide).getByRole('button', { name: 'Xem cách dùng' }));
    expect(within(guide).getByText(/“Tổng dự kiến” cộng giá dự kiến/)).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Thêm món đồ' }));
    const dialog = screen.getByRole('dialog', { name: 'Thêm món đồ' });
    const price = within(dialog).getByLabelText(/Giá dự kiến/);
    expect(price).toHaveAccessibleDescription(
      'Số tiền bạn dự tính chi, dùng để tính “Tổng dự kiến”.',
    );
    expect(within(dialog).queryByText('Sau khi lưu')).not.toBeInTheDocument();

    await user.type(price, '3500000');
    const afterSave = within(dialog).getByText('Sau khi lưu').closest('[data-slot="alert-banner"]');
    expect(afterSave).toHaveTextContent('“Tổng dự kiến” của danh sách: 36.500.000đ → 40.000.000đ.');

    await user.selectOptions(within(dialog).getByLabelText('Trạng thái'), 'CANCELLED');
    expect(afterSave).toHaveTextContent('36.500.000đ → 36.500.000đ.');
  });

  it('shows Milo with a first step when the shopping list is empty', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(shoppingStorageKey(MINH_SESSION.id), JSON.stringify({ items: [] }));
    renderApp('/shopping');

    const list = screen.getByRole('region', { name: 'Danh sách mua sắm' });
    expect(within(list).getByRole('img', { name: 'Milo tiết kiệm' })).toBeInTheDocument();
    expect(within(list).getByText('Lên kế hoạch cho món đồ tiếp theo')).toBeInTheDocument();
    expect(within(list).queryByText('Không có món đồ nào khớp bộ lọc')).not.toBeInTheDocument();

    await user.click(within(list).getByRole('button', { name: 'Thêm món đầu tiên' }));
    expect(screen.getByRole('dialog', { name: 'Thêm món đồ' })).toBeInTheDocument();
  });
});
