import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { signUnsubscribeToken } from './email-digest-template';
import { EmailDigestService, dueDigestPeriod, nextDigestSendAt } from './email-digest.service';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const SECRET = 'unit-test-secret-that-is-at-least-32-chars';
const WEB_ORIGIN = 'https://app.example.test';
const VN = 'Asia/Ho_Chi_Minh'; // UTC+7, no DST
const NOW = new Date('2026-12-23T03:00:00.000Z');

interface StoredNotification {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  linkPath: string;
  dedupeKey: string;
  deliveries: { create: { id: string; channel: string; status: string } };
}

function uniqueViolation(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
  });
}

function dueRow(overrides: Record<string, unknown> = {}) {
  return {
    userId: USER_ID,
    emailDigestFrequency: 'MONTHLY',
    emailDigestSendTime: '08:00',
    emailDigestSince: null,
    quietHoursEnabled: false,
    quietHoursStart: '22:00',
    quietHoursEnd: '07:00',
    user: { timezone: VN },
    ...overrides,
  };
}

function makeService(
  options: {
    available?: boolean;
    preference?: Record<string, unknown> | null;
    current?: Record<string, unknown> | null;
    unsubscribed?: number;
    dueRows?: ReturnType<typeof dueRow>[];
    dispatchStatus?: string | null;
  } = {},
) {
  const store: StoredNotification[] = [];
  const tx = {
    notificationPreference: {
      findUnique: vi.fn(async () => options.current ?? null),
      upsert: vi.fn(async () => ({})),
      updateMany: vi.fn(async () => ({ count: options.unsubscribed ?? 1 })),
    },
  };
  const prisma = {
    user: {
      findUniqueOrThrow: vi.fn(async () => ({
        email: 'minh.anh@example.com',
        timezone: VN,
        notificationPreference: options.preference ?? null,
      })),
    },
    notificationPreference: { findMany: vi.fn(async () => options.dueRows ?? []) },
    notification: {
      findFirst: vi.fn(
        async ({ where }: { where: { userId: string; dedupeKey: string } }) =>
          store.find((n) => n.userId === where.userId && n.dedupeKey === where.dedupeKey) ?? null,
      ),
      create: vi.fn(async ({ data }: { data: StoredNotification }) => {
        if (store.some((n) => n.userId === data.userId && n.dedupeKey === data.dedupeKey)) {
          throw uniqueViolation();
        }
        store.push(data);
        return data;
      }),
    },
    notificationDelivery: {
      count: vi.fn(async () => 0),
      findMany: vi.fn(async () => []),
    },
    $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  const config = {
    get: vi.fn((key: string) =>
      key === 'JWT_ACCESS_SECRET' ? SECRET : key === 'WEB_ORIGIN' ? WEB_ORIGIN : undefined,
    ),
  };
  const activity = { log: vi.fn(async () => undefined) };
  const engine = {
    getAvailability: vi.fn(() => ({
      webPush: false,
      email: options.available ?? true,
      zalo: false,
    })),
    dispatchDelivery: vi.fn(async () =>
      options.dispatchStatus === null ? null : { status: options.dispatchStatus ?? 'SENT' },
    ),
  };
  const service = new EmailDigestService(
    prisma as never,
    config as never,
    activity as never,
    engine as never,
  );
  return { service, prisma, tx, activity, engine, store };
}

describe('digest schedule', () => {
  const monthly = { frequency: 'MONTHLY' as const, sendTime: '08:00', timeZone: VN, since: null };

  it('is due from the 1st at the local send time until the next month ends', () => {
    expect(dueDigestPeriod(monthly, new Date('2026-12-01T00:59:00Z'))).toBeNull(); // 07:59 local
    expect(dueDigestPeriod(monthly, new Date('2026-12-01T01:00:00Z'))?.periodKey).toBe('2026-11');
    expect(dueDigestPeriod(monthly, new Date('2026-12-31T16:59:00Z'))?.periodKey).toBe('2026-11');
    // 00:00 on 1 Jan local: November is no longer catchable, December not yet due.
    expect(dueDigestPeriod(monthly, new Date('2026-12-31T17:00:00Z'))).toBeNull();
  });

  it('uses the user timezone, not UTC', () => {
    const ny = { ...monthly, timeZone: 'America/New_York' }; // UTC-5 in December
    expect(dueDigestPeriod(ny, new Date('2026-12-01T12:59:00Z'))?.periodKey).not.toBe('2026-11');
    expect(dueDigestPeriod(ny, new Date('2026-12-01T13:00:00Z'))?.periodKey).toBe('2026-11');
  });

  it('never sends a period that fell due before `since`', () => {
    const since = new Date('2026-12-10T00:00:00Z');
    expect(dueDigestPeriod({ ...monthly, since }, NOW)).toBeNull();
    expect(
      dueDigestPeriod({ ...monthly, since }, new Date('2027-01-01T01:00:00Z'))?.periodKey,
    ).toBe('2026-12');
  });

  it('handles weekly ISO week 53 across the year boundary', () => {
    const weekly = { ...monthly, frequency: 'WEEKLY' as const };
    // Monday 4 Jan 2027 08:00 local.
    expect(dueDigestPeriod(weekly, new Date('2027-01-04T01:00:00Z'))?.periodKey).toBe('2026-W53');
  });

  it('computes the next send instant', () => {
    expect(nextDigestSendAt(monthly, NOW).toISOString()).toBe('2027-01-01T01:00:00.000Z');
    expect(nextDigestSendAt({ ...monthly, frequency: 'WEEKLY' }, NOW).toISOString()).toBe(
      '2026-12-28T01:00:00.000Z',
    );
    // Before today's send time on the 1st, today's instant is next.
    expect(nextDigestSendAt(monthly, new Date('2026-12-01T00:30:00Z')).toISOString()).toBe(
      '2026-12-01T01:00:00.000Z',
    );
  });
});

describe('EmailDigestService', () => {
  describe('preferences', () => {
    it('returns defaults with the account email and no next send when disabled', async () => {
      const { service } = makeService({ available: false });
      await expect(service.getPreferences(USER_ID, NOW)).resolves.toEqual({
        enabled: false,
        available: false,
        frequency: 'MONTHLY',
        sendTime: '08:00',
        timezone: VN,
        recipientEmail: 'minh.anh@example.com',
        nextSendAt: null,
      });
    });

    it('reports nextSendAt when enabled and available', async () => {
      const { service } = makeService({
        preference: {
          emailDigestEnabled: true,
          emailDigestFrequency: 'WEEKLY',
          emailDigestSendTime: '18:30',
        },
      });
      const dto = await service.getPreferences(USER_ID, NOW);
      expect(dto.nextSendAt).toBe('2026-12-28T11:30:00.000Z');
    });

    it('refuses to enable while the Email channel is unavailable', async () => {
      const { service, prisma } = makeService({ available: false });
      await expect(
        service.updatePreferences(USER_ID, { enabled: true }, NOW),
      ).rejects.toMatchObject({ status: 422, code: 'NOTIFICATION_CHANNEL_UNAVAILABLE' });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('saves cadence while unavailable and logs activity in the same transaction', async () => {
      const { service, tx, activity } = makeService({ available: false });
      await service.updatePreferences(USER_ID, { frequency: 'WEEKLY', sendTime: '07:15' }, NOW);
      expect(tx.notificationPreference.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: {
            emailDigestEnabled: undefined,
            emailDigestFrequency: 'WEEKLY',
            emailDigestSendTime: '07:15',
          },
        }),
      );
      expect(activity.log).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({ action: 'notification.email_digest_updated' }),
      );
    });

    it('starts a fresh window when enabling or changing frequency, not on a time change', async () => {
      const enabling = makeService();
      await enabling.service.updatePreferences(USER_ID, { enabled: true }, NOW);
      expect(enabling.tx.notificationPreference.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ update: expect.objectContaining({ emailDigestSince: NOW }) }),
      );

      const current = { emailDigestEnabled: true, emailDigestFrequency: 'MONTHLY' };
      const switching = makeService({ current });
      await switching.service.updatePreferences(USER_ID, { frequency: 'WEEKLY' }, NOW);
      expect(switching.tx.notificationPreference.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ update: expect.objectContaining({ emailDigestSince: NOW }) }),
      );

      const retiming = makeService({ current });
      await retiming.service.updatePreferences(
        USER_ID,
        { frequency: 'MONTHLY', sendTime: '09:00' },
        NOW,
      );
      expect(retiming.tx.notificationPreference.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: expect.not.objectContaining({ emailDigestSince: expect.anything() }),
        }),
      );
    });
  });

  it('previews the last complete period without the recipient address', async () => {
    const { service } = makeService();
    const preview = await service.preview(USER_ID, 'WEEKLY', NOW);
    expect(preview.periodLabel).toBe('tuần 14/12–20/12/2026');
    expect(preview.linkPath).toBe('/transactions?period=custom&from=2026-12-14&to=2026-12-20');
    expect(`${preview.subject}${preview.text}${preview.html}`).not.toContain('minh.anh');
  });

  describe('test send', () => {
    it('needs the Email channel', async () => {
      const { service, prisma } = makeService({ available: false });
      await expect(service.sendTest(USER_ID, NOW)).rejects.toMatchObject({
        status: 422,
        code: 'NOTIFICATION_CHANNEL_UNAVAILABLE',
      });
      expect(prisma.notification.create).not.toHaveBeenCalled();
    });

    it('creates a REPORT_DIGEST row with one EMAIL delivery and dispatches it in test mode', async () => {
      const { service, engine, store } = makeService();
      const result = await service.sendTest(USER_ID, NOW);
      expect(store).toHaveLength(1);
      const row = store[0]!;
      expect(row).toMatchObject({
        userId: USER_ID,
        type: 'REPORT_DIGEST',
        title: 'Email thử: Báo cáo tháng 11/2026',
        linkPath: '/reports?tab=monthly&year=2026&month=11',
      });
      expect(row.dedupeKey).toMatch(/^email_digest_test:MONTHLY:2026-11:/);
      expect(row.deliveries.create).toMatchObject({ channel: 'EMAIL', status: 'PENDING' });
      expect(engine.dispatchDelivery).toHaveBeenCalledWith(row.deliveries.create.id, {
        testMode: true,
        now: NOW,
      });
      expect(result).toEqual({
        notificationId: row.id,
        deliveryId: row.deliveries.create.id,
        status: 'SENT',
      });
    });

    it('maps a provider failure to 503 with the ledger ids', async () => {
      const { service, store } = makeService({ dispatchStatus: 'FAILED' });
      const error = await service.sendTest(USER_ID, NOW).catch((caught: unknown) => caught);
      expect(error).toMatchObject({
        status: 503,
        code: 'NOTIFICATION_PROVIDER_UNAVAILABLE',
        details: { notificationId: store[0]?.id, deliveryId: store[0]?.deliveries.create.id },
      });
      expect(store[0]?.id).toBeDefined();
    });
  });

  it('lists only the caller’s EMAIL deliveries of REPORT_DIGEST notifications', async () => {
    const { service, prisma } = makeService();
    const page = await service.listDeliveries(USER_ID, { page: 2, pageSize: 10 });
    expect(prisma.notificationDelivery.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: USER_ID, channel: 'EMAIL', notification: { type: 'REPORT_DIGEST' } },
        skip: 10,
        take: 10,
      }),
    );
    expect(page.meta).toEqual({ page: 2, pageSize: 10, total: 0, totalPages: 0 });
  });

  describe('unsubscribe', () => {
    it('rejects an invalid token with 422', async () => {
      const { service, prisma } = makeService();
      await expect(service.unsubscribe('nope', NOW)).rejects.toMatchObject({
        status: 422,
        code: 'VALIDATION_ERROR',
        details: { code: 'EMAIL_DIGEST_TOKEN_INVALID' },
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('disables the digest for the token’s user, idempotently', async () => {
      const token = signUnsubscribeToken(USER_ID, SECRET, NOW);
      const first = makeService({ unsubscribed: 1 });
      await expect(first.service.unsubscribe(token, NOW)).resolves.toEqual({ unsubscribed: true });
      expect(first.tx.notificationPreference.updateMany).toHaveBeenCalledWith({
        where: { userId: USER_ID, emailDigestEnabled: true },
        data: { emailDigestEnabled: false },
      });
      expect(first.activity.log).toHaveBeenCalledWith(
        first.tx,
        expect.objectContaining({ action: 'notification.email_digest_unsubscribed' }),
      );

      const again = makeService({ unsubscribed: 0 });
      await expect(again.service.unsubscribe(token, NOW)).resolves.toEqual({ unsubscribed: true });
      expect(again.activity.log).not.toHaveBeenCalled();
    });
  });

  describe('scheduler run', () => {
    const DUE_NOW = new Date('2026-12-01T01:00:00Z'); // 1 Dec 08:00 local

    it('does nothing while the Email channel is unavailable', async () => {
      const { service, prisma } = makeService({ available: false, dueRows: [dueRow()] });
      await expect(service.runDueDigests(DUE_NOW)).resolves.toBe(0);
      expect(prisma.notificationPreference.findMany).not.toHaveBeenCalled();
    });

    it('is idempotent: two runs (or a lost race) give one notification and one delivery', async () => {
      const { service, prisma, engine, store } = makeService({ dueRows: [dueRow()] });
      await expect(service.runDueDigests(DUE_NOW)).resolves.toBe(1);
      await expect(service.runDueDigests(new Date(DUE_NOW.getTime() + 15 * 60_000))).resolves.toBe(
        0,
      );
      // A concurrent run that missed the pre-check loses on the unique key.
      prisma.notification.findFirst.mockResolvedValueOnce(null);
      await expect(service.runDueDigests(DUE_NOW)).resolves.toBe(0);

      expect(store).toHaveLength(1);
      expect(store[0]).toMatchObject({
        type: 'REPORT_DIGEST',
        dedupeKey: 'email_digest:MONTHLY:2026-11',
        title: 'Báo cáo tháng 11/2026 đã sẵn sàng',
        deliveries: { create: { channel: 'EMAIL', status: 'PENDING' } },
      });
      expect(engine.dispatchDelivery).toHaveBeenCalledTimes(1);
      expect(engine.dispatchDelivery).toHaveBeenCalledWith(store[0]?.deliveries.create.id, {
        now: DUE_NOW,
      });
    });

    it('defers inside quiet hours instead of dropping the digest', async () => {
      const row = dueRow({
        quietHoursEnabled: true,
        quietHoursStart: '22:00',
        quietHoursEnd: '09:00',
      });
      const { service, store } = makeService({ dueRows: [row] });
      await expect(service.runDueDigests(DUE_NOW)).resolves.toBe(0);
      expect(store).toHaveLength(0);
      await expect(service.runDueDigests(new Date('2026-12-01T02:00:00Z'))).resolves.toBe(1);
    });

    it('isolates one user’s failure from the others', async () => {
      const { service, prisma, store } = makeService({
        dueRows: [dueRow(), dueRow({ userId: OTHER_ID })],
      });
      prisma.notification.create.mockRejectedValueOnce(new Error('boom'));
      await expect(service.runDueDigests(DUE_NOW)).resolves.toBe(1);
      expect(store.map((n) => n.userId)).toEqual([OTHER_ID]);
    });
  });
});
