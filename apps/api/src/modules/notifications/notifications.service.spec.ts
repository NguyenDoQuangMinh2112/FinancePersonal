import type { Notification, NotificationDelivery } from '@prisma/client';
import type { NotificationChannel } from '@finmate/contracts';
import { describe, expect, it, vi } from 'vitest';
import type { NotificationAvailability } from './notification-config';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  type EffectiveNotificationPreferences,
} from './notification-engine.service';
import { NotificationsService } from './notifications.service';

const USER_ID = 'user-1';
const NOTIFICATION_ID = '11111111-1111-4111-8111-111111111111';
const DELIVERY_ID = '22222222-2222-4222-8222-222222222222';
const NOW = new Date('2026-12-23T03:00:00.000Z');

function makeService(
  options: {
    availability?: Partial<NotificationAvailability>;
    preferences?: Partial<EffectiveNotificationPreferences>;
    subscriptions?: number;
    delivery?: Partial<NotificationDelivery>;
  } = {},
) {
  const notification: Notification = {
    id: NOTIFICATION_ID,
    userId: USER_ID,
    type: 'BUDGET_NEAR_LIMIT',
    title: 'Ăn uống đã dùng 85% ngân sách',
    body: '850.000 ₫ / 1.000.000 ₫',
    miloMood: 'warning',
    linkPath: '/budgets?year=2026&month=12',
    dedupeKey: 'budget:b:i:2026-12:near',
    readAt: null,
    createdAt: NOW,
  };
  const delivery: NotificationDelivery = {
    id: DELIVERY_ID,
    notificationId: NOTIFICATION_ID,
    userId: USER_ID,
    channel: 'WEB_PUSH',
    status: 'FAILED',
    attemptCount: 3,
    maxAttempts: 3,
    lastErrorCode: 'PROVIDER_UNAVAILABLE',
    lastAttemptAt: NOW,
    sentAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...options.delivery,
  };
  const tx = { notificationPreference: { upsert: vi.fn(async () => ({})) } };
  const prisma = {
    notification: {
      // Mirrors the `{ id, userId }` ownership filter: another user's row is invisible.
      findFirst: vi.fn(async ({ where }: { where: { id: string; userId: string } }) =>
        where.id === notification.id && where.userId === notification.userId ? notification : null,
      ),
      update: vi.fn(async () => ({ ...notification, readAt: NOW })),
      updateMany: vi.fn(async () => ({ count: 2 })),
    },
    notificationDelivery: {
      findFirst: vi.fn(async ({ where }: { where: { id: string; userId: string } }) =>
        where.id === delivery.id && where.userId === delivery.userId ? { ...delivery } : null,
      ),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { status: string };
          data: Partial<NotificationDelivery>;
        }) => {
          if (delivery.status !== where.status) return { count: 0 };
          Object.assign(delivery, data);
          return { count: 1 };
        },
      ),
      create: vi.fn(async () => ({})),
    },
    webPushSubscription: { count: vi.fn(async () => options.subscriptions ?? 1) },
    user: { findFirst: vi.fn(async () => ({ timezone: 'Asia/Ho_Chi_Minh' })) },
    $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  const activity = { log: vi.fn(async () => undefined) };
  const engine = {
    getAvailability: vi.fn(() => ({
      webPush: false,
      email: false,
      zalo: false,
      ...options.availability,
    })),
    loadPreferences: vi.fn(async () => ({
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      ...options.preferences,
    })),
    createNotification: vi.fn(async () => ({
      notification: { id: NOTIFICATION_ID },
      created: true,
    })),
    dispatchDelivery: vi.fn(async (): Promise<{ status: string } | null> => ({ status: 'SENT' })),
  };
  const service = new NotificationsService(
    prisma as never,
    { get: vi.fn() } as never,
    activity as never,
    engine as never,
    {} as never,
  );
  return { service, prisma, tx, activity, engine, notification };
}

describe('NotificationsService', () => {
  describe('preferences', () => {
    it('rejects enabling a channel the server has not configured, saving nothing', async () => {
      const { service, prisma } = makeService({ availability: { email: true } });
      await expect(
        service.updatePreferences(USER_ID, { channels: { email: true, webPush: true } }),
      ).rejects.toMatchObject({ status: 422, code: 'NOTIFICATION_CHANNEL_UNAVAILABLE' });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects quiet hours whose start equals the (stored) end', async () => {
      const { service, prisma } = makeService();
      // The default end is 07:00, so moving only the start onto it empties the window.
      await expect(
        service.updatePreferences(USER_ID, { quietHours: { start: '07:00' } }),
      ).rejects.toMatchObject({
        status: 422,
        code: 'VALIDATION_ERROR',
        details: { issues: [expect.objectContaining({ path: 'quietHours.end' })] },
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('saves de-duplicated preferences and logs the activity in the same transaction', async () => {
      const { service, tx, activity } = makeService({ availability: { webPush: true } });
      const result = await service.updatePreferences(USER_ID, {
        channels: { webPush: true, zalo: false },
        types: { webPush: ['BUDGET_THRESHOLD', 'BUDGET_THRESHOLD'] },
        quietHours: { enabled: true, start: '23:00', end: '06:00' },
      });

      expect(tx.notificationPreference.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: USER_ID },
          update: expect.objectContaining({
            webPushEnabled: true,
            zaloEnabled: false,
            webPushTypes: ['BUDGET_THRESHOLD'],
            quietHoursEnabled: true,
            quietHoursStart: '23:00',
            quietHoursEnd: '06:00',
          }),
        }),
      );
      expect(activity.log).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({ userId: USER_ID, action: 'notification.preferences_updated' }),
      );
      expect(result.quietHours.timezone).toBe('Asia/Ho_Chi_Minh');
    });
  });

  describe('notification center', () => {
    it("marks only the caller's notification as read, once", async () => {
      const { service, prisma, notification } = makeService();
      await expect(
        service.markNotificationRead('someone-else', NOTIFICATION_ID),
      ).rejects.toMatchObject({
        status: 404,
        code: 'NOT_FOUND',
      });

      const dto = await service.markNotificationRead(USER_ID, NOTIFICATION_ID);
      expect(dto.readAt).toBe(NOW.toISOString());
      expect(prisma.notification.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: NOTIFICATION_ID, userId: USER_ID } }),
      );

      // Reading an already-read notification is a no-op that keeps the first readAt.
      prisma.notification.findFirst.mockResolvedValueOnce({ ...notification, readAt: NOW });
      await expect(service.markNotificationRead(USER_ID, NOTIFICATION_ID)).resolves.toMatchObject({
        readAt: NOW.toISOString(),
      });
      expect(prisma.notification.update).toHaveBeenCalledTimes(1);
    });

    it('marks every unread notification of the caller as read', async () => {
      const { service, prisma } = makeService();
      await expect(service.markAllNotificationsRead(USER_ID)).resolves.toEqual({ updated: 2 });
      expect(prisma.notification.updateMany).toHaveBeenCalledWith({
        where: { userId: USER_ID, readAt: null },
        data: { readAt: expect.any(Date) },
      });
    });
  });

  describe('retryDelivery', () => {
    it("404s another user's delivery", async () => {
      const { service } = makeService({ availability: { webPush: true } });
      await expect(service.retryDelivery('someone-else', DELIVERY_ID)).rejects.toMatchObject({
        status: 404,
      });
    });

    it('retries only FAILED deliveries on a channel that is still available', async () => {
      const pending = makeService({
        availability: { webPush: true },
        delivery: { status: 'PENDING' },
      });
      await expect(pending.service.retryDelivery(USER_ID, DELIVERY_ID)).rejects.toMatchObject({
        status: 422,
        code: 'VALIDATION_ERROR',
      });

      const unavailable = makeService();
      await expect(unavailable.service.retryDelivery(USER_ID, DELIVERY_ID)).rejects.toMatchObject({
        status: 422,
        code: 'NOTIFICATION_CHANNEL_UNAVAILABLE',
      });
      expect(unavailable.engine.dispatchDelivery).not.toHaveBeenCalled();
    });

    it('resets the same row to PENDING and dispatches it', async () => {
      const { service, prisma, engine } = makeService({ availability: { webPush: true } });
      const dto = await service.retryDelivery(USER_ID, DELIVERY_ID);

      expect(prisma.notificationDelivery.updateMany).toHaveBeenCalledWith({
        where: { id: DELIVERY_ID, userId: USER_ID, status: 'FAILED' },
        data: {
          status: 'PENDING',
          attemptCount: 0,
          lastErrorCode: null,
          lastAttemptAt: null,
          sentAt: null,
        },
      });
      expect(dto).toMatchObject({ id: DELIVERY_ID, status: 'PENDING', attemptCount: 0 });
      expect(engine.dispatchDelivery).toHaveBeenCalledWith(DELIVERY_ID);
    });
  });

  describe('sendTestNotification', () => {
    const unavailable: Array<{
      reason: string;
      channel: NotificationChannel;
      availability: Partial<NotificationAvailability>;
      preferences: Partial<EffectiveNotificationPreferences>;
      subscriptions?: number;
    }> = [
      {
        reason: 'the server has not configured it',
        channel: 'EMAIL',
        availability: {},
        preferences: { emailEnabled: true },
      },
      {
        reason: 'the user has not enabled it',
        channel: 'EMAIL',
        availability: { email: true },
        preferences: {},
      },
      {
        reason: 'there is no Web Push subscription',
        channel: 'WEB_PUSH',
        availability: { webPush: true },
        preferences: { webPushEnabled: true },
        subscriptions: 0,
      },
      {
        reason: 'Zalo is not linked',
        channel: 'ZALO_ZNS',
        availability: { zalo: true },
        preferences: { zaloEnabled: true },
      },
    ];

    it.each(unavailable)(
      'is 422 NOTIFICATION_CHANNEL_UNAVAILABLE when $reason',
      async (testCase) => {
        const { service, engine } = makeService(testCase);
        await expect(
          service.sendTestNotification(USER_ID, { channel: testCase.channel }),
        ).rejects.toMatchObject({ status: 422, code: 'NOTIFICATION_CHANNEL_UNAVAILABLE' });
        expect(engine.createNotification).not.toHaveBeenCalled();
      },
    );

    it('stores a SYSTEM notification without fan-out and reports a provider failure as 503 with ids', async () => {
      const { service, engine, prisma } = makeService({
        availability: { email: true },
        preferences: { emailEnabled: true },
      });
      engine.dispatchDelivery.mockResolvedValueOnce({ status: 'FAILED' });

      const error = await service
        .sendTestNotification(USER_ID, { channel: 'EMAIL' })
        .catch((e: unknown) => e);

      expect(error).toMatchObject({
        status: 503,
        code: 'NOTIFICATION_PROVIDER_UNAVAILABLE',
        details: { notificationId: NOTIFICATION_ID, deliveryId: expect.any(String) },
      });
      expect(engine.createNotification).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER_ID, type: 'SYSTEM', fanOut: false }),
      );
      expect(prisma.notificationDelivery.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          notificationId: NOTIFICATION_ID,
          channel: 'EMAIL',
          status: 'PENDING',
        }),
      });
      expect(engine.dispatchDelivery).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ testMode: true }),
      );
    });

    it('returns the SENT delivery when the provider accepts the test', async () => {
      const { service } = makeService({
        availability: { email: true },
        preferences: { emailEnabled: true },
      });
      await expect(
        service.sendTestNotification(USER_ID, { channel: 'EMAIL' }),
      ).resolves.toMatchObject({
        notificationId: NOTIFICATION_ID,
        status: 'SENT',
      });
    });
  });
});
