export type AuthErrorCode = 'INVALID_CREDENTIALS' | 'EMAIL_TAKEN' | 'RATE_LIMITED' | 'UNKNOWN';

export class AuthError extends Error {
  readonly code: AuthErrorCode;

  constructor(code: AuthErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'AuthError';
    this.code = code;
  }
}

export interface AuthErrorDisplay {
  title: string;
  message: string;
}

/** Maps auth failures to the Vietnamese banner copy in the screen spec. */
export function getAuthErrorDisplay(error: unknown): AuthErrorDisplay {
  if (error instanceof AuthError) {
    if (error.code === 'INVALID_CREDENTIALS') {
      return {
        title: 'Không thể đăng nhập',
        message: 'Email hoặc mật khẩu không đúng. Vui lòng kiểm tra lại và thử lại.',
      };
    }

    if (error.code === 'EMAIL_TAKEN') {
      return {
        title: 'Email đã được sử dụng',
        message: 'Đã có tài khoản với email này. Vui lòng đăng nhập hoặc dùng email khác.',
      };
    }

    if (error.code === 'RATE_LIMITED') {
      return {
        title: 'Bạn đã thử quá nhiều lần',
        message:
          'Vì lý do bảo mật, vui lòng chờ 15 phút trước khi thử đăng nhập lại với email này.',
      };
    }
  }

  return {
    title: 'Không thể đăng nhập',
    message: 'Đã có lỗi xảy ra. Vui lòng thử lại sau ít phút.',
  };
}

/** Registration-specific mapping (same codes, heading mentions account creation). */
export function getRegisterErrorDisplay(error: unknown): AuthErrorDisplay {
  if (error instanceof AuthError && error.code === 'EMAIL_TAKEN') {
    return {
      title: 'Email đã được sử dụng',
      message: 'Đã có tài khoản với email này. Vui lòng đăng nhập hoặc dùng email khác.',
    };
  }

  if (error instanceof AuthError && error.code === 'RATE_LIMITED') {
    return {
      title: 'Bạn đã thử quá nhiều lần',
      message: 'Vì lý do bảo mật, vui lòng chờ 1 giờ trước khi tạo tài khoản mới.',
    };
  }

  const fallback = getAuthErrorDisplay(error);
  return { ...fallback, title: 'Không thể tạo tài khoản' };
}
