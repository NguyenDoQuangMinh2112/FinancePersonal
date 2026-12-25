import { Logger } from '@nestjs/common';
import {
  Prisma,
  type Notification,
  type NotificationDelivery,
  type NotificationPreference,
} from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { externalCopyFor, renderNotificationEmail } from './notification-config';
import { NotificationEngineService } from './notification-engine.service';
import type {
  ProviderResult,
  WebPushPayload,
  WebPushTarget,
} from './notification-providers.service';
import { NotificationSchedulerService } from './notification-scheduler.service';

const USER_ID = 'user-1';
const NOW = new Date('2026-12-23T03:00:00.000Z'); // 10:00 in Asia/Ho_Chi_Minh
const DAY_MS = 24 * 60 * 60 * 1000;

/** Web Push + email configured, Zalo not: availability is decided by server config. */
const SERVER_CONFIG: Record<string, unknown> = {
  WEB_ORIGIN: 'https://app.finmate.test',
  NOTIFY_WEB_PUSH_ENABLED: true,
  VAPID_PUBLIC_KEY: 'vapid-public',
  VAPID_PRIVATE_KEY: 'vapid-private',
  VAPID_SUBJECT: 'mailto:ops@finmate.test',
  NOTIFY_EMAIL_ENABLED: true,
  EMAIL_PROVIDER: 'resend',
  EMAIL_FROM: 'FinMate <no-reply@finmate.test>',
  RESEND_API_KEY: 'resend-key',
};

/** Every channel switched on by the user; only BUDGET_THRESHOLD goes to Web Push and Zalo. */
const FAN_OUT_PREFERENCE: Partial<NotificationPreference> = {
  webPushEnabled: true,
  webPushTypes: ['BUDGET_THRESHOLD'],
  emailEnabled: true,
  emailTypes: ['EVENT_REMINDER'],
  zaloEnabled: true,
  zaloTypes: ['BUDGET_THRESHOLD'],
};

const SUB_A: WebPushTarget = {
  id: 'sub-a',
  endpoint: 'https://push.example.net/a',
  p256dh: 'p-a',
  auth: 'a-a',
};
const SUB_B: WebPushTarget = {
  id: 'sub-b',
  endpoint: 'https://push.example.net/b',
  p256dh: 'p-b',
  auth: 'a-b',
};
const SUB_C: WebPushTarget = {
  id: 'sub-c',
  endpoint: 'https://push.example.net/c',
  p256dh: 'p-c',
  auth: 'a-c',
};

function uniqueViolation(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
  });
}

function preferenceRow(overrides: Partial<NotificationPreference>): NotificationPreference {
  return {
    userId: USER_ID,
    webPushEnabled: false,
    emailEnabled: false,
    zaloEnabled: false,
    webPushTypes: [],
    emailTypes: [],
    zaloTypes: [],
    quietHoursEnabled: false,
    quietHoursStart: '22:00',
    quietHoursEnd: '07:00',
    zaloUserId: null,
    zaloDisplayName: null,
    zaloLinkedAt: null,
    emailDigestEnabled: false,
    emailDigestFrequency: 'MONTHLY',
    emailDigestSendTime: '08:00',
    emailDigestSince: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeEngine(
  options: {
    preference?: Partial<NotificationPreference>;
    subscriptions?: WebPushTarget[];
    config?: Record<string, unknown>;
  } = {},
) {
  const notifications: Notification[] = [];
  const deliveries: NotificationDelivery[] = [];
  const prisma = {
    notificationPreference: {
      findUnique: vi.fn(async () =>
        options.preference ? preferenceRow(options.preference) : null,
      ),
    },
    user: {
      findUnique: vi.fn(async () => ({
        timezone: 'Asia/Ho_Chi_Minh',
        email: 'owner@finmate.test',
      })),
    },
    notification: {
      // Mirrors the unique (userId, dedupeKey) constraint.
      create: vi.fn(async ({ data }: { data: Omit<Notification, 'readAt'> }) => {
        if (
          data.dedupeKey &&
          notifications.some(
            (row) => row.userId === data.userId && row.dedupeKey === data.dedupeKey,
          )
        ) {
          throw uniqueViolation();
        }
        const row: Notification = { ...data, readAt: null };
        notifications.push(row);
        return row;
      }),
      findFirst: vi.fn(
        async ({ where }: { where: { userId: string; dedupeKey: string } }) =>
          notifications.find(
            (row) => row.userId === where.userId && row.dedupeKey === where.dedupeKey,
          ) ?? null,
      ),
      deleteMany: vi.fn(async () => ({ count: 2 })),
    },
    notificationDelivery: {
      // Mirrors the unique (notificationId, channel) ledger constraint.
      create: vi.fn(
        async ({
          data,
        }: {
          data: Omit<
            NotificationDelivery,
            'attemptCount' | 'maxAttempts' | 'lastAttemptAt' | 'sentAt' | 'updatedAt'
          >;
        }) => {
          if (
            deliveries.some(
              (row) => row.notificationId === data.notificationId && row.channel === data.channel,
            )
          ) {
            throw uniqueViolation();
          }
          const row: NotificationDelivery = {
            ...data,
            attemptCount: 0,
            maxAttempts: 3,
            lastAttemptAt: null,
            sentAt: null,
            updatedAt: data.createdAt,
          };
          deliveries.push(row);
          return row;
        },
      ),
      findFirst: vi.fn(async ({ where }: { where: { id: string } }) => {
        const row = deliveries.find((delivery) => delivery.id === where.id);
        if (!row) return null;
        return { ...row, notification: notifications.find((n) => n.id === row.notificationId)! };
      }),
      findMany: vi.fn(async () =>
        deliveries.filter((row) => row.status === 'PENDING').map((row) => ({ ...row })),
      ),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: Partial<NotificationDelivery>;
          data: Partial<NotificationDelivery>;
        }) => {
          const matches = deliveries.filter(
            (row) =>
              row.id === where.id &&
              (where.status === undefined || row.status === where.status) &&
              (where.attemptCount === undefined || row.attemptCount === where.attemptCount),
          );
          for (const row of matches) Object.assign(row, data);
          return { count: matches.length };
        },
      ),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: Partial<NotificationDelivery> }) => {
          const row = deliveries.find((delivery) => delivery.id === where.id)!;
          Object.assign(row, data);
          return { ...row };
        },
      ),
    },
    webPushSubscription: {
      findMany: vi.fn(async () => options.subscriptions ?? []),
      updateMany: vi.fn(async () => ({ count: 1 })),
      deleteMany: vi.fn(async () => ({ count: 1 })),
    },
    budget: { findFirst: vi.fn(async (): Promise<unknown> => null) },
    transaction: { groupBy: vi.fn(async (): Promise<unknown[]> => []) },
    event: { findMany: vi.fn(async (): Promise<unknown[]> => []) },
    shoppingItem: { findMany: vi.fn(async (): Promise<unknown[]> => []) },
    annualGoal: { findMany: vi.fn(async (): Promise<unknown[]> => []) },
    savingsGoal: { findMany: vi.fn(async (): Promise<unknown[]> => []) },
    zaloLinkState: { deleteMany: vi.fn(async () => ({ count: 1 })) },
    agentEventDraft: {
      updateMany: vi.fn(async () => ({ count: 3 })),
      deleteMany: vi.fn(async () => ({ count: 4 })),
    },
    aiMemory: { deleteMany: vi.fn(async () => ({ count: 5 })) },
  };
  const providers = {
    sendWebPush: vi.fn(
      async (_target: WebPushTarget, _payload: WebPushPayload): Promise<ProviderResult> => ({
        ok: true,
      }),
    ),
    sendEmail: vi.fn(
      async (
        _to: string,
        _payload: { subject: string; text: string },
      ): Promise<ProviderResult> => ({
        ok: true,
      }),
    ),
    sendZaloZns: vi.fn(async (): Promise<ProviderResult> => ({ ok: true })),
  };
  const serverConfig = { ...SERVER_CONFIG, ...options.config };
  const config = { get: (key: string) => serverConfig[key] };
  const engine = new NotificationEngineService(
    prisma as never,
    config as never,
    providers as never,
  );
  return { engine, prisma, providers, notifications, deliveries };
}

type Fake = ReturnType<typeof makeEngine>;

/** In-app budget copy carries amounts and the category name; external copy must not. */
const BUDGET_IN_APP = {
  title: 'Ăn uống đã vượt ngân sách',
  body: '1.200.000 ₫ / 1.000.000 ₫ đã sử dụng trong tháng 12/2026.',
  linkPath: '/budgets?year=2026&month=12',
};

/** A budget notification with one delivery row. */
function seedDelivery(
  fake: Fake,
  overrides: Partial<NotificationDelivery> = {},
): NotificationDelivery {
  const notification: Notification = {
    id: `notification-${fake.notifications.length + 1}`,
    userId: USER_ID,
    type: 'BUDGET_EXCEEDED',
    ...BUDGET_IN_APP,
    miloMood: 'sad',
    dedupeKey: null,
    readAt: null,
    createdAt: NOW,
  };
  fake.notifications.push(notification);
  const delivery: NotificationDelivery = {
    id: `delivery-${fake.deliveries.length + 1}`,
    notificationId: notification.id,
    userId: USER_ID,
    channel: 'WEB_PUSH',
    status: 'PENDING',
    attemptCount: 0,
    maxAttempts: 3,
    lastErrorCode: null,
    lastAttemptAt: null,
    sentAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
  fake.deliveries.push(delivery);
  return delivery;
}

/** Fan-out dispatch is fire-and-forget; every mock resolves in microtasks, so one macrotask drains it. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

function budgetWithItems() {
  return {
    id: 'budget-1',
    items: [
      {
        id: 'item-food',
        categoryId: 'cat-food',
        plannedAmount: new Prisma.Decimal('1000000'),
        category: { name: 'Ăn uống' },
      },
      {
        id: 'item-fun',
        categoryId: 'cat-fun',
        plannedAmount: new Prisma.Decimal('500000'),
        category: { name: 'Giải trí' },
      },
    ],
  };
}

function spend(categoryId: string, type: 'EXPENSE' | 'REFUND', amount: string) {
  return { categoryId, type, _sum: { amount: new Prisma.Decimal(amount) } };
}

describe('NotificationEngineService', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('budget thresholds', () => {
    it('notifies at 80% and strictly above 100%, once per item, threshold and month', async () => {
      const fake = makeEngine();
      fake.prisma.budget.findFirst.mockResolvedValue(budgetWithItems());
      fake.prisma.transaction.groupBy.mockResolvedValue([
        spend('cat-food', 'EXPENSE', '850000'), // 85% → near
        spend('cat-fun', 'EXPENSE', '600000'),
        spend('cat-fun', 'REFUND', '50000'), // net 110% → near + exceeded
      ]);

      await expect(fake.engine.evaluateBudgetsForUserMonth(USER_ID, 2026, 12, NOW)).resolves.toBe(
        3,
      );
      expect(fake.notifications.map((row) => [row.type, row.dedupeKey])).toEqual([
        ['BUDGET_NEAR_LIMIT', 'budget:budget-1:item-food:2026-12:near'],
        ['BUDGET_NEAR_LIMIT', 'budget:budget-1:item-fun:2026-12:near'],
        ['BUDGET_EXCEEDED', 'budget:budget-1:item-fun:2026-12:exceeded'],
      ]);
      expect(fake.notifications[0]!.linkPath).toBe('/budgets?year=2026&month=12');

      // Another expense or a budget edit re-evaluates the month without duplicating anything.
      await expect(fake.engine.evaluateBudgetsForUserMonth(USER_ID, 2026, 12, NOW)).resolves.toBe(
        0,
      );
      expect(fake.notifications).toHaveLength(3);
    });

    it.each<[string, string[]]>([
      ['799999.99', []],
      ['800000', ['near']],
      ['1000000', ['near']],
      ['1000000.01', ['near', 'exceeded']],
    ])('spending %s of a 1,000,000 plan crosses %j', async (amount, thresholds) => {
      const fake = makeEngine();
      fake.prisma.budget.findFirst.mockResolvedValue(budgetWithItems());
      fake.prisma.transaction.groupBy.mockResolvedValue([spend('cat-food', 'EXPENSE', amount)]);

      await fake.engine.evaluateBudgetsForUserMonth(USER_ID, 2026, 12, NOW);

      expect(fake.notifications.map((row) => row.dedupeKey)).toEqual(
        thresholds.map((threshold) => `budget:budget-1:item-food:2026-12:${threshold}`),
      );
    });

    it('skips months older than the dedupe window and never throws into the caller', async () => {
      const fake = makeEngine();
      // October's dedupe rows may already be purged (60-day retention): re-evaluating would re-notify.
      await expect(fake.engine.evaluateBudgetsForUserMonth(USER_ID, 2026, 10, NOW)).resolves.toBe(
        0,
      );
      expect(fake.prisma.budget.findFirst).not.toHaveBeenCalled();

      fake.prisma.budget.findFirst.mockRejectedValueOnce(new Error('connection lost'));
      await expect(
        fake.engine.evaluateBudgetsForTransactionDate(
          USER_ID,
          new Date('2026-11-05T00:00:00.000Z'),
          NOW,
        ),
      ).resolves.toBeUndefined();
      expect(fake.prisma.budget.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: USER_ID, year: 2026, month: 11, deletedAt: null },
        }),
      );
    });
  });

  describe('scheduled jobs', () => {
    it('reminds once per event start and offset, and again after a reschedule', async () => {
      const fake = makeEngine();
      const soon = {
        id: 'event-1',
        userId: USER_ID,
        title: 'Sinh nhật mẹ',
        startAt: new Date(NOW.getTime() + 30 * 60_000),
        reminderMinutesBefore: 60,
      };
      const notYet = {
        ...soon,
        id: 'event-2',
        startAt: new Date(NOW.getTime() + 2 * 3_600_000),
        reminderMinutesBefore: 15,
      };
      fake.prisma.event.findMany.mockResolvedValue([soon, notYet]);

      expect((await fake.engine.runScheduledJobs(NOW)).eventReminders).toBe(1);
      expect((await fake.engine.runScheduledJobs(NOW)).eventReminders).toBe(0);
      expect(fake.notifications.map((row) => row.dedupeKey)).toEqual([
        `event-reminder:event-1:${soon.startAt.toISOString()}:60`,
      ]);
      expect(fake.prisma.event.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            deletedAt: null,
            status: { notIn: ['CANCELLED', 'COMPLETED'] },
          }),
        }),
      );

      const rescheduled = { ...soon, startAt: new Date(NOW.getTime() + 45 * 60_000) };
      fake.prisma.event.findMany.mockResolvedValue([rescheduled]);
      expect((await fake.engine.runScheduledJobs(NOW)).eventReminders).toBe(1);
      expect(fake.notifications[1]!.dedupeKey).toBe(
        `event-reminder:event-1:${rescheduled.startAt.toISOString()}:60`,
      );
    });

    it('fires an at-start ("Khi bắt đầu") reminder on the first tick after the event starts', async () => {
      const fake = makeEngine();
      const started = {
        id: 'event-3',
        userId: USER_ID,
        title: 'Họp phụ huynh',
        startAt: new Date(NOW.getTime() - 2 * 60_000),
        reminderMinutesBefore: 0,
      };
      fake.prisma.event.findMany.mockResolvedValue([started]);

      expect((await fake.engine.runScheduledJobs(NOW)).eventReminders).toBe(1);
      expect((await fake.engine.runScheduledJobs(NOW)).eventReminders).toBe(0);
      // The query must reach back one tick: `startAt > now` alone can never match remindAt <= now.
      expect(fake.prisma.event.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            startAt: expect.objectContaining({ gt: new Date(NOW.getTime() - 5 * 60_000) }),
          }),
        }),
      );
    });

    it('looks back one full tick when SCHEDULER_INTERVAL_MINUTES stretches the tick', async () => {
      const fake = makeEngine({ config: { SCHEDULER_INTERVAL_MINUTES: 20 } });
      const started = {
        id: 'event-4',
        userId: USER_ID,
        title: 'Họp lớp',
        startAt: new Date(NOW.getTime() - 15 * 60_000),
        reminderMinutesBefore: 0,
      };
      fake.prisma.event.findMany.mockResolvedValue([started]);

      expect(fake.engine.schedulerIntervalMs()).toBe(20 * 60_000);
      expect((await fake.engine.runScheduledJobs(NOW)).eventReminders).toBe(1);
      // With the old fixed 5-minute look-back, an event that began 15 minutes ago was never reminded.
      expect(fake.prisma.event.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            startAt: expect.objectContaining({ gt: new Date(NOW.getTime() - 20 * 60_000) }),
          }),
        }),
      );
    });

    it("notifies shopping items due today in the owner's timezone, with a bounded look-back", async () => {
      const fake = makeEngine();
      const evening = new Date('2026-12-23T20:00:00.000Z'); // already 24/12 03:00 in Hồ Chí Minh City
      const plannedDate = new Date('2026-12-24T00:00:00.000Z');
      fake.prisma.shoppingItem.findMany.mockResolvedValue([
        {
          id: 'item-vn',
          userId: USER_ID,
          name: 'Nồi chiên',
          plannedPurchaseDate: plannedDate,
          user: { timezone: 'Asia/Ho_Chi_Minh' },
        },
        {
          id: 'item-utc',
          userId: 'user-2',
          name: 'Ấm siêu tốc',
          plannedPurchaseDate: plannedDate,
          user: { timezone: 'UTC' },
        },
      ]);

      expect((await fake.engine.runScheduledJobs(evening)).shoppingDue).toBe(1);
      expect(fake.notifications.map((row) => row.dedupeKey)).toEqual([
        'shopping-due:item-vn:2026-12-24',
      ]);
      expect(fake.prisma.shoppingItem.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            status: 'PLANNED',
            deletedAt: null,
            // 58 days back: older items may have lost their dedupe rows to the retention purge.
            plannedPurchaseDate: { gte: new Date('2026-10-26T00:00:00.000Z'), lte: plannedDate },
          },
        }),
      );
    });

    it('notifies annual and savings goals whose deadline is 0–3 days away', async () => {
      const fake = makeEngine();
      const goal = (id: string, deadline: string) => ({
        id,
        userId: USER_ID,
        title: `Mục tiêu ${id}`,
        name: `Quỹ ${id}`,
        deadline: new Date(`${deadline}T00:00:00.000Z`),
        user: { timezone: 'Asia/Ho_Chi_Minh' },
      });
      fake.prisma.annualGoal.findMany.mockResolvedValue([
        goal('a-3', '2026-12-26'),
        goal('a-4', '2026-12-27'),
        goal('a-past', '2026-12-22'),
      ]);
      fake.prisma.savingsGoal.findMany.mockResolvedValue([goal('s-0', '2026-12-23')]);

      expect((await fake.engine.runScheduledJobs(NOW)).goalDeadlines).toBe(2);
      expect(fake.notifications.map((row) => [row.dedupeKey, row.linkPath])).toEqual([
        ['goal-deadline:annual:a-3:2026-12-26', '/goals'],
        ['goal-deadline:savings:s-0:2026-12-23', '/savings/s-0'],
      ]);
    });

    it('reminds about events 3–7 days ahead with the mood matching the event category', async () => {
      const fake = makeEngine();
      const event = (id: string, category: string, days: number) => ({
        id,
        userId: USER_ID,
        title: `Sự kiện ${id}`,
        category,
        startAt: new Date(NOW.getTime() + days * DAY_MS),
        user: { timezone: 'Asia/Ho_Chi_Minh' },
      });
      fake.prisma.event.findMany.mockResolvedValue([
        event('e-bday', 'BIRTHDAY', 4),
        event('e-trip', 'TRAVEL', 5),
        event('e-other', 'APPOINTMENT', 6),
        event('e-too-far', 'BIRTHDAY', 20),
      ]);

      expect((await fake.engine.runScheduledJobs(NOW)).upcomingEvents).toBe(3);
      expect(
        fake.notifications
          .filter((row) => row.dedupeKey?.startsWith('event-upcoming:'))
          .map((row) => [row.dedupeKey, row.miloMood]),
      ).toEqual([
        ['event-upcoming:e-bday:' + new Date(NOW.getTime() + 4 * DAY_MS).toISOString(), 'love'],
        ['event-upcoming:e-trip:' + new Date(NOW.getTime() + 5 * DAY_MS).toISOString(), 'travel'],
        [
          'event-upcoming:e-other:' + new Date(NOW.getTime() + 6 * DAY_MS).toISOString(),
          'reminder',
        ],
      ]);
      // Second tick: deduped, nothing new.
      expect((await fake.engine.runScheduledJobs(NOW)).upcomingEvents).toBe(0);
    });

    it('celebrates savings goals that reach 50% and 100% of their target', async () => {
      const fake = makeEngine();
      const goal = (id: string, target: string, contributions: Array<[string, string]>) => ({
        id,
        userId: USER_ID,
        name: `Quỹ ${id}`,
        targetAmount: target,
        contributions: contributions.map(([amount, direction]) => ({ amount, direction })),
      });
      fake.prisma.savingsGoal.findMany.mockResolvedValue([
        goal('g-50', '10000000.00', [['5000000.00', 'DEPOSIT']]),
        goal('g-100', '10000000.00', [['10000000.00', 'DEPOSIT']]),
        goal('g-low', '10000000.00', [['1000000.00', 'DEPOSIT']]),
      ]);

      expect((await fake.engine.runScheduledJobs(NOW)).savingsMilestones).toBe(3);
      expect(fake.notifications.map((row) => [row.dedupeKey, row.miloMood])).toEqual([
        ['savings-milestone:g-50:50', 'celebration'],
        ['savings-milestone:g-100:50', 'celebration'],
        ['savings-milestone:g-100:100', 'celebration'],
      ]);
      expect((await fake.engine.runScheduledJobs(NOW)).savingsMilestones).toBe(0);
    });

    it('retries pending deliveries only after their backoff and fails exhausted ones', async () => {
      const fake = makeEngine({ subscriptions: [SUB_A] });
      const waiting = seedDelivery(fake, {
        attemptCount: 1,
        lastAttemptAt: new Date(NOW.getTime() - 30_000),
      });
      const due = seedDelivery(fake, {
        attemptCount: 1,
        lastAttemptAt: new Date(NOW.getTime() - 61_000),
      });
      const exhausted = seedDelivery(fake, {
        attemptCount: 3,
        lastErrorCode: 'PROVIDER_TIMEOUT',
        lastAttemptAt: new Date(NOW.getTime() - DAY_MS),
      });

      expect((await fake.engine.runScheduledJobs(NOW)).retriedDeliveries).toBe(1);
      expect(fake.deliveries.map((row) => [row.id, row.status, row.attemptCount])).toEqual([
        [waiting.id, 'PENDING', 1],
        [due.id, 'SENT', 2],
        [exhausted.id, 'FAILED', 3],
      ]);
    });

    it('isolates a failing job so the others and the retention clean-up still run', async () => {
      const fake = makeEngine();
      fake.prisma.event.findMany.mockRejectedValueOnce(new Error('db down'));

      await expect(fake.engine.runScheduledJobs(NOW)).resolves.toEqual({
        eventReminders: 0,
        upcomingEvents: 0,
        savingsMilestones: 0,
        shoppingDue: 0,
        goalDeadlines: 0,
        retriedDeliveries: 0,
        cleanedNotifications: 2,
        cleanedZaloStates: 1,
        expiredDrafts: 3,
        purgedDrafts: 4,
        purgedMemories: 5,
      });
      // Memories without an end date have a null `expiresAt`, which `lte` never matches.
      expect(fake.prisma.aiMemory.deleteMany).toHaveBeenCalledWith({
        where: { expiresAt: { lte: NOW } },
      });
      expect(fake.prisma.shoppingItem.findMany).toHaveBeenCalled();
      expect(fake.prisma.notification.deleteMany).toHaveBeenCalledWith({
        where: { createdAt: { lt: new Date(NOW.getTime() - 60 * DAY_MS) } },
      });
      expect(fake.prisma.zaloLinkState.deleteMany).toHaveBeenCalledWith({
        where: { OR: [{ expiresAt: { lte: NOW } }, { usedAt: { not: null } }] },
      });
      expect(fake.prisma.agentEventDraft.updateMany).toHaveBeenCalledWith({
        where: { status: 'PENDING', expiresAt: { lte: NOW } },
        data: { status: 'EXPIRED' },
      });
      expect(fake.prisma.agentEventDraft.deleteMany).toHaveBeenCalledWith({
        where: {
          status: { in: ['CONFIRMED', 'DISCARDED', 'EXPIRED'] },
          updatedAt: { lt: new Date(NOW.getTime() - 30 * DAY_MS) },
        },
      });
    });
  });

  describe('fan-out', () => {
    it('delivers only to channels that are enabled, available and selected for the type, with generic copy', async () => {
      const fake = makeEngine({ preference: FAN_OUT_PREFERENCE, subscriptions: [SUB_A] });
      const { notification } = await fake.engine.createNotification({
        userId: USER_ID,
        type: 'BUDGET_EXCEEDED',
        ...BUDGET_IN_APP,
        dedupeKey: 'budget:b:i:2026-12:exceeded',
        now: NOW,
      });
      await settle();

      // Email is enabled but not selected for budgets; Zalo is selected but not configured on the server.
      expect(fake.deliveries.map((row) => [row.notificationId, row.channel, row.status])).toEqual([
        [notification.id, 'WEB_PUSH', 'SENT'],
      ]);
      const copy = externalCopyFor('BUDGET_THRESHOLD');
      expect(fake.providers.sendWebPush).toHaveBeenCalledWith(SUB_A, {
        title: copy.title,
        body: copy.body,
        url: 'https://app.finmate.test/budgets?year=2026&month=12',
      });
      // BR-39: no amount or category name leaves the server.
      expect(JSON.stringify(fake.providers.sendWebPush.mock.calls)).not.toMatch(
        /₫|Ăn uống|1\.200\.000/,
      );
      expect(fake.providers.sendEmail).not.toHaveBeenCalled();
      expect(fake.providers.sendZaloZns).not.toHaveBeenCalled();
    });

    it('never fans out SYSTEM notifications', async () => {
      const fake = makeEngine({ preference: FAN_OUT_PREFERENCE, subscriptions: [SUB_A] });
      const result = await fake.engine.createNotification({
        userId: USER_ID,
        type: 'SYSTEM',
        title: 'Thông báo hệ thống',
        body: 'Nội dung',
        now: NOW,
      });
      expect(result.created).toBe(true);
      expect(fake.deliveries).toHaveLength(0);
      expect(fake.prisma.notificationPreference.findUnique).not.toHaveBeenCalled();
    });

    it.each<[string, string, string, string | null]>([
      ['2026-12-23T16:30:00.000Z', '23:30', 'SUPPRESSED_QUIET_HOURS', 'QUIET_HOURS'],
      ['2026-12-23T23:59:00.000Z', '06:59', 'SUPPRESSED_QUIET_HOURS', 'QUIET_HOURS'],
      ['2026-12-24T00:00:00.000Z', '07:00', 'SENT', null],
    ])(
      'quiet hours 22:00–07:00 at %s (%s local) → %s; the in-app row is always stored',
      async (instant, _local, status, errorCode) => {
        const fake = makeEngine({
          preference: { ...FAN_OUT_PREFERENCE, quietHoursEnabled: true },
          subscriptions: [SUB_A],
        });
        const result = await fake.engine.createNotification({
          userId: USER_ID,
          type: 'BUDGET_NEAR_LIMIT',
          title: 'Ăn uống đã dùng 85% ngân sách',
          body: 'Chi tiết',
          now: new Date(instant),
        });
        await settle();

        expect(result.created).toBe(true);
        expect(fake.deliveries.map((row) => [row.status, row.lastErrorCode])).toEqual([
          [status, errorCode],
        ]);
        expect(fake.providers.sendWebPush).toHaveBeenCalledTimes(status === 'SENT' ? 1 : 0);
      },
    );
  });

  describe('dispatch', () => {
    it('sends nothing when another worker already claimed the attempt', async () => {
      const fake = makeEngine({ subscriptions: [SUB_A] });
      const delivery = seedDelivery(fake);
      fake.prisma.notificationDelivery.updateMany.mockResolvedValueOnce({ count: 0 });

      await expect(fake.engine.dispatchDelivery(delivery.id, { now: NOW })).resolves.toBeNull();
      expect(fake.providers.sendWebPush).not.toHaveBeenCalled();
      expect(fake.deliveries[0]!.status).toBe('PENDING');
    });

    it('tries subscriptions in order, prunes a gone one and stops at the first accepted', async () => {
      const fake = makeEngine({ subscriptions: [SUB_A, SUB_B, SUB_C] });
      fake.providers.sendWebPush.mockResolvedValueOnce({
        ok: false,
        errorCode: 'SUBSCRIPTION_GONE',
        retryable: false,
        removeSubscriptionId: SUB_A.id,
      });
      const delivery = seedDelivery(fake);

      await expect(fake.engine.dispatchDelivery(delivery.id, { now: NOW })).resolves.toMatchObject({
        status: 'SENT',
        attemptCount: 1,
        sentAt: NOW,
        lastErrorCode: null,
      });
      expect(fake.providers.sendWebPush.mock.calls.map(([target]) => target.id)).toEqual([
        'sub-a',
        'sub-b',
      ]);
      expect(fake.prisma.webPushSubscription.deleteMany).toHaveBeenCalledWith({
        where: { id: 'sub-a', userId: USER_ID },
      });
      expect(fake.prisma.webPushSubscription.updateMany).toHaveBeenCalledWith({
        where: { id: 'sub-b', userId: USER_ID },
        data: { lastUsedAt: NOW },
      });
    });

    it('keeps transient failures retryable until maxAttempts, then fails', async () => {
      const fake = makeEngine({ subscriptions: [SUB_A] });
      fake.providers.sendWebPush.mockResolvedValue({
        ok: false,
        errorCode: 'PROVIDER_UNAVAILABLE',
        retryable: true,
      });
      const delivery = seedDelivery(fake);

      const states: Array<[string | undefined, number | undefined]> = [];
      for (let call = 0; call < 4; call += 1) {
        const row = await fake.engine.dispatchDelivery(delivery.id, { now: NOW });
        states.push([row?.status, row?.attemptCount]);
      }
      expect(states).toEqual([
        ['PENDING', 1],
        ['PENDING', 2],
        ['FAILED', 3],
        ['FAILED', 3],
      ]);
      expect(fake.providers.sendWebPush).toHaveBeenCalledTimes(3);
      expect(fake.deliveries[0]!.lastErrorCode).toBe('PROVIDER_UNAVAILABLE');
    });

    it('records a missing subscription as a skip that costs no attempt', async () => {
      const fake = makeEngine({ subscriptions: [] });
      const delivery = seedDelivery(fake);
      await expect(fake.engine.dispatchDelivery(delivery.id, { now: NOW })).resolves.toMatchObject({
        status: 'SKIPPED',
        attemptCount: 0,
        lastAttemptAt: null,
        lastErrorCode: 'NO_SUBSCRIPTION',
      });
    });

    it('fails a test delivery on its first unsuccessful attempt', async () => {
      const fake = makeEngine({ subscriptions: [SUB_A] });
      fake.providers.sendWebPush.mockResolvedValue({
        ok: false,
        errorCode: 'PROVIDER_UNAVAILABLE',
        retryable: true,
      });
      const delivery = seedDelivery(fake);
      await expect(
        fake.engine.dispatchDelivery(delivery.id, { testMode: true, now: NOW }),
      ).resolves.toMatchObject({ status: 'FAILED', attemptCount: 1 });
    });

    it('emails only the generic copy and a link', async () => {
      const fake = makeEngine();
      const delivery = seedDelivery(fake, { channel: 'EMAIL' });
      await fake.engine.dispatchDelivery(delivery.id, { now: NOW });

      expect(fake.providers.sendEmail).toHaveBeenCalledWith(
        'owner@finmate.test',
        renderNotificationEmail(
          externalCopyFor('BUDGET_THRESHOLD'),
          'BUDGET_THRESHOLD',
          'https://app.finmate.test/budgets?year=2026&month=12',
        ),
      );
      expect(fake.deliveries[0]!.status).toBe('SENT');
    });
  });
});

describe('NotificationSchedulerService', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("ticks on the engine's scheduler interval outside tests and clears the timer on shutdown", () => {
    vi.useFakeTimers();
    const engine = {
      runScheduledJobs: vi.fn(async () => undefined),
      schedulerIntervalMs: () => 20 * 60_000,
    };
    const scheduler = new NotificationSchedulerService(
      engine as never,
      { get: () => 'production' } as never,
    );

    scheduler.onModuleInit();
    vi.advanceTimersByTime(5 * 60_000);
    expect(engine.runScheduledJobs).not.toHaveBeenCalled();
    vi.advanceTimersByTime(15 * 60_000);
    expect(engine.runScheduledJobs).toHaveBeenCalledTimes(1);
    scheduler.onModuleDestroy();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('starts no timer under NODE_ENV=test', () => {
    vi.useFakeTimers();
    const scheduler = new NotificationSchedulerService({} as never, { get: () => 'test' } as never);
    scheduler.onModuleInit();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('skips a tick while the previous run is still going', async () => {
    let finish: () => void = () => undefined;
    const engine = {
      runScheduledJobs: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      ),
    };
    const scheduler = new NotificationSchedulerService(
      engine as never,
      { get: () => 'test' } as never,
    );

    const first = scheduler.tick(NOW);
    await scheduler.tick(NOW);
    expect(engine.runScheduledJobs).toHaveBeenCalledTimes(1);
    finish();
    await first;

    const next = scheduler.tick(NOW);
    expect(engine.runScheduledJobs).toHaveBeenCalledTimes(2);
    finish();
    await next;
  });
});
