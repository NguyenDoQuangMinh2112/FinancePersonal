import { z } from 'zod';
import { birthDateSchema } from './dates';

/** Authentication and profile contracts (docs/API_SPECIFICATION.md §2). */

export const AUTH_LOCALES = ['vi', 'en'] as const;
export type AuthLocale = (typeof AUTH_LOCALES)[number];
export const authLocaleSchema = z.enum(AUTH_LOCALES);

const emailSchema = z
  .string()
  .trim()
  .max(320)
  .pipe(z.email())
  .transform((value) => value.toLowerCase());

const passwordSchema = z.string().min(8).max(72);

const timezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, 'Expected a valid IANA timezone name');

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: z.string().trim().min(1).max(50),
  timezone: timezoneSchema.optional(),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(72),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const APPEARANCE_MODES = ['light', 'dark', 'system'] as const;
export type AppearanceMode = (typeof APPEARANCE_MODES)[number];

/** Each id has a `[data-accent='…']` block in `apps/web/src/styles/index.css`. */
export const ACCENT_COLORS = ['blue', 'indigo', 'teal', 'plum', 'pink', 'graphite'] as const;
export type AccentColor = (typeof ACCENT_COLORS)[number];

export const appearanceSchema = z.object({
  mode: z.enum(APPEARANCE_MODES),
  accent: z.enum(ACCENT_COLORS),
});
export type Appearance = z.infer<typeof appearanceSchema>;

/** Same values as the column defaults of `users.theme_mode` and `users.accent_color`. */
export const DEFAULT_APPEARANCE: Appearance = { mode: 'system', accent: 'blue' };

export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(50).optional(),
  timezone: timezoneSchema.optional(),
  locale: authLocaleSchema.optional(),
  /** `null` clears it; Milo then removes the upcoming "Sinh nhật của bạn" events. */
  birthDate: birthDateSchema.nullable().optional(),
  appearance: appearanceSchema.optional(),
});
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(72),
    newPassword: passwordSchema,
  })
  .superRefine((value, ctx) => {
    if (value.currentPassword === value.newPassword) {
      ctx.addIssue({
        code: 'custom',
        path: ['newPassword'],
        message: 'New password must be different from the current password',
      });
    }
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export interface UserDto {
  id: string;
  email: string;
  displayName: string;
  timezone: string;
  locale: string;
  /** `YYYY-MM-DD`, or `null` when the user has not entered one. */
  birthDate: string | null;
  appearance: Appearance;
  createdAt: string;
  updatedAt: string;
}

export interface AuthSessionResponse {
  user: UserDto;
  accessToken: string;
  expiresIn: number;
}

export interface RefreshResponse {
  accessToken: string;
  expiresIn: number;
}

export interface MeResponse {
  user: UserDto;
}

/** Default categories seeded for each newly registered user. */
export const DEFAULT_CATEGORY_SEEDS = [
  { kind: 'INCOME', name: 'Salary', icon: 'briefcase', color: '#22C55E' },
  { kind: 'INCOME', name: 'Bonus', icon: 'gift', color: '#34D399' },
  { kind: 'INCOME', name: 'Freelance', icon: 'laptop', color: '#10B981' },
  { kind: 'INCOME', name: 'Other Income', icon: 'plus-circle', color: '#6EE7B7' },
  { kind: 'EXPENSE', name: 'Food', icon: 'utensils', color: '#F59E0B' },
  { kind: 'EXPENSE', name: 'Transportation', icon: 'bus', color: '#4F7DF3' },
  { kind: 'EXPENSE', name: 'Shopping', icon: 'shopping-bag', color: '#EC4899' },
  { kind: 'EXPENSE', name: 'Entertainment', icon: 'clapperboard', color: '#8B5CF6' },
  { kind: 'EXPENSE', name: 'Travel', icon: 'plane', color: '#A78BFA' },
  { kind: 'EXPENSE', name: 'Gifts', icon: 'gift', color: '#F472B6' },
  { kind: 'EXPENSE', name: 'Family', icon: 'users', color: '#FB7185' },
  { kind: 'EXPENSE', name: 'Personal', icon: 'user', color: '#F97316' },
  { kind: 'EXPENSE', name: 'Utilities', icon: 'plug', color: '#38BDF8' },
  { kind: 'EXPENSE', name: 'Healthcare', icon: 'heart-pulse', color: '#EF4444' },
  { kind: 'EXPENSE', name: 'Other', icon: 'more-horizontal', color: '#94A3B8' },
] as const;
