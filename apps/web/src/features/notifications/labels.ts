import type {
  ExternalNotificationType,
  NotificationChannel,
  NotificationDeliveryStatus,
  NotificationPreferenceChannel,
} from '@finmate/contracts';

/** Settings anchor of the “Báo cáo qua email” card (linked from /reports and the unsubscribe page). */
export const EMAIL_DIGEST_ANCHOR = 'email-digest';
export const EMAIL_DIGEST_SETTINGS_PATH = `/settings?tab=notifications#${EMAIL_DIGEST_ANCHOR}`;

/** Vietnamese copy for D21 notification settings (docs/DESIGN_SYSTEM.md §9.15). */
export const CHANNEL_LABELS: Record<NotificationChannel, string> = {
  WEB_PUSH: 'Web Push',
  EMAIL: 'Email',
  ZALO_ZNS: 'Zalo ZNS',
};

export const PREFERENCE_CHANNEL: Record<NotificationPreferenceChannel, NotificationChannel> = {
  webPush: 'WEB_PUSH',
  email: 'EMAIL',
  zalo: 'ZALO_ZNS',
};

export const EXTERNAL_TYPE_LABELS: Record<ExternalNotificationType, string> = {
  EVENT_REMINDER: 'Sự kiện sắp tới',
  BUDGET_THRESHOLD: 'Ngân sách',
  SHOPPING_DUE: 'Mua sắm đến hạn',
  GOAL_DEADLINE: 'Mục tiêu đến hạn',
};

export const DELIVERY_STATUS_LABELS: Record<NotificationDeliveryStatus, string> = {
  SENT: 'Đã gửi',
  PENDING: 'Đang chờ',
  FAILED: 'Thất bại',
  SKIPPED: 'Đã bỏ qua',
  SUPPRESSED_QUIET_HOURS: 'Tạm ẩn theo giờ yên tĩnh',
  SUPERSEDED: 'Đã thay thế',
};

export const DELIVERY_STATUS_TONES: Record<NotificationDeliveryStatus, string> = {
  SENT: 'bg-success-bg text-success-text',
  PENDING: 'bg-info-bg text-info-text',
  FAILED: 'bg-danger-bg text-danger-text',
  SKIPPED: 'bg-surface-subtle text-text-secondary',
  SUPPRESSED_QUIET_HOURS: 'bg-warning-bg text-warning-text',
  SUPERSEDED: 'bg-surface-subtle text-text-secondary',
};

const DELIVERY_ERROR_LABELS: Record<string, string> = {
  PROVIDER_TIMEOUT: 'Nhà cung cấp phản hồi quá chậm.',
  PROVIDER_UNAVAILABLE: 'Nhà cung cấp tạm thời không khả dụng.',
  PROVIDER_REJECTED: 'Nhà cung cấp từ chối yêu cầu.',
  SUBSCRIPTION_GONE: 'Trình duyệt này không còn nhận thông báo đẩy.',
  NO_SUBSCRIPTION: 'Chưa có trình duyệt nào được bật thông báo đẩy.',
  ZALO_NOT_LINKED: 'Chưa liên kết Zalo.',
  NO_EMAIL_PROVIDER: 'Máy chủ chưa cấu hình email.',
  CHANNEL_DISABLED: 'Kênh đã bị tắt.',
  QUIET_HOURS: 'Đang trong giờ yên tĩnh.',
};

/** Generic, provider-agnostic reason for a failed/skipped delivery; unknown codes get a fallback. */
export function deliveryErrorLabel(code: string | null): string | null {
  if (!code) return null;
  return DELIVERY_ERROR_LABELS[code] ?? 'Không gửi được thông báo.';
}
