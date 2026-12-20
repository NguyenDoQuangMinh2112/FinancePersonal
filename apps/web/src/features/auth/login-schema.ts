import { z } from 'zod';

/** Mirrors the auth contract (API_SPECIFICATION.md §2) with Vietnamese messages. */
export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, { error: 'Vui lòng nhập email.' })
    .max(254, { error: 'Email quá dài.' })
    .pipe(z.email({ error: 'Email không hợp lệ.' })),
  password: z
    .string()
    .min(1, { error: 'Vui lòng nhập mật khẩu.' })
    .pipe(
      z
        .string()
        .min(8, { error: 'Mật khẩu phải có ít nhất 8 ký tự.' })
        .max(72, { error: 'Mật khẩu không được vượt quá 72 ký tự.' }),
    ),
});

export type LoginFormValues = z.infer<typeof loginSchema>;
