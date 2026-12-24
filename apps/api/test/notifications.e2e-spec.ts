import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { API_PREFIX, type CategoryDto, type NotificationListResponse } from '@finmate/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/infrastructure/prisma/prisma.service';
import type { RateLimitService } from '../src/modules/auth/rate-limit.service';

const API = `/${API_PREFIX}`;

interface TestUser {
  token: string;
  userId: string;
}

describe('Notifications (e2e)', () => {
  let app: INestApplication;
  let rateLimit: RateLimitService;
  let prisma: PrismaService;

  const server = () => app.getHttpServer();
  const auth = (user: TestUser) => ({ Authorization: `Bearer ${user.token}` });

  async function registerUser(): Promise<TestUser> {
    rateLimit.reset();
    const email = `notifications.${Date.now()}.${Math.random().toString(36).slice(2)}@finmate.test`;
    const res = await request(server())
      .post(`${API}/auth/register`)
      .send({ email, password: 'Password123!', displayName: 'Minh Anh' })
      .expect(201);
    return { token: res.body.accessToken as string, userId: res.body.user.id as string };
  }

  async function list(
    user: TestUser,
    query: Record<string, string> = {},
  ): Promise<NotificationListResponse> {
    const res = await request(server())
      .get(`${API}/notifications`)
      .query(query)
      .set(auth(user))
      .expect(200);
    return res.body as NotificationListResponse;
  }

  /** A budget of 1,000,000 ₫ on one expense category for the current month. */
  async function budgetedMonth(user: TestUser) {
    const categories = await request(server())
      .get(`${API}/categories`)
      .query({ kind: 'EXPENSE' })
      .set(auth(user))
      .expect(200);
    const categoryId = (categories.body.data as CategoryDto[])[0]!.id;
    const account = await request(server())
      .post(`${API}/accounts`)
      .set(auth(user))
      .send({ name: 'Ví tiền mặt', type: 'CASH', openingBalance: '10000000' })
      .expect(201);
    const now = new Date();
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth() + 1;
    const budget = await request(server())
      .post(`${API}/budgets`)
      .set(auth(user))
      .send({ year, month, items: [{ categoryId, plannedAmount: '1000000' }] })
      .expect(201);

    const spend = (amount: string) =>
      request(server())
        .post(`${API}/transactions`)
        .set(auth(user))
        .send({
          type: 'EXPENSE',
          amount,
          categoryId,
          accountId: account.body.id as string,
          transactionDate: `${year}-${String(month).padStart(2, '0')}-01`,
          description: 'Đi chợ',
        })
        .expect(201);
    return { budgetId: budget.body.id as string, year, month, spend };
  }

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_ACCESS_SECRET =
      process.env.JWT_ACCESS_SECRET ?? 'test-only-secret-finmate-0123456789abcdef';
    process.env.WEB_ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:8080';
    process.env.COOKIE_SECURE = process.env.COOKIE_SECURE ?? 'false';
    // A developer's .env may enable Email; these tests assume the server default (off).
    process.env.NOTIFY_EMAIL_ENABLED = 'false';
    if (!process.env.DATABASE_URL) {
      throw new Error('DATABASE_URL must be set to run API e2e tests');
    }

    const imported = await import('../src/app.module');
    const moduleRef = await Test.createTestingModule({ imports: [imported.AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix(API_PREFIX);
    await app.init();

    const { RateLimitService: Limiter } = await import('../src/modules/auth/rate-limit.service');
    rateLimit = app.get(Limiter);
    const { PrismaService: Prisma } = await import('../src/infrastructure/prisma/prisma.service');
    prisma = app.get(Prisma);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('raises one budget near-limit notification from real writes and never duplicates it', async () => {
    const user = await registerUser();
    const month = await budgetedMonth(user);

    await month.spend('700000'); // 70%: below the threshold
    expect((await list(user)).data).toHaveLength(0);

    await month.spend('150000'); // 85%
    await month.spend('50000'); // 90%: same threshold, same month
    await request(server())
      .patch(`${API}/budgets/${month.budgetId}`)
      .set(auth(user))
      .send({ notes: 'Tháng này tiết kiệm' })
      .expect(200);

    const res = await list(user);
    expect(res.data.map((notification) => notification.type)).toEqual(['BUDGET_NEAR_LIMIT']);
    expect(res.data[0]!.linkPath).toBe(`/budgets?year=${month.year}&month=${month.month}`);
    expect(res.unreadCount).toBe(1);
  });

  it('filters unread, marks one read idempotently, then reads all', async () => {
    const user = await registerUser();
    const month = await budgetedMonth(user);
    await month.spend('1200000'); // 120%: near + exceeded

    const all = await list(user);
    expect(all.data.map((notification) => notification.type).sort()).toEqual([
      'BUDGET_EXCEEDED',
      'BUDGET_NEAR_LIMIT',
    ]);
    expect(all.unreadCount).toBe(2);

    const target = all.data[0]!;
    const first = await request(server())
      .post(`${API}/notifications/${target.id}/read`)
      .set(auth(user))
      .expect(200);
    expect(first.body.readAt).toEqual(expect.any(String));
    const again = await request(server())
      .post(`${API}/notifications/${target.id}/read`)
      .set(auth(user))
      .expect(200);
    expect(again.body.readAt).toBe(first.body.readAt);

    const unread = await list(user, { unreadOnly: 'true' });
    expect(unread.data.map((notification) => notification.id)).toEqual([all.data[1]!.id]);
    expect(unread.meta.total).toBe(1);
    expect(unread.unreadCount).toBe(1);
    // unreadCount does not depend on the filter.
    expect((await list(user)).unreadCount).toBe(1);

    const readAll = await request(server())
      .post(`${API}/notifications/read-all`)
      .set(auth(user))
      .expect(200);
    expect(readAll.body).toEqual({ updated: 1 });
    const after = await list(user, { unreadOnly: 'true' });
    expect(after.data).toHaveLength(0);
    expect(after.unreadCount).toBe(0);
  });

  it('serves default preferences and refuses to enable a channel the server has not configured', async () => {
    const user = await registerUser();
    const defaults = await request(server())
      .get(`${API}/notifications/preferences`)
      .set(auth(user))
      .expect(200);
    const off = { enabled: false, available: false };
    expect(defaults.body).toEqual({
      channels: { webPush: off, email: off, zalo: off },
      types: { webPush: [], email: [], zalo: [] },
      quietHours: { enabled: false, start: '22:00', end: '07:00', timezone: 'Asia/Ho_Chi_Minh' },
    });

    const unavailable = await request(server())
      .patch(`${API}/notifications/preferences`)
      .set(auth(user))
      .send({ channels: { webPush: true } })
      .expect(422);
    expect(unavailable.body.error.code).toBe('NOTIFICATION_CHANNEL_UNAVAILABLE');

    const emptyWindow = await request(server())
      .patch(`${API}/notifications/preferences`)
      .set(auth(user))
      .send({ quietHours: { start: '07:00' } })
      .expect(422);
    expect(emptyWindow.body.error.code).toBe('VALIDATION_ERROR');

    const saved = await request(server())
      .patch(`${API}/notifications/preferences`)
      .set(auth(user))
      .send({
        channels: { zalo: false },
        types: { email: ['BUDGET_THRESHOLD'] },
        quietHours: { enabled: true, start: '23:00', end: '06:00' },
      })
      .expect(200);
    expect(saved.body.types.email).toEqual(['BUDGET_THRESHOLD']);
    expect(saved.body.quietHours).toMatchObject({ enabled: true, start: '23:00', end: '06:00' });
  });

  it("returns 404 for another user's notification, its deliveries and their retry", async () => {
    const owner = await registerUser();
    const notification = await prisma.notification.create({
      data: {
        id: randomUUID(),
        userId: owner.userId,
        type: 'SYSTEM',
        title: 'Thông báo',
        body: 'Nội dung',
      },
    });
    // No external channel is configured in tests, so seed the ledger row directly.
    const delivery = await prisma.notificationDelivery.create({
      data: {
        id: randomUUID(),
        notificationId: notification.id,
        userId: owner.userId,
        channel: 'WEB_PUSH',
        status: 'FAILED',
        attemptCount: 3,
        lastErrorCode: 'PROVIDER_UNAVAILABLE',
      },
    });

    const stranger = await registerUser();
    await request(server())
      .post(`${API}/notifications/${notification.id}/read`)
      .set(auth(stranger))
      .expect(404);
    await request(server())
      .get(`${API}/notifications/${notification.id}/deliveries`)
      .set(auth(stranger))
      .expect(404);
    await request(server())
      .post(`${API}/notifications/deliveries/${delivery.id}/retry`)
      .set(auth(stranger))
      .expect(404);
    const strangerLedger = await request(server())
      .get(`${API}/notifications/deliveries`)
      .set(auth(stranger))
      .expect(200);
    expect(strangerLedger.body.data).toEqual([]);

    const ownerDeliveries = await request(server())
      .get(`${API}/notifications/${notification.id}/deliveries`)
      .set(auth(owner))
      .expect(200);
    expect(ownerDeliveries.body.data.map((row: { id: string }) => row.id)).toEqual([delivery.id]);
    // The owner may retry, but only while the channel is configured on the server.
    const retry = await request(server())
      .post(`${API}/notifications/deliveries/${delivery.id}/retry`)
      .set(auth(owner))
      .expect(422);
    expect(retry.body.error.code).toBe('NOTIFICATION_CHANNEL_UNAVAILABLE');
  });

  it('carries a Milo mood on notifications, dedupes by key and isolates users', async () => {
    const owner = await registerUser();
    const month = await budgetedMonth(owner);
    await month.spend('1200000'); // 120% → near + exceeded

    const ownerList = await list(owner);
    expect(ownerList.data.every((n) => typeof n.miloMood === 'string')).toBe(true);
    const byType = Object.fromEntries(ownerList.data.map((n) => [n.type, n.miloMood]));
    expect(byType.BUDGET_NEAR_LIMIT).toBe('warning');
    expect(byType.BUDGET_EXCEEDED).toBe('sad');

    // A second write in the same month must not create a duplicate notification.
    await month.spend('10000');
    expect((await list(owner)).data).toHaveLength(2);

    // Another user never sees the owner's notifications and cannot mark them read.
    const stranger = await registerUser();
    expect((await list(stranger)).data).toEqual([]);
    await request(server())
      .post(`${API}/notifications/${ownerList.data[0]!.id}/read`)
      .set(auth(stranger))
      .expect(404);

    // The owner can mark one read, then all.
    const read = await request(server())
      .post(`${API}/notifications/${ownerList.data[0]!.id}/read`)
      .set(auth(owner))
      .expect(200);
    expect(read.body.readAt).toEqual(expect.any(String));
    const readAll = await request(server())
      .post(`${API}/notifications/read-all`)
      .set(auth(owner))
      .expect(200);
    expect(readAll.body).toEqual({ updated: 1 });
  });

  it('rate-limits the test endpoint to 5 calls per minute', async () => {
    const user = await registerUser();
    for (let call = 0; call < 5; call += 1) {
      const res = await request(server())
        .post(`${API}/notifications/test`)
        .set(auth(user))
        .send({ channel: 'WEB_PUSH' })
        .expect(422);
      expect(res.body.error.code).toBe('NOTIFICATION_CHANNEL_UNAVAILABLE');
    }
    const limited = await request(server())
      .post(`${API}/notifications/test`)
      .set(auth(user))
      .send({ channel: 'WEB_PUSH' })
      .expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
    expect(limited.headers['retry-after']).toEqual(expect.any(String));
  });
});
