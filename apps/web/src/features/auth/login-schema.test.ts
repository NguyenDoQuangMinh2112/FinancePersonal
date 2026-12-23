import { describe, expect, it } from 'vitest';
import { loginSchema } from './login-schema';

describe('loginSchema', () => {
  it('requires email and password with Vietnamese messages', () => {
    const result = loginSchema.safeParse({ email: '', password: '' });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.message)).toEqual([
        'Vui lòng nhập email.',
        'Vui lòng nhập mật khẩu.',
      ]);
    }
  });

  it('rejects an invalid email and a short password', () => {
    const result = loginSchema.safeParse({ email: 'khong-phai-email', password: '1234567' });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.message)).toEqual([
        'Email chưa đúng định dạng, ví dụ: minh@gmail.com.',
        'Mật khẩu phải có ít nhất 8 ký tự.',
      ]);
    }
  });

  it('accepts a valid login and trims the email', () => {
    const result = loginSchema.safeParse({
      email: '  minh.nguyen@example.com  ',
      password: 'matkhau123',
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBe('minh.nguyen@example.com');
    }
  });

  it('rejects passwords longer than 72 characters', () => {
    const result = loginSchema.safeParse({ email: 'a@b.co', password: 'x'.repeat(73) });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe('Mật khẩu không được vượt quá 72 ký tự.');
    }
  });
});
