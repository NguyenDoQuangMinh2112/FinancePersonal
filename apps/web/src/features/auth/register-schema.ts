import { tr } from '@/lib/i18n';
import { z } from 'zod';
import { emailFieldSchema, passwordFieldSchema } from './fields';

/** POST /auth/register body with Vietnamese validation messages (1–50 name, 8–72 password). */
export const registerSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, { error: tr('Vui lòng nhập tên hiển thị.') })
    .max(50, { error: tr('Tên hiển thị không được vượt quá 50 ký tự.') }),
  email: emailFieldSchema,
  password: passwordFieldSchema,
});

export type RegisterFormValues = z.infer<typeof registerSchema>;
