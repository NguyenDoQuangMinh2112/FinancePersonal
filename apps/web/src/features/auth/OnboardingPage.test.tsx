import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/App';
import { AuthContext, type AuthContextValue } from './auth-context';
import { PREVIEW_ACCOUNTS_STORAGE_KEY } from './demo-auth';
import { AuthError } from './errors';
import { OnboardingPage } from './OnboardingPage';
import { SESSION_STORAGE_KEY } from './return-to';
import type { AuthUser } from './types';

const LAN_ANH: AuthUser = {
  id: 'preview-lan.anh@example.com',
  email: 'lan.anh@example.com',
  displayName: 'Lan Anh',
  timezone: 'Asia/Ho_Chi_Minh',
  locale: 'vi',
  onboarded: false,
};

beforeEach(() => {
  window.localStorage.clear();
  // The Dashboard's daily-budget widget calls the real API once onboarding completes;
  // stub a harmless empty response so these tests never hit the network.
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status: 200 })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function seedSession(user: Partial<AuthUser> = {}) {
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ ...LAN_ANH, ...user }));
}

function renderApp(initialPath = '/onboarding') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <App />
    </MemoryRouter>,
  );
}

describe('Onboarding screen', () => {
  it('renders the profile card, optional first account and next-step hints', () => {
    seedSession();
    renderApp('/onboarding');

    expect(
      screen.getByRole('heading', { level: 1, name: /Chào mừng đến với FinMate/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Quản lý chi tiêu thông minh, sống chủ động mỗi ngày!'),
    ).toBeInTheDocument();

    expect(screen.getByLabelText(/Tên hiển thị/)).toHaveValue('Lan Anh');
    expect(screen.getByLabelText(/Múi giờ/)).toHaveValue('Asia/Ho_Chi_Minh');
    const locale = screen.getByLabelText('Ngôn ngữ & tiền tệ');
    expect(locale).toHaveValue('Tiếng Việt · VND (vi-VN)');
    expect(locale).toHaveAttribute('readonly');

    expect(screen.getByLabelText('Tên tài khoản')).toHaveValue('');
    expect(screen.getByLabelText('Loại tài khoản')).toHaveValue('CASH');
    expect(screen.getByLabelText('Số dư ban đầu')).toHaveValue('');
    expect(
      screen.getByText('Số dư ban đầu là vốn chủ sở hữu ban đầu, không phải thu nhập.'),
    ).toBeInTheDocument();

    expect(screen.getByText('Bạn sẽ làm gì tiếp theo')).toBeInTheDocument();
    expect(screen.getByText(/Ghi giao dịch đầu tiên/)).toBeInTheDocument();
    expect(screen.getByText(/Đặt ngân sách tháng/)).toBeInTheDocument();
    expect(screen.getByText(/Thử Trợ lý AI/)).toBeInTheDocument();

    expect(screen.getByRole('button', { name: 'Bỏ qua bước này' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Bắt đầu' })).toBeEnabled();
  });

  it('lets Milo greet the new user and explains why each field is needed', () => {
    seedSession();
    renderApp('/onboarding');

    expect(screen.getByRole('img', { name: 'Milo chào mừng' })).toBeInTheDocument();
    expect(screen.getByText(/Chào Lan Anh, mình là Milo!/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Múi giờ/)).toHaveAccessibleDescription(
      'Dùng để tính đúng “hôm nay”, ngân sách theo tháng và giờ của sự kiện.',
    );
    expect(
      screen.getByText(/mỗi khoản thu\/chi đều được ghi vào một tài khoản/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Số dư ban đầu')).toHaveAccessibleDescription(
      'Nhập số tiền đang có trong tài khoản này. Số dư ban đầu là vốn chủ sở hữu ban đầu, không phải thu nhập.',
    );
  });

  it('validates the profile name and requires an account name when a balance is entered', async () => {
    seedSession();
    const user = userEvent.setup();
    renderApp('/onboarding');

    const balance = screen.getByLabelText('Số dư ban đầu');
    await user.type(balance, '500000');
    expect(balance).toHaveValue('500.000');

    await user.clear(screen.getByLabelText(/Tên hiển thị/));
    await user.click(screen.getByRole('button', { name: 'Bắt đầu' }));

    expect(await screen.findByText('Vui lòng nhập tên hiển thị.')).toBeInTheDocument();
    expect(
      screen.getByText('Vui lòng nhập tên tài khoản trước khi nhập số dư ban đầu.'),
    ).toBeInTheDocument();

    // Skip also requires a valid profile.
    await user.click(screen.getByRole('button', { name: 'Bỏ qua bước này' }));
    expect(screen.getByText('Vui lòng nhập tên hiển thị.')).toBeInTheDocument();
  });

  it('skips the optional account, saves the profile and opens Dashboard', async () => {
    seedSession();
    const user = userEvent.setup();
    renderApp('/onboarding');

    await user.clear(screen.getByLabelText(/Tên hiển thị/));
    await user.type(screen.getByLabelText(/Tên hiển thị/), 'Lan');
    await user.selectOptions(screen.getByLabelText(/Múi giờ/), 'Asia/Tokyo');
    await user.click(screen.getByRole('button', { name: 'Bỏ qua bước này' }));

    await waitFor(() => expect(screen.getByRole('button', { name: /Đang lưu/ })).toBeDisabled());
    expect(
      await screen.findByRole('heading', { level: 1, name: /Xin chào Lan/ }),
    ).toBeInTheDocument();

    const stored = JSON.parse(window.localStorage.getItem(SESSION_STORAGE_KEY) ?? 'null');
    expect(stored).toMatchObject({
      displayName: 'Lan',
      timezone: 'Asia/Tokyo',
      onboarded: true,
    });
    expect(window.localStorage.getItem(PREVIEW_ACCOUNTS_STORAGE_KEY)).toBeNull();
  });

  it('saves profile and first account, then opens Dashboard', async () => {
    seedSession();
    const user = userEvent.setup();
    renderApp('/onboarding');

    await user.clear(screen.getByLabelText(/Tên hiển thị/));
    await user.type(screen.getByLabelText(/Tên hiển thị/), 'Minh mới');
    await user.type(screen.getByLabelText('Tên tài khoản'), 'Ví tiền mặt');
    await user.selectOptions(screen.getByLabelText('Loại tài khoản'), 'BANK');
    await user.type(screen.getByLabelText('Số dư ban đầu'), '5000000');

    expect(screen.getByLabelText('Số dư ban đầu')).toHaveValue('5.000.000');
    await user.click(screen.getByRole('button', { name: 'Bắt đầu' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: /Xin chào Minh mới/ }),
    ).toBeInTheDocument();

    const stored = JSON.parse(window.localStorage.getItem(SESSION_STORAGE_KEY) ?? 'null');
    expect(stored).toMatchObject({ displayName: 'Minh mới', onboarded: true });

    const accounts = JSON.parse(window.localStorage.getItem(PREVIEW_ACCOUNTS_STORAGE_KEY) ?? '[]');
    expect(accounts).toEqual([{ name: 'Ví tiền mặt', type: 'BANK', openingBalance: 5_000_000 }]);
  });

  it('shows a server error banner when onboarding cannot be saved', async () => {
    const completeOnboarding = vi.fn().mockRejectedValue(new AuthError('UNKNOWN'));
    const value: AuthContextValue = {
      user: { ...LAN_ANH },
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      logoutAll: vi.fn(),
      completeOnboarding,
      updateProfile: vi.fn(),
      changePassword: vi.fn(),
    };
    const user = userEvent.setup();

    render(
      <AuthContext.Provider value={value}>
        <MemoryRouter initialEntries={['/onboarding']}>
          <OnboardingPage />
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    await user.click(screen.getByRole('button', { name: 'Bỏ qua bước này' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Không thể hoàn tất thiết lập');
    expect(alert).toHaveTextContent('Đã có lỗi xảy ra. Vui lòng thử lại sau ít phút.');
    expect(completeOnboarding).toHaveBeenCalledWith({
      displayName: 'Lan Anh',
      timezone: 'Asia/Ho_Chi_Minh',
    });
  });

  it('redirects onboarded users to Dashboard and guests to Login', async () => {
    seedSession({ onboarded: true });
    const { unmount } = renderApp('/onboarding');
    expect(
      await screen.findByRole('heading', { level: 1, name: /Xin chào Lan Anh/ }),
    ).toBeInTheDocument();
    unmount();

    window.localStorage.clear();
    renderApp('/onboarding');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Chào mừng trở lại!' }),
    ).toBeInTheDocument();
  });
});
