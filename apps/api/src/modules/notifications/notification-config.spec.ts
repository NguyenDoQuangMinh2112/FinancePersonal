import { EXTERNAL_NOTIFICATION_TYPES } from '@finmate/contracts';
import { describe, expect, it } from 'vitest';
import {
  TEST_NOTIFICATION_COPY,
  externalCopyFor,
  externalTypeForNotification,
  notificationAvailability,
  renderNotificationEmail,
} from './notification-config';

function availability(values: Record<string, unknown>) {
  return notificationAvailability({ get: (key: string) => values[key] } as never);
}

const VAPID = {
  VAPID_PUBLIC_KEY: 'public',
  VAPID_PRIVATE_KEY: 'private',
  VAPID_SUBJECT: 'mailto:ops@finmate.test',
};
const ZALO = {
  NOTIFY_ZALO_ENABLED: true,
  ZALO_APP_ID: 'app',
  ZALO_APP_SECRET: 'secret',
  ZALO_OA_ID: 'oa',
  ZALO_ZNS_TEMPLATE_ID: 'template',
};

describe('notificationAvailability', () => {
  it('keeps every external channel off by default', () => {
    expect(availability({ EMAIL_PROVIDER: 'none' })).toEqual({
      webPush: false,
      email: false,
      zalo: false,
    });
  });

  it('needs the server flag and every credential before a channel is available', () => {
    expect(availability(VAPID).webPush).toBe(false);
    expect(availability({ ...VAPID, NOTIFY_WEB_PUSH_ENABLED: true }).webPush).toBe(true);
    expect(
      availability({ ...VAPID, NOTIFY_WEB_PUSH_ENABLED: true, VAPID_SUBJECT: undefined }).webPush,
    ).toBe(false);

    const email = { NOTIFY_EMAIL_ENABLED: true, EMAIL_FROM: 'FinMate <no-reply@finmate.test>' };
    expect(availability({ ...email, EMAIL_PROVIDER: 'resend' }).email).toBe(false);
    expect(availability({ ...email, EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 'key' }).email).toBe(
      true,
    );
    expect(
      availability({ ...email, EMAIL_PROVIDER: 'smtp', SMTP_URL: 'smtp://mail:25' }).email,
    ).toBe(true);

    expect(availability({ ...ZALO, ZALO_OA_LINK_URL: 'javascript:alert(1)' }).zalo).toBe(false);
    expect(
      availability({ ...ZALO, ZALO_OA_LINK_URL: 'https://oauth.zaloapp.com/v4/oa/permission' })
        .zalo,
    ).toBe(true);
  });
});

describe('external copy (BR-39)', () => {
  it.each(EXTERNAL_NOTIFICATION_TYPES)(
    '%s copy is generic: no amounts, digits or personal data',
    (type) => {
      const copy = externalCopyFor(type);
      expect(copy.title.startsWith('FinMate')).toBe(true);
      expect(`${copy.title} ${copy.body}`).not.toMatch(/\d|₫|VND/);
    },
  );

  it('keeps the test notification generic too', () => {
    expect(`${TEST_NOTIFICATION_COPY.title} ${TEST_NOTIFICATION_COPY.body}`).not.toMatch(
      /\d|₫|VND/,
    );
  });

  it.each([...EXTERNAL_NOTIFICATION_TYPES, 'TEST', null] as const)(
    '%s email stays generic and links back to FinMate',
    (kind) => {
      const copy =
        kind === 'TEST'
          ? TEST_NOTIFICATION_COPY
          : kind
            ? externalCopyFor(kind)
            : { title: 'FinMate', body: 'Bạn có thông báo mới trong FinMate.' };
      const email = renderNotificationEmail(
        copy,
        kind,
        'https://app.finmate.test/budgets?year=2026&month=12',
      );
      expect(email.subject).toBe(copy.title);
      expect(email.text).toContain(copy.body);
      expect(email.html).toContain(
        'href="https://app.finmate.test/budgets?year=2026&amp;month=12"',
      );
      expect(email.html).toContain('href="https://app.finmate.test/settings?tab=notifications"');
      expect(email.text.replace(/https?:\/\/\S+/g, '')).not.toMatch(/\d|₫|VND/);
    },
  );

  it('groups in-app types into external preference types; SYSTEM never goes out on its own', () => {
    expect(externalTypeForNotification('BUDGET_NEAR_LIMIT')).toBe('BUDGET_THRESHOLD');
    expect(externalTypeForNotification('BUDGET_EXCEEDED')).toBe('BUDGET_THRESHOLD');
    expect(externalTypeForNotification('EVENT_REMINDER')).toBe('EVENT_REMINDER');
    expect(externalTypeForNotification('SYSTEM')).toBeNull();
  });
});
