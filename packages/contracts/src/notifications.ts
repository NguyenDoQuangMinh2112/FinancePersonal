import { z } from 'zod';
import type { MiloMood } from './ai/milo';
import { paginationQueryShape, type PaginationMeta } from './common';

/** Notifications, preferences and D21 external delivery contracts (API §16). */

export const NOTIFICATION_TYPES = [
  'BUDGET_NEAR_LIMIT',
  'BUDGET_EXCEEDED',
  'EVENT_REMINDER',
  'SHOPPING_DUE',
  'GOAL_DEADLINE',
  'SYSTEM',
  /** Milo Email Digest: "your report is ready" (in-app first; email only when opted in). */
  'REPORT_DIGEST',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];
export const notificationTypeSchema = z.enum(NOTIFICATION_TYPES);

export const EXTERNAL_NOTIFICATION_TYPES = [
  'EVENT_REMINDER',
  'BUDGET_THRESHOLD',
  'SHOPPING_DUE',
  'GOAL_DEADLINE',
] as const;
export type ExternalNotificationType = (typeof EXTERNAL_NOTIFICATION_TYPES)[number];
export const externalNotificationTypeSchema = z.enum(EXTERNAL_NOTIFICATION_TYPES);

export const NOTIFICATION_CHANNELS = ['WEB_PUSH', 'EMAIL', 'ZALO_ZNS'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];
export const notificationChannelSchema = z.enum(NOTIFICATION_CHANNELS);

export const NOTIFICATION_DELIVERY_STATUSES = [
  'PENDING',
  'SENT',
  'FAILED',
  'SKIPPED',
  'SUPPRESSED_QUIET_HOURS',
  'SUPERSEDED',
] as const;
export type NotificationDeliveryStatus = (typeof NOTIFICATION_DELIVERY_STATUSES)[number];
export const notificationDeliveryStatusSchema = z.enum(NOTIFICATION_DELIVERY_STATUSES);

export const NOTIFICATION_PREFERENCE_CHANNELS = ['webPush', 'email', 'zalo'] as const;
export type NotificationPreferenceChannel = (typeof NOTIFICATION_PREFERENCE_CHANNELS)[number];

export const NOTIFICATION_DELIVERY_ERROR_CODES = [
  'PROVIDER_TIMEOUT',
  'PROVIDER_UNAVAILABLE',
  'PROVIDER_REJECTED',
  'SUBSCRIPTION_GONE',
  'NO_SUBSCRIPTION',
  'ZALO_NOT_LINKED',
  'NO_EMAIL_PROVIDER',
  'CHANNEL_DISABLED',
  'QUIET_HOURS',
] as const;
export type NotificationDeliveryErrorCode = (typeof NOTIFICATION_DELIVERY_ERROR_CODES)[number];

const booleanQuery = (defaultValue: boolean) =>
  z.preprocess((value) => {
    if (value === '' || value === undefined || value === null) return undefined;
    if (value === true || value === 'true') return true;
    if (value === false || value === 'false') return false;
    return value;
  }, z.boolean().default(defaultValue));

export const notificationListQuerySchema = z.object({
  unreadOnly: booleanQuery(false),
  ...paginationQueryShape,
});
export type NotificationListQuery = z.infer<typeof notificationListQuerySchema>;

export interface NotificationDto {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  /** Milo mascot mood that fits this notification (defaults to `happy`). */
  miloMood: MiloMood;
  linkPath: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationListResponse {
  data: NotificationDto[];
  meta: PaginationMeta;
  unreadCount: number;
}

export interface NotificationReadAllResponse {
  updated: number;
}

export interface NotificationChannelPreferenceDto {
  enabled: boolean;
  available: boolean;
}

export interface NotificationPreferencesDto {
  channels: Record<NotificationPreferenceChannel, NotificationChannelPreferenceDto>;
  types: Record<NotificationPreferenceChannel, ExternalNotificationType[]>;
  quietHours: {
    enabled: boolean;
    start: string;
    end: string;
    timezone: string;
  };
}

export const quietHourTimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected 24-hour HH:mm');

export const updateNotificationPreferencesSchema = z
  .object({
    channels: z
      .object({
        webPush: z.boolean().optional(),
        email: z.boolean().optional(),
        zalo: z.boolean().optional(),
      })
      .strict()
      .optional(),
    types: z
      .object({
        webPush: z.array(externalNotificationTypeSchema).max(4).optional(),
        email: z.array(externalNotificationTypeSchema).max(4).optional(),
        zalo: z.array(externalNotificationTypeSchema).max(4).optional(),
      })
      .strict()
      .optional(),
    quietHours: z
      .object({
        enabled: z.boolean().optional(),
        start: quietHourTimeSchema.optional(),
        end: quietHourTimeSchema.optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type UpdateNotificationPreferencesInput = z.infer<
  typeof updateNotificationPreferencesSchema
>;

export interface WebPushConfigDto {
  enabled: boolean;
  publicKey: string | null;
}

export const createWebPushSubscriptionSchema = z
  .object({
    endpoint: z
      .url()
      .max(2048)
      .refine((value) => {
        try {
          return new URL(value).protocol === 'https:';
        } catch {
          return false;
        }
      }, 'Endpoint must be an https URL'),
    keys: z
      .object({
        p256dh: z.string().trim().min(1).max(512),
        auth: z.string().trim().min(1).max(512),
      })
      .strict(),
    userAgent: z.string().trim().max(300).optional(),
  })
  .strict();
export type CreateWebPushSubscriptionInput = z.infer<typeof createWebPushSubscriptionSchema>;

export interface WebPushSubscriptionDto {
  id: string;
  endpoint: string;
  userAgent: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  lastFailureAt: string | null;
}

export interface ZaloStatusDto {
  enabled: boolean;
  linked: boolean;
  linkedAt: string | null;
  zaloDisplayName: string | null;
}

export interface ZaloLinkStartResponse {
  authorizeUrl: string;
  state: string;
  expiresAt: string;
}

export const completeZaloLinkSchema = z
  .object({
    state: z.string().trim().min(1).max(256),
    code: z.string().trim().min(1).max(2048),
  })
  .strict();
export type CompleteZaloLinkInput = z.infer<typeof completeZaloLinkSchema>;

export interface ZaloLinkCompleteResponse {
  linked: true;
  linkedAt: string;
  zaloDisplayName: string | null;
}

export interface NotificationDeliveryDto {
  id: string;
  notificationId: string;
  channel: NotificationChannel;
  status: NotificationDeliveryStatus;
  attemptCount: number;
  maxAttempts: number;
  lastErrorCode: string | null;
  lastAttemptAt: string | null;
  sentAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export const notificationDeliveryListQuerySchema = z.object({
  channel: z.preprocess(
    (value) => (value === '' ? undefined : value),
    notificationChannelSchema.optional(),
  ),
  status: z.preprocess(
    (value) => (value === '' ? undefined : value),
    notificationDeliveryStatusSchema.optional(),
  ),
  ...paginationQueryShape,
});
export type NotificationDeliveryListQuery = z.infer<typeof notificationDeliveryListQuerySchema>;

export interface NotificationDeliveryListResponse {
  data: NotificationDeliveryDto[];
  meta: PaginationMeta;
}

export const notificationTestSchema = z
  .object({
    channel: notificationChannelSchema,
  })
  .strict();
export type NotificationTestInput = z.infer<typeof notificationTestSchema>;

export interface NotificationTestResponse {
  notificationId: string;
  deliveryId: string;
  status: NotificationDeliveryStatus;
}
