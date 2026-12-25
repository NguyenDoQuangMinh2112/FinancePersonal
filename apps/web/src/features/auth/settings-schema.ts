import { z } from 'zod';
import {
  BIRTH_DATE_MAX_AGE,
  BIRTH_DATE_MIN_AGE,
  birthDateBounds,
  isValidDateOnly,
} from '@finmate/contracts';
import { todayDateKey } from '@/features/calendar/date-utils';
import { passwordFieldSchema } from './fields';
import { isValidTimezone } from './timezones';

/** The same rules as the API's `birthDateSchema`, as Vietnamese messages; `null` when valid. */
export function birthDateIssue(value: string, today = todayDateKey()): string | null {
  if (!isValidDateOnly(value)) return 'Ngày sinh không hợp lệ.';
  if (value > today) return 'Ngày sinh không được ở tương lai.';
  const { min, max } = birthDateBounds(today);
  if (value > max) return `Bạn cần đủ ${BIRTH_DATE_MIN_AGE} tuổi trở lên.`;
  if (value < min) return `Tuổi không được vượt quá ${BIRTH_DATE_MAX_AGE}.`;
  return null;
}

export const profileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, { error: 'Vui lòng nhập tên hiển thị.' })
    .max(50, { error: 'Tên hiển thị không được vượt quá 50 ký tự.' }),
  timezone: z.string().refine((value) => isValidTimezone(value), {
    error: 'Múi giờ không hợp lệ.',
  }),
  // Optional: an empty field clears the birth date.
  birthDate: z
    .string()
    .trim()
    .superRefine((value, ctx) => {
      const issue = value ? birthDateIssue(value) : null;
      if (issue) ctx.addIssue({ code: 'custom', message: issue });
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
