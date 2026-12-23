import type { ConfigService } from '@nestjs/config';
import type {
  ExternalNotificationType,
  NotificationChannel,
  NotificationType,
} from '@finmate/contracts';
import { renderEmail, type EmailTone, type RenderedEmail } from '../../common/email-layout';
import type { AppEnv } from '../../config/env';

/** Server-side availability for the D21 external channels (API §16.1). */
export interface NotificationAvailability {
  webPush: boolean;
  email: boolean;
  zalo: boolean;
}

export function notificationAvailability(
  config: ConfigService<AppEnv, true>,
): NotificationAvailability {
  const webPushEnabled = config.get('NOTIFY_WEB_PUSH_ENABLED', { infer: true });
  const vapidPublic = config.get('VAPID_PUBLIC_KEY', { infer: true });
  const vapidPrivate = config.get('VAPID_PRIVATE_KEY', { infer: true });
  const vapidSubject = config.get('VAPID_SUBJECT', { infer: true });

  const emailEnabled = config.get('NOTIFY_EMAIL_ENABLED', { infer: true });
  const emailProvider = config.get('EMAIL_PROVIDER', { infer: true });
  const emailFrom = config.get('EMAIL_FROM', { infer: true });
  const resendKey = config.get('RESEND_API_KEY', { infer: true });
  const smtpUrl = config.get('SMTP_URL', { infer: true });
  const providerConfigured =
    (emailProvider === 'resend' && Boolean(resendKey)) ||
    (emailProvider === 'smtp' && Boolean(smtpUrl));

  const zaloEnabled = config.get('NOTIFY_ZALO_ENABLED', { infer: true });
  const zaloConfig = [
    config.get('ZALO_APP_ID', { infer: true }),
    config.get('ZALO_APP_SECRET', { infer: true }),
    config.get('ZALO_OA_ID', { infer: true }),
    config.get('ZALO_ZNS_TEMPLATE_ID', { infer: true }),
    config.get('ZALO_OA_LINK_URL', { infer: true }),
  ];
  const zaloLinkUrl = config.get('ZALO_OA_LINK_URL', { infer: true });
  let zaloLinkValid = false;
  if (zaloLinkUrl) {
    try {
      const url = new URL(zaloLinkUrl);
      zaloLinkValid = url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      zaloLinkValid = false;
    }
  }

  return {
    webPush: Boolean(webPushEnabled && vapidPublic && vapidPrivate && vapidSubject),
    email: Boolean(emailEnabled && emailFrom && providerConfigured),
    zalo: Boolean(zaloEnabled && zaloConfig.every(Boolean) && zaloLinkValid),
  };
}

export function channelAvailability(
  availability: NotificationAvailability,
  channel: NotificationChannel,
): boolean {
  if (channel === 'WEB_PUSH') return availability.webPush;
  if (channel === 'EMAIL') return availability.email;
  return availability.zalo;
}

/** Maps an in-app notification type to its external preference group. */
export function externalTypeForNotification(
  type: NotificationType,
): ExternalNotificationType | null {
  switch (type) {
    case 'BUDGET_NEAR_LIMIT':
    case 'BUDGET_EXCEEDED':
      return 'BUDGET_THRESHOLD';
    case 'EVENT_REMINDER':
      return 'EVENT_REMINDER';
    case 'SHOPPING_DUE':
      return 'SHOPPING_DUE';
    case 'GOAL_DEADLINE':
      return 'GOAL_DEADLINE';
    default:
      return null;
  }
}

export interface ExternalCopy {
  title: string;
  body: string;
}

export const TEST_NOTIFICATION_COPY = {
  title: 'Thông báo thử FinMate',
  body: 'Đây là thông báo thử từ FinMate.',
} as const;

/**
 * Generic Vietnamese external copy (API §16.4 payload privacy). Never includes
 * amounts, names, event titles, transaction descriptions or user identity.
 */
export function externalCopyFor(externalType: ExternalNotificationType): ExternalCopy {
  switch (externalType) {
    case 'EVENT_REMINDER':
      return {
        title: 'FinMate — Sự kiện sắp tới',
        body: 'Bạn có một sự kiện sắp diễn ra trong FinMate. Mở ứng dụng để xem chi tiết.',
      };
    case 'BUDGET_THRESHOLD':
      return {
        title: 'FinMate — Ngân sách',
        body: 'Bạn có cập nhật mới về ngân sách trong FinMate. Mở ứng dụng để xem chi tiết.',
      };
    case 'SHOPPING_DUE':
      return {
        title: 'FinMate — Mua sắm đến hạn',
        body: 'Bạn có mục mua sắm đến hạn trong FinMate. Mở ứng dụng để xem chi tiết.',
      };
    case 'GOAL_DEADLINE':
      return {
        title: 'FinMate — Mục tiêu đến hạn',
        body: 'Bạn có mục tiêu sắp đến hạn trong FinMate. Mở ứng dụng để xem chi tiết.',
      };
  }
}

export const NOTIFICATION_SETTINGS_PATH = '/settings?tab=notifications';

interface EmailPresentation {
  eyebrow: string;
  tone: EmailTone;
  heading: string;
  cta: string;
  reason?: string;
}

/** Email-only framing per kind; as generic as the copy itself (no amounts, names or titles). */
const EMAIL_PRESENTATION: Record<ExternalNotificationType | 'TEST' | 'GENERIC', EmailPresentation> =
  {
    EVENT_REMINDER: {
      eyebrow: 'Sự kiện',
      tone: 'info',
      heading: 'Bạn có sự kiện sắp diễn ra',
      cta: 'Xem sự kiện',
    },
    BUDGET_THRESHOLD: {
      eyebrow: 'Ngân sách',
      tone: 'warning',
      heading: 'Ngân sách của bạn có cập nhật mới',
      cta: 'Xem ngân sách',
    },
    SHOPPING_DUE: {
      eyebrow: 'Mua sắm',
      tone: 'success',
      heading: 'Có mục mua sắm đến hạn',
      cta: 'Xem danh sách mua sắm',
    },
    GOAL_DEADLINE: {
      eyebrow: 'Mục tiêu',
      tone: 'purple',
      heading: 'Mục tiêu của bạn sắp đến hạn',
      cta: 'Xem mục tiêu',
    },
    TEST: {
      eyebrow: 'Email thử',
      tone: 'warning',
      heading: 'Thông báo qua Email đã hoạt động',
      cta: 'Mở cài đặt thông báo',
      reason: 'Bạn nhận email này vì đã bấm “Gửi thử” trong Cài đặt FinMate.',
    },
    GENERIC: {
      eyebrow: 'Thông báo',
      tone: 'info',
      heading: 'Bạn có thông báo mới',
      cta: 'Mở FinMate',
    },
  };

/** Branded notification email: the generic copy plus a deep link, never content (BR-39). */
export function renderNotificationEmail(
  copy: ExternalCopy,
  kind: ExternalNotificationType | 'TEST' | null,
  linkUrl: string,
): RenderedEmail {
  const presentation = EMAIL_PRESENTATION[kind ?? 'GENERIC'];
  return renderEmail({
    subject: copy.title,
    preheader: copy.body,
    eyebrow: { label: presentation.eyebrow, tone: presentation.tone },
    heading: presentation.heading,
    paragraphs: ['Xin chào,', copy.body],
    cta: { label: presentation.cta, url: linkUrl },
    reason:
      presentation.reason ??
      'Bạn nhận email này vì đã bật thông báo qua Email trong Cài đặt FinMate.',
    footerLinks: [
      {
        label: 'Quản lý thông báo',
        url: new URL(NOTIFICATION_SETTINGS_PATH, linkUrl).toString(),
      },
    ],
  });
}
