import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '@/app/App';
import { SESSION_STORAGE_KEY } from '@/features/auth/return-to';
import { calendarStorageKey } from './calendar-storage';
import { createSeedCalendarData } from './seed-data';
import type { CalendarData, CalendarEvent } from './types';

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

describe('Calendar page', () => {
  it('shows the March 2027 month view with seeded events and summary totals', () => {
    renderApp('/calendar');

    expect(screen.getByRole('heading', { level: 1, name: 'Lịch & Sự kiện' })).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Lịch tháng 3 năm 2027' });
    expect(within(table).getByText('09:00 Hẹn khám sức khỏe định kỳ')).toBeInTheDocument();
    expect(within(table).getAllByRole('link', { name: 'Du lịch Đà Lạt' })).toHaveLength(3);

    const overview = screen.getByRole('region', { name: 'Tổng quan lịch và sự kiện' });
    expect(within(overview).getByText('Sự kiện tháng 3')).toBeInTheDocument();
    expect(within(overview).getByText('Chi phí dự kiến')).toBeInTheDocument();
    expect(within(overview).getByText('Checklist')).toBeInTheDocument();
    expect(
      within(overview).getByRole('progressbar', { name: 'Tiến độ checklist sự kiện' }),
    ).toBeInTheDocument();
  });

  it('switches between week, day, agenda and month views', async () => {
    const user = userEvent.setup();
    renderApp('/calendar');

    await user.click(screen.getByRole('button', { name: 'Tuần' }));
    expect(screen.getByRole('button', { name: 'Tuần' })).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.getByRole('heading', { level: 2, name: '15/03 – 21/03/2027' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Du lịch Đà Lạt/ }).length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: 'Ngày' }));
    expect(screen.getByText(/20 tháng 3 năm 2027/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thêm vào ngày này' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Agenda' }));
    expect(screen.getAllByRole('link', { name: /Tết Nguyên Đán/ }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: /Giáng sinh/ }).length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: 'Tháng' }));
    expect(screen.getByRole('table', { name: 'Lịch tháng 3 năm 2027' })).toBeInTheDocument();
  });

  it('filters events by category and status', async () => {
    const user = userEvent.setup();
    renderApp('/calendar');

    const categoryFilter = screen.getByRole('combobox', { name: 'Lọc theo danh mục' });
    await user.selectOptions(categoryFilter, 'TRAVEL');

    const table = screen.getByRole('table', { name: 'Lịch tháng 3 năm 2027' });
    expect(within(table).queryByText(/Hẹn khám sức khỏe/)).not.toBeInTheDocument();
    expect(within(table).getAllByRole('link', { name: 'Du lịch Đà Lạt' })).toHaveLength(3);

    await user.selectOptions(categoryFilter, 'ALL');
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Lọc theo trạng thái' }),
      'COMPLETED',
    );
    expect(within(table).queryByRole('link', { name: /Du lịch Đà Lạt/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Không có sự kiện nào khớp bộ lọc hiện tại/)).toBeInTheDocument();
  });

  it('clears category and status filters from the filtered empty state', async () => {
    const user = userEvent.setup();
    renderApp('/calendar');

    const categoryFilter = screen.getByRole('combobox', { name: 'Lọc theo danh mục' });
    const statusFilter = screen.getByRole('combobox', { name: 'Lọc theo trạng thái' });
    await user.selectOptions(categoryFilter, 'TRAVEL');
    await user.selectOptions(statusFilter, 'COMPLETED');
    expect(screen.getByText(/Không có sự kiện nào khớp bộ lọc hiện tại/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Xoá bộ lọc' }));

    expect(categoryFilter).toHaveValue('ALL');
    expect(statusFilter).toHaveValue('ALL');
    expect(screen.queryByText(/Không có sự kiện nào khớp bộ lọc hiện tại/)).not.toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Lịch tháng 3 năm 2027' });
    expect(within(table).getByText('09:00 Hẹn khám sức khỏe định kỳ')).toBeInTheDocument();
  });

  it('caps month cells at three events and shows the overflow count', () => {
    const extraEvents: CalendarEvent[] = [1, 2, 3].map((index) => ({
      id: `ev-extra-${index}`,
      title: `Sự kiện phụ ${index}`,
      category: 'PERSONAL',
      startDate: '2027-03-10',
      endDate: '2027-03-10',
      startTime: '00:00',
      endTime: '23:59',
      allDay: true,
      status: 'PLANNED',
      reminder: 'DAY_1',
      costLines: [],
      checklist: [],
      schedule: [],
      createdAt: '2027-03-01T09:00:00.000Z',
    }));
    const seeded: CalendarData = {
      events: [...createSeedCalendarData().events, ...extraEvents],
    };
    window.localStorage.setItem(calendarStorageKey(MINH_SESSION.id), JSON.stringify(seeded));
    renderApp('/calendar');

    const table = screen.getByRole('table', { name: 'Lịch tháng 3 năm 2027' });
    // All-day events sort before timed ones, so the three extras fill the cell
    // and the timed appointment overflows behind the "+1 sự kiện" counter.
    expect(within(table).getByText('Sự kiện phụ 1')).toBeInTheDocument();
    expect(within(table).getByText('Sự kiện phụ 2')).toBeInTheDocument();
    expect(within(table).getByText('Sự kiện phụ 3')).toBeInTheDocument();
    expect(within(table).queryByText(/Hẹn khám sức khỏe định kỳ/)).not.toBeInTheDocument();
    expect(within(table).getByText('+1 sự kiện')).toBeInTheDocument();
  });

  it('saves a new event and opens its detail page with a flash toast', async () => {
    const user = userEvent.setup();
    renderApp('/calendar');

    await user.click(screen.getByRole('button', { name: 'Thêm sự kiện' }));
    const dialog = screen.getByRole('dialog', { name: 'Thêm sự kiện' });
    await user.type(within(dialog).getByLabelText(/Tên sự kiện/), 'Cắm trại Mộc Châu');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu & mở chi tiết' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Cắm trại Mộc Châu' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Đã thêm sự kiện mới.');

    const stored = JSON.parse(
      window.localStorage.getItem(calendarStorageKey(MINH_SESSION.id)) ?? 'null',
    ) as CalendarData | null;
    expect(stored?.events.some((event) => event.title === 'Cắm trại Mộc Châu')).toBe(true);
  });

  it('creates a new event from the dialog and lists it in the agenda', async () => {
    const user = userEvent.setup();
    renderApp('/calendar');

    await user.click(screen.getByRole('button', { name: 'Thêm sự kiện' }));
    const dialog = screen.getByRole('dialog', { name: 'Thêm sự kiện' });
    await user.type(within(dialog).getByLabelText(/Tên sự kiện/), 'Sinh nhật Lan');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu sự kiện' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Đã thêm sự kiện mới.');

    const stored = JSON.parse(
      window.localStorage.getItem(calendarStorageKey(MINH_SESSION.id)) ?? 'null',
    ) as CalendarData | null;
    expect(stored?.events.some((event) => event.title === 'Sinh nhật Lan')).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Agenda' }));
    expect(screen.getAllByRole('link', { name: /Sinh nhật Lan/ }).length).toBeGreaterThan(0);
  });

  it('validates required event fields in the create dialog', async () => {
    const user = userEvent.setup();
    renderApp('/calendar');

    await user.click(screen.getByRole('button', { name: 'Thêm sự kiện' }));
    const dialog = screen.getByRole('dialog', { name: 'Thêm sự kiện' });
    await user.click(within(dialog).getByRole('button', { name: 'Lưu sự kiện' }));

    expect(within(dialog).getByText('Nhập tên sự kiện.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Thêm sự kiện' })).toBeInTheDocument();
  });
});

describe('Event detail page', () => {
  it('shows overview, costs, checklist, schedule, linked shopping and notes', () => {
    renderApp('/events/ev-dalat-2027');

    expect(screen.getByRole('heading', { level: 1, name: 'Du lịch Đà Lạt' })).toBeInTheDocument();

    const costs = screen.getByRole('region', { name: 'Chi phí sự kiện' });
    expect(within(costs).getByText('Vé xe khứ hồi')).toBeInTheDocument();
    expect(within(costs).getByText('Homestay 2 đêm')).toBeInTheDocument();

    const checklist = screen.getByRole('region', { name: 'Checklist' });
    expect(within(checklist).getByText('Đặt vé xe')).toBeInTheDocument();
    expect(
      within(checklist).getByRole('progressbar', {
        name: 'Tiến độ checklist sự kiện Du lịch Đà Lạt',
      }),
    ).toHaveAttribute('aria-valuenow', '50');

    const schedule = screen.getByRole('region', { name: 'Lịch trình' });
    expect(within(schedule).getByText('Khởi hành từ Sài Gòn')).toBeInTheDocument();

    const shopping = screen.getByRole('region', { name: 'Mua sắm cho sự kiện' });
    expect(within(shopping).getByText('Vé máy bay Đà Lạt')).toBeInTheDocument();
    expect(within(shopping).getByText('Vali du lịch')).toBeInTheDocument();
    const plannedSummary = within(shopping).getByText('Còn dự kiến mua').parentElement;
    expect(plannedSummary).toHaveTextContent('1.200.000đ');
    expect(plannedSummary).toHaveTextContent('1 món đang lên kế hoạch');
    const purchasedSummary = within(shopping).getByText('Đã mua thực tế').parentElement;
    expect(purchasedSummary).toHaveTextContent('1.650.000đ');
    expect(purchasedSummary).toHaveTextContent('1 món đã mua');
    expect(within(shopping).getByRole('link', { name: 'Xem trong Mua sắm' })).toHaveAttribute(
      'href',
      '/shopping?event=ev-dalat-2027',
    );
    expect(within(shopping).getByRole('link', { name: 'Thêm món đồ' })).toHaveAttribute(
      'href',
      '/shopping?event=ev-dalat-2027&new=1',
    );

    expect(screen.getByText(/Đặt vé xe và homestay trước ngày đi 2 tuần/)).toBeInTheDocument();
  });

  it('adds a cost line, a checklist item and a schedule activity', async () => {
    const user = userEvent.setup();
    renderApp('/events/ev-dalat-2027');

    const costs = screen.getByRole('region', { name: 'Chi phí sự kiện' });
    await user.type(within(costs).getByLabelText('Khoản chi'), 'Thuê xe máy');
    await user.type(within(costs).getByLabelText('Dự kiến'), '550000');
    await user.click(within(costs).getByRole('button', { name: 'Thêm khoản' }));
    expect(within(costs).getByText('Thuê xe máy')).toBeInTheDocument();
    expect(within(costs).getByText('550.000đ')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Thêm việc cần làm'), 'Mua áo ấm');
    await user.click(screen.getByRole('button', { name: 'Thêm' }));
    const checkbox = screen.getByRole('checkbox', { name: /Mua áo ấm/ });
    expect(checkbox).not.toBeChecked();

    const schedule = screen.getByRole('region', { name: 'Lịch trình' });
    await user.type(within(schedule).getByLabelText('Hoạt động'), 'Dạo hồ Xuân Hương');
    await user.click(within(schedule).getByRole('button', { name: 'Thêm hoạt động' }));
    expect(within(schedule).getByText('Dạo hồ Xuân Hương')).toBeInTheDocument();
  });

  it('toggles checklist items and event status, then edits the event', async () => {
    const user = userEvent.setup();
    renderApp('/events/ev-dalat-2027');

    const firstCheck = screen.getByRole('checkbox', { name: /Đặt vé xe/ });
    expect(firstCheck).toBeChecked();
    await user.click(firstCheck);
    expect(screen.getByRole('status')).toHaveTextContent('Đã bỏ đánh dấu “Đặt vé xe”.');
    expect(screen.getByRole('checkbox', { name: /Đặt vé xe/ })).not.toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Đánh dấu hoàn thành' }));
    expect(screen.getByText('Đã hoàn thành')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Đã chuyển trạng thái sự kiện sang “Đã hoàn thành”.',
    );

    await user.click(screen.getByRole('button', { name: 'Sửa' }));
    const dialog = screen.getByRole('dialog', { name: 'Sửa sự kiện' });
    const title = within(dialog).getByLabelText(/Tên sự kiện/);
    await user.clear(title);
    await user.type(title, 'Du lịch Đà Lạt 2027');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu sự kiện' }));

    expect(
      screen.getByRole('heading', { level: 1, name: 'Du lịch Đà Lạt 2027' }),
    ).toBeInTheDocument();
  });

  it('deletes an event and unlinks related shopping items while keeping them', async () => {
    const user = userEvent.setup();
    renderApp('/events/ev-dalat-2027');

    await user.click(screen.getByRole('button', { name: 'Xoá sự kiện Du lịch Đà Lạt' }));
    const dialog = screen.getByRole('dialog', { name: 'Xoá sự kiện?' });
    await user.click(within(dialog).getByRole('button', { name: 'Xoá sự kiện' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Lịch & Sự kiện' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Đã xoá sự kiện “Du lịch Đà Lạt”. Các món mua sắm liên quan vẫn được giữ lại.',
    );

    const storedShopping = JSON.parse(
      window.localStorage.getItem(`finmate.preview.shopping.v1:${MINH_SESSION.id}`) ?? 'null',
    ) as { items: Array<{ name: string; eventId: string | null }> } | null;
    const linked = storedShopping?.items.find((item) => item.name === 'Vé máy bay Đà Lạt');
    expect(linked).toBeDefined();
    expect(linked?.eventId).toBeNull();
  });

  it('shows a not-found state for an unknown event', () => {
    renderApp('/events/khong-ton-tai');

    expect(screen.getByRole('heading', { name: 'Không tìm thấy sự kiện' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Về Lịch & Sự kiện' })).toBeInTheDocument();
  });
});
