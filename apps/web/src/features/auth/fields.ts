import { tr } from '@/lib/i18n';
import { z } from 'zod';

const EMAIL_MAX = 254;
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 72;

export const emailFieldSchema = z
  .string()
  .trim()
  .min(1, { error: tr('Vui lòng nhập email.') })
  .max(EMAIL_MAX, { error: tr('Email quá dài, tối đa 254 ký tự.') })
  .pipe(z.email({ error: tr('Email chưa đúng định dạng, ví dụ: minh@gmail.com.') }));

export const passwordFieldSchema = z
  .string()
  .min(1, { error: tr('Vui lòng nhập mật khẩu.') })
  .pipe(
    z
      .string()
      .min(PASSWORD_MIN, { error: tr('Mật khẩu phải có ít nhất 8 ký tự.') })
      .max(PASSWORD_MAX, { error: tr('Mật khẩu không được vượt quá 72 ký tự.') }),
  );
