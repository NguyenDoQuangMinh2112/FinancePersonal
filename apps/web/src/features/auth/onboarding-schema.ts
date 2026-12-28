import { tr } from '@/lib/i18n';
import { z } from 'zod';
import { isValidTimezone } from './timezones';
import type { AccountType } from './types';

export const ACCOUNT_TYPE_OPTIONS: ReadonlyArray<{ value: AccountType; label: string }> = [
  { value: 'CASH', label: tr('Tiền mặt') },
  { value: 'BANK', label: tr('Ngân hàng') },
  { value: 'EWALLET', label: tr('Ví điện tử') },
  { value: 'SAVINGS', label: tr('Tiết kiệm') },
];

export const onboardingSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(1, { error: tr('Vui lòng nhập tên hiển thị.') })
      .max(50, { error: tr('Tên hiển thị không được vượt quá 50 ký tự.') }),
    timezone: z.string().refine((value) => isValidTimezone(value), {
      error: tr('Múi giờ không hợp lệ.'),
    }),
    accountName: z
      .string()
      .trim()
      .max(80, { error: tr('Tên tài khoản không được vượt quá 80 ký tự.') }),
    accountType: z.enum(['CASH', 'BANK', 'EWALLET', 'SAVINGS']),
    openingBalance: z
      .string()
      .regex(/^\d*$/, { error: tr('Số dư ban đầu chỉ gồm chữ số.') })
      .refine((value) => value === '' || Number(value) <= 999_999_999_999, {
        error: tr('Số dư ban đầu quá lớn, tối đa 999.999.999.999đ.'),
      }),
  })
  .superRefine((data, ctx) => {
    if (!data.accountName && data.openingBalance !== '') {
      ctx.addIssue({
        code: 'custom',
        path: ['accountName'],
        message: tr('Vui lòng nhập tên tài khoản trước khi nhập số dư ban đầu.'),
      });
    }
  });

export type OnboardingFormValues = z.infer<typeof onboardingSchema>;
