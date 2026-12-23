import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/App';
import { AuthContext, type AuthContextValue } from './auth-context';
import { AuthError } from './errors';
import { RegisterPage } from './RegisterPage';
import { SESSION_STORAGE_KEY } from './return-to';

beforeEach(() => {
  window.localStorage.clear();
});

function renderApp(initialPath = '/register') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <App />
    </MemoryRouter>,
  );
}

async function fillRegisterForm(
  name = 'Lan Anh',
  email = 'lan.anh@example.com',
  password = 'matkhau123',
) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText(/Tên hiển thị/), name);
  await user.type(screen.getByLabelText(/Email/), email);
  await user.type(screen.getByLabelText(/Mật khẩu/), password);
  return user;
}

describe('Register screen', () => {
  it('renders the register form with a link back to Login', () => {
    renderApp('/register');

    expect(screen.getByRole('heading', { level: 1, name: 'Tạo tài khoản' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        name: 'Quản lý chi tiêu thông minh, sống chủ động mỗi ngày.',
      }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Tên hiển thị/)).toHaveAttribute('autocomplete', 'name');
    expect(screen.getByLabelText(/Email/)).toHaveAttribute('autocomplete', 'email');
    expect(screen.getByLabelText(/Mật khẩu/)).toHaveAttribute('autocomplete', 'new-password');
    expect(screen.getByRole('button', { name: 'Tạo tài khoản' })).toBeEnabled();
    expect(screen.getByRole('link', { name: 'Đăng nhập' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'Đăng ký' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText(/Dữ liệu demo chỉ lưu trên trình duyệt này/)).toBeInTheDocument();
  });

  it('shows Vietnamese validation messages for empty and invalid fields', async () => {
    const user = userEvent.setup();
    renderApp('/register');

    await user.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));

    expect(await screen.findByText('Vui lòng nhập tên hiển thị.')).toBeInTheDocument();
    expect(screen.getByText('Vui lòng nhập email.')).toBeInTheDocument();
    expect(screen.getByText('Vui lòng nhập mật khẩu.')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Tên hiển thị/), 'a'.repeat(51));
    await user.type(screen.getByLabelText(/Email/), 'khong-phai-email');
    await user.type(screen.getByLabelText(/Mật khẩu/), '1234567');
    await user.tab();

    expect(
      await screen.findByText('Tên hiển thị không được vượt quá 50 ký tự.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Email chưa đúng định dạng, ví dụ: minh@gmail.com.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Mật khẩu phải có ít nhất 8 ký tự.')).toBeInTheDocument();
    expect(screen.getByLabelText(/Email/)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(/Mật khẩu/)).toHaveAccessibleDescription(
      'Từ 8 đến 72 ký tự, không bắt buộc chữ hoa, chữ số hay ký tự đặc biệt. Mật khẩu phải có ít nhất 8 ký tự.',
    );
  });

  it('explains each field and the next step before the user submits', () => {
    renderApp('/register');

    expect(screen.getByLabelText(/Tên hiển thị/)).toHaveAccessibleDescription(
      'FinMate dùng tên này để chào bạn, tối đa 50 ký tự.',
    );
    expect(screen.getByLabelText(/Tên hiển thị/)).toHaveAttribute('placeholder', 'Ví dụ: Minh');
    expect(screen.getByLabelText(/Email/)).toHaveAccessibleDescription(
      'Bạn sẽ dùng email này để đăng nhập.',
    );
    // Same rule as passwordFieldSchema: 8–72 characters, no complexity requirement.
    expect(screen.getByLabelText(/Mật khẩu/)).toHaveAccessibleDescription(
      'Từ 8 đến 72 ký tự, không bắt buộc chữ hoa, chữ số hay ký tự đặc biệt.',
    );
    expect(screen.getByText(/Bước tiếp theo: xác nhận hồ sơ/)).toBeInTheDocument();
  });

  it('toggles password visibility', async () => {
    const user = userEvent.setup();
    renderApp('/register');

    const password = screen.getByLabelText(/Mật khẩu/);
    expect(password).toHaveAttribute('type', 'password');

    await user.click(screen.getByRole('button', { name: 'Hiện mật khẩu' }));
    expect(password).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Ẩn mật khẩu' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.click(screen.getByRole('button', { name: 'Ẩn mật khẩu' }));
    expect(password).toHaveAttribute('type', 'password');
  });

  it('creates the account, stores a not-yet-onboarded session and opens Onboarding', async () => {
    renderApp('/register');

    const user = await fillRegisterForm();
    await user.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));

    const pending = await screen.findByRole('button', { name: /Đang tạo tài khoản/ });
    expect(pending).toBeDisabled();

    expect(
      await screen.findByRole('heading', { level: 1, name: /Chào mừng đến với FinMate/ }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Tên hiển thị/)).toHaveValue('Lan Anh');

    const stored = JSON.parse(window.localStorage.getItem(SESSION_STORAGE_KEY) ?? 'null');
    expect(stored).toEqual({
      id: 'preview-lan.anh@example.com',
      email: 'lan.anh@example.com',
      displayName: 'Lan Anh',
      timezone: 'Asia/Ho_Chi_Minh',
      locale: 'vi',
      onboarded: false,
    });
  });

  it('sends the trimmed register payload to the auth layer', async () => {
    const register = vi.fn().mockRejectedValue(new AuthError('EMAIL_TAKEN'));
    const value: AuthContextValue = {
      user: null,
      login: vi.fn(),
      register,
      logout: vi.fn(),
      logoutAll: vi.fn(),
      completeOnboarding: vi.fn(),
      updateProfile: vi.fn(),
      changePassword: vi.fn(),
    };
    const user = userEvent.setup();

    render(
      <AuthContext.Provider value={value}>
        <MemoryRouter initialEntries={['/register']}>
          <RegisterPage />
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    await user.type(screen.getByLabelText(/Tên hiển thị/), '  Lan Anh  ');
    await user.type(screen.getByLabelText(/Email/), ' lan@example.com ');
    await user.type(screen.getByLabelText(/Mật khẩu/), 'matkhau123');
    await user.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));

    expect(register).toHaveBeenCalledWith({
      displayName: 'Lan Anh',
      email: 'lan@example.com',
      password: 'matkhau123',
    });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Email đã được sử dụng');
    expect(alert).toHaveTextContent(
      'Đã có tài khoản với email này. Vui lòng đăng nhập hoặc dùng email khác.',
    );
  });

  it('navigates back to Login from the switch link', async () => {
    const user = userEvent.setup();
    renderApp('/register');

    await user.click(screen.getByRole('link', { name: 'Đăng nhập' }));

    expect(
      screen.getByRole('heading', { level: 1, name: 'Chào mừng trở lại!' }),
    ).toBeInTheDocument();
  });
});
