import { z } from 'zod';
import { passwordFieldSchema } from './fields';
import { isValidTimezone } from './timezones';

export const profileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, { error: 'Vui lòng nhập tên hiển thị.' })
    .max(50, { error: 'Tên hiển thị không được vượt quá 50 ký tự.' }),
  timezone: z.string().refine((value) => isValidTimezone(value), {
    error: 'Múi giờ không hợp lệ.',
  }),
});

export type ProfileFormValues = z.infer<typeof profileSchema>;

export const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, { error: 'Vui lòng nhập mật khẩu hiện tại.' }),
    newPassword: passwordFieldSchema,
    confirmPassword: z.string().min(1, { error: 'Vui lòng xác nhận mật khẩu mới.' }),
  })
  .superRefine((data, ctx) => {
    if (data.newPassword && data.currentPassword && data.newPassword === data.currentPassword) {
      ctx.addIssue({
        code: 'custom',
        path: ['newPassword'],
        message: 'Mật khẩu mới phải khác mật khẩu hiện tại.',
      });
    }
    if (data.confirmPassword && data.newPassword !== data.confirmPassword) {
      ctx.addIssue({
        code: 'custom',
        path: ['confirmPassword'],
        message: 'Mật khẩu xác nhận không khớp.',
      });
    }
  });

export type PasswordFormValues = z.infer<typeof passwordSchema>;
