import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/App';
import { AuthProvider } from './AuthProvider';
import { AuthContext, useAuth, type AuthContextValue } from './auth-context';
import { AuthError } from './errors';
import { LoginPage } from './LoginPage';
import { SESSION_STORAGE_KEY } from './return-to';

beforeEach(() => {
  window.localStorage.clear();
  // The Dashboard's daily-budget widget calls the real API once signed in; stub a
  // harmless empty response so these auth-flow tests never hit the network.
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status: 200 })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderApp(initialPath = '/login') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <App />
    </MemoryRouter>,
  );
}

function renderLoginWithContext(login: AuthContextValue['login']) {
  const value: AuthContextValue = {
    user: null,
    login,
    register: vi.fn(),
    logout: vi.fn(),
    logoutAll: vi.fn(),
    completeOnboarding: vi.fn(),
    updateProfile: vi.fn(),
    changePassword: vi.fn(),
  };
  return render(
    <AuthContext.Provider value={value}>
      <MemoryRouter initialEntries={['/login']}>
        <LoginPage />
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

async function fillCredentials(email = 'minh.nguyen@example.com', password = 'matkhau123') {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText(/Email/), email);
  await user.type(screen.getByLabelText(/Mật khẩu/), password);
  return user;
}

describe('Login screen', () => {
  it('renders the split brand panel, heading, fields and switch link', () => {
    renderApp('/login');

    expect(
      screen.getByRole('heading', { level: 1, name: 'Chào mừng trở lại!' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        name: 'Quản lý chi tiêu thông minh, sống chủ động mỗi ngày.',
      }),
    ).toBeInTheDocument();

    for (const feature of [
      'Ghi chi tiêu bằng giọng nói và trợ lý AI',
      'Ngân sách, mục tiêu và dự báo rõ ràng',
      'Theo dõi dòng tiền và tài sản mỗi ngày',
      'Dữ liệu tài chính cá nhân của riêng bạn',
    ]) {
      expect(screen.getByText(feature)).toBeInTheDocument();
    }
    expect(screen.getByText('Dữ liệu riêng tư')).toBeInTheDocument();
    expect(screen.getByText('Danh mục chi tiêu')).toBeInTheDocument();
    expect(screen.getByText('Trợ lý AI')).toBeInTheDocument();

    const email = screen.getByLabelText(/Email/);
    expect(email).toHaveAttribute('type', 'email');
    expect(email).toHaveAttribute('autocomplete', 'email');
    const password = screen.getByLabelText(/Mật khẩu/);
    expect(password).toHaveAttribute('type', 'password');
    expect(password).toHaveAttribute('autocomplete', 'current-password');

    expect(screen.getByRole('button', { name: 'Đăng nhập' })).toBeEnabled();
    expect(screen.getByRole('link', { name: 'Đăng nhập' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Đăng ký' })).toHaveAttribute('href', '/register');
  });

  it('shows inline validation errors on submit and after blur', async () => {
    const user = userEvent.setup();
    renderApp('/login');

    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(await screen.findByText('Vui lòng nhập email.')).toBeInTheDocument();
    expect(screen.getByText('Vui lòng nhập mật khẩu.')).toBeInTheDocument();
    expect(screen.getByLabelText(/Email/)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(/Mật khẩu/)).toHaveAttribute('aria-invalid', 'true');

    await user.type(screen.getByLabelText(/Email/), 'khong-phai-email');
    await user.type(screen.getByLabelText(/Mật khẩu/), '1234567');
    await user.tab();

    expect(
      await screen.findByText('Email chưa đúng định dạng, ví dụ: minh@gmail.com.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Mật khẩu phải có ít nhất 8 ký tự.')).toBeInTheDocument();
    // The hint stays next to the error, so the fix is right there.
    expect(screen.getByLabelText(/Mật khẩu/)).toHaveAccessibleDescription(
      'Mật khẩu bạn đặt khi đăng ký, dài từ 8 đến 72 ký tự. Mật khẩu phải có ít nhất 8 ký tự.',
    );
  });

  it('toggles password visibility with an accessible label', async () => {
    const user = userEvent.setup();
    renderApp('/login');

    const password = screen.getByLabelText(/Mật khẩu/);
    expect(password).toHaveAttribute('type', 'password');

    const show = screen.getByRole('button', { name: 'Hiện mật khẩu' });
    expect(show).toHaveAttribute('aria-pressed', 'false');
    await user.click(show);

    expect(password).toHaveAttribute('type', 'text');
    const hide = screen.getByRole('button', { name: 'Ẩn mật khẩu' });
    expect(hide).toHaveAttribute('aria-pressed', 'true');

    await user.click(hide);
    expect(password).toHaveAttribute('type', 'password');
  });

  it('signs in, shows the pending spinner, persists the session and opens Dashboard', async () => {
    renderApp('/login');

    const user = await fillCredentials();
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    const pending = await screen.findByRole('button', { name: /Đang đăng nhập/ });
    expect(pending).toBeDisabled();
    expect(pending.querySelector('svg')).toHaveClass('animate-spin');

    expect(
      await screen.findByRole('heading', { level: 1, name: /Xin chào Minh Nguyen/ }),
    ).toBeInTheDocument();

    const stored = JSON.parse(window.localStorage.getItem(SESSION_STORAGE_KEY) ?? 'null');
    expect(stored).toEqual({
      id: 'preview-minh.nguyen@example.com',
      email: 'minh.nguyen@example.com',
      displayName: 'Minh Nguyen',
      timezone: 'Asia/Ho_Chi_Minh',
      locale: 'vi',
      onboarded: true,
    });
  });

  it('redirects signed-in users away from /login to the Dashboard', () => {
    window.localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ id: 'preview-a@b.co', email: 'a@b.co', displayName: 'Lan' }),
    );

    renderApp('/login');

    expect(screen.getByRole('heading', { level: 1, name: /Xin chào Lan/ })).toBeInTheDocument();
  });

  it('returns to the original protected route after login', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <MemoryRouter
            initialEntries={[
              {
                pathname: '/login',
                state: { from: { pathname: '/transactions', search: '?type=expense' } },
              },
            ]}
          >
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/transactions" element={<h1>Danh sách giao dịch</h1>} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    );

    const user = await fillCredentials('alex@example.com');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(await screen.findByRole('heading', { name: 'Danh sách giao dịch' })).toBeInTheDocument();
  });

  it('shows the server error banner for invalid credentials and moves focus to it', async () => {
    const login = vi.fn().mockRejectedValue(new AuthError('INVALID_CREDENTIALS'));
    renderLoginWithContext(login);

    const user = await fillCredentials('alex@example.com', 'sai-mat-khau');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('Không thể đăng nhập')).toBeInTheDocument();
    expect(
      within(alert).getByText('Email hoặc mật khẩu không đúng. Vui lòng kiểm tra lại và thử lại.'),
    ).toBeInTheDocument();
    expect(alert.parentElement).toHaveFocus();
    expect(login).toHaveBeenCalledTimes(1);
  });

  it('shows a retry hint when rate limited', async () => {
    const login = vi.fn().mockRejectedValue(new AuthError('RATE_LIMITED'));
    renderLoginWithContext(login);

    const user = await fillCredentials('alex@example.com', 'matkhau123');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('Bạn đã thử quá nhiều lần')).toBeInTheDocument();
    expect(within(alert).getByText(/15 phút/)).toBeInTheDocument();
  });

  it('opens the Register screen from the auth tabs', async () => {
    const user = userEvent.setup();
    renderApp('/login');

    await user.click(screen.getByRole('link', { name: 'Đăng ký' }));

    expect(screen.getByRole('heading', { level: 1, name: 'Tạo tài khoản' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Tên hiển thị/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Đăng nhập' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'Đăng ký' })).toHaveAttribute('aria-current', 'page');
  });

  it('shows a recovery hint instead of a dead-end forgot-password link', async () => {
    const user = userEvent.setup();
    renderApp('/login');

    await user.click(screen.getByRole('button', { name: 'Quên mật khẩu?' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Tính năng khôi phục mật khẩu sẽ khả dụng khi hệ thống tài khoản chính thức được kết nối.',
    );
  });

  it('keeps the session in memory only when “Ghi nhớ đăng nhập” is unchecked', async () => {
    renderApp('/login');

    const user = await fillCredentials('khong.nho@example.com', 'matkhau123');
    await user.click(screen.getByRole('checkbox', { name: 'Ghi nhớ đăng nhập' }));
    expect(screen.getByRole('checkbox', { name: 'Ghi nhớ đăng nhập' })).not.toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: /Xin chào Khong Nho/ }),
    ).toBeInTheDocument();
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it('redirects protected screens to login and signs out from the account menu', async () => {
    renderApp('/dashboard');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Chào mừng trở lại!' }),
    ).toBeInTheDocument();

    const user = await fillCredentials('alex@example.com');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    await screen.findByRole('heading', { level: 1, name: /Xin chào Alex/ });

    await user.click(screen.getByRole('button', { name: 'Tài khoản của Alex' }));
    await user.click(screen.getByRole('menuitem', { name: 'Đăng xuất' }));
    const confirm = screen.getByRole('alertdialog', { name: 'Đăng xuất khỏi FinMate?' });
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).not.toBeNull();
    await user.click(within(confirm).getByRole('button', { name: 'Đăng xuất' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Chào mừng trở lại!' }),
    ).toBeInTheDocument();
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it("drops the previous account's cached queries on sign-out", async () => {
    window.localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        id: 'user-a',
        email: 'a@example.com',
        displayName: 'A',
        timezone: 'Asia/Ho_Chi_Minh',
        locale: 'vi-VN',
        onboarded: true,
      }),
    );
    const client = new QueryClient();
    client.setQueryData(['reports', 'annual', 2026], { owner: 'user-a' });
    function SignOut() {
      const { logout } = useAuth();
      return (
        <button type="button" onClick={logout}>
          Thoát
        </button>
      );
    }
    render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <SignOut />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await userEvent.setup().click(screen.getByRole('button', { name: 'Thoát' }));

    expect(client.getQueryData(['reports', 'annual', 2026])).toBeUndefined();
  });
});
