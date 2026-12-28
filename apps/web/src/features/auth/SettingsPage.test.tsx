import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/App';
import { SESSION_STORAGE_KEY } from './return-to';
import type { AuthUser } from './types';

const MINH: AuthUser = {
  id: 'preview-minh@example.com',
  email: 'minh@example.com',
  displayName: 'Minh',
  timezone: 'Asia/Ho_Chi_Minh',
  locale: 'vi',
  onboarded: true,
};

beforeEach(() => {
  window.localStorage.clear();
  // The Dashboard's daily-budget widget calls the real API once signed in; stub a
  // harmless empty response so these settings tests never hit the network.
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status: 200 })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderApp(initialPath = '/settings') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <App />
    </MemoryRouter>,
  );
}

function seedSession() {
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(MINH));
}

describe('Settings — Profile & Security', () => {
  it('opens the Profile tab by default with prefilled account fields', () => {
    seedSession();
    renderApp('/settings');

    expect(screen.getByRole('heading', { level: 1, name: 'Cài đặt' })).toBeInTheDocument();
    const profileTab = screen.getByRole('tab', { name: 'Hồ sơ' });
    const securityTab = screen.getByRole('tab', { name: 'Bảo mật' });
    expect(profileTab).toHaveAttribute('aria-selected', 'true');
    expect(securityTab).toHaveAttribute('aria-selected', 'false');

    expect(screen.getByLabelText(/Tên hiển thị/)).toHaveValue('Minh');
    expect(screen.getByLabelText('Múi giờ')).toHaveValue('Asia/Ho_Chi_Minh');
    const email = screen.getByLabelText('Email');
    expect(email).toHaveValue('minh@example.com');
    expect(email).toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: 'Tiếng Việt' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('validates and saves profile updates, updating the greeting and session', async () => {
    seedSession();
    const user = userEvent.setup();
    renderApp('/settings');

    const name = screen.getByLabelText(/Tên hiển thị/);
    await user.clear(name);
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await screen.findByText('Vui lòng nhập tên hiển thị.')).toBeInTheDocument();

    await user.type(name, 'Minh Mới');
    await user.selectOptions(screen.getByLabelText('Múi giờ'), 'Asia/Tokyo');

    const birthDate = screen.getByLabelText('Ngày sinh');
    expect(birthDate).toHaveValue('');
    await user.type(birthDate, '2999-01-01');
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await screen.findByText('Ngày sinh không được ở tương lai.')).toBeInTheDocument();
    await user.clear(birthDate);
    await user.type(birthDate, '1995-03-15');
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => expect(screen.getByRole('button', { name: /Đang lưu/ })).toBeDisabled());
    expect(await screen.findByRole('status')).toHaveTextContent('Đã cập nhật hồ sơ.');
    expect(screen.getByRole('button', { name: 'Tài khoản của Minh Mới' })).toBeInTheDocument();

    const stored = JSON.parse(window.localStorage.getItem(SESSION_STORAGE_KEY) ?? 'null');
    expect(stored).toMatchObject({
      displayName: 'Minh Mới',
      timezone: 'Asia/Tokyo',
      birthDate: '1995-03-15',
      onboarded: true,
    });
  });

  it('switches to the Security tab via tab click and arrow keys', async () => {
    seedSession();
    const user = userEvent.setup();
    renderApp('/settings');

    await user.click(screen.getByRole('tab', { name: 'Bảo mật' }));
    expect(screen.getByRole('tab', { name: 'Bảo mật' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('heading', { level: 2, name: 'Đổi mật khẩu' })).toBeInTheDocument();
    expect(
      screen.getByText('Bản xem trước giao diện: mật khẩu chưa được kiểm tra với máy chủ.'),
    ).toBeInTheDocument();

    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('heading', { level: 2, name: 'Giao diện' })).toBeInTheDocument();
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('tab', { name: 'Hồ sơ' })).toHaveAttribute('aria-selected', 'true');
    expect(
      screen.getByRole('heading', { level: 2, name: 'Thông tin cá nhân' }),
    ).toBeInTheDocument();
  });

  it('explains AI privacy in the Security tab and opens what Milo remembers', async () => {
    seedSession();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ data: [] })),
    );
    const user = userEvent.setup();
    renderApp('/settings?tab=security');

    const card = screen.getByRole('region', { name: 'Quyền riêng tư AI' });
    expect(card).toHaveTextContent(/dịch vụ AI bên thứ ba/);
    expect(card).toHaveTextContent(/lưu tới 30 ngày/);

    await user.click(within(card).getByRole('button', { name: 'Quản lý Ghi nhớ' }));
    expect(await screen.findByRole('dialog', { name: 'Milo ghi nhớ' })).toBeInTheDocument();
  });

  it('validates password rules and confirms a successful password change', async () => {
    seedSession();
    const user = userEvent.setup();
    renderApp('/settings?tab=security');

    expect(screen.getByRole('tab', { name: 'Bảo mật' })).toHaveAttribute('aria-selected', 'true');

    await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));
    expect(await screen.findByText('Vui lòng nhập mật khẩu hiện tại.')).toBeInTheDocument();
    expect(screen.getByText('Vui lòng nhập mật khẩu.')).toBeInTheDocument();
    expect(screen.getByText('Vui lòng xác nhận mật khẩu mới.')).toBeInTheDocument();

    const current = screen.getByLabelText(/Mật khẩu hiện tại/);
    const next = screen.getByLabelText(/^Mật khẩu mới/);
    const confirm = screen.getByLabelText(/Xác nhận mật khẩu mới/);

    await user.type(current, 'matkhau123');
    await user.type(next, 'matkhau123');
    await user.type(confirm, 'matkhau123');
    await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));
    expect(
      await screen.findByText('Mật khẩu mới phải khác mật khẩu hiện tại.'),
    ).toBeInTheDocument();

    await user.clear(next);
    await user.type(next, 'matkhau456');
    await user.clear(confirm);
    await user.type(confirm, 'khong-khop');
    await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));
    expect(await screen.findByText('Mật khẩu xác nhận không khớp.')).toBeInTheDocument();

    await user.clear(confirm);
    await user.type(confirm, 'matkhau456');
    await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Đã đổi mật khẩu. Các thiết bị khác đã được đăng xuất.',
    );
    expect(current).toHaveValue('');
    expect(next).toHaveValue('');
    expect(confirm).toHaveValue('');
  });

  it('confirms logout-all before clearing the session', async () => {
    seedSession();
    const user = userEvent.setup();
    renderApp('/settings?tab=security');

    await user.click(screen.getByRole('button', { name: 'Đăng xuất khỏi mọi thiết bị' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Đăng xuất khỏi mọi thiết bị?' });
    expect(
      within(dialog).getByText(
        'Tất cả thiết bị đang đăng nhập sẽ bị đăng xuất, bao gồm cả thiết bị này.',
      ),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Hủy' }));
    expect(
      screen.queryByRole('alertdialog', { name: 'Đăng xuất khỏi mọi thiết bị?' }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Đăng xuất khỏi mọi thiết bị' }));
    await user.click(
      within(screen.getByRole('alertdialog', { name: 'Đăng xuất khỏi mọi thiết bị?' })).getByRole(
        'button',
        { name: 'Đăng xuất tất cả' },
      ),
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Chào mừng trở lại!' }),
    ).toBeInTheDocument();
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it('marks Settings active in the sidebar and sends guests to Login', async () => {
    seedSession();
    const { unmount } = renderApp('/settings');
    expect(screen.getByRole('link', { name: 'Cài đặt' })).toHaveAttribute('aria-current', 'page');
    unmount();

    window.localStorage.clear();
    renderApp('/settings');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Chào mừng trở lại!' }),
    ).toBeInTheDocument();
  });
});
