import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { API_PREFIX } from '@finmate/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../src/infrastructure/prisma/prisma.service';
import type { RateLimitService } from '../src/modules/auth/rate-limit.service';
import { signUnsubscribeToken } from '../src/modules/email-digest/email-digest-template';

const API = `/${API_PREFIX}`;

interface TestUser {
  token: string;
  userId: string;
  email: string;
}

describe('Email digest (e2e)', () => {
  let app: INestApplication;
  let rateLimit: RateLimitService;
  let prisma: PrismaService;

  const server = () => app.getHttpServer();
  const auth = (user: TestUser) => ({ Authorization: `Bearer ${user.token}` });

  async function registerUser(): Promise<TestUser> {
    rateLimit.reset();
    const email = `digest.${Date.now()}.${Math.random().toString(36).slice(2)}@finmate.test`;
    const res = await request(server())
      .post(`${API}/auth/register`)
      .send({ email, password: 'Password123!', displayName: 'Minh Anh' })
      .expect(201);
    return { token: res.body.accessToken as string, userId: res.body.user.id as string, email };
  }

  function enableDigestDirectly(userId: string) {
    return prisma.notificationPreference.upsert({
      where: { userId },
      create: { userId, emailDigestEnabled: true },
      update: { emailDigestEnabled: true },
    });
  }

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_ACCESS_SECRET =
      process.env.JWT_ACCESS_SECRET ?? 'test-only-secret-finmate-0123456789abcdef';
    process.env.WEB_ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:8080';
    process.env.COOKIE_SECURE = process.env.COOKIE_SECURE ?? 'false';
    // The Email channel is off by default; tests that need it stub availability + provider.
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

  it('returns default preferences and refuses to enable an unavailable channel', async () => {
    const user = await registerUser();
    await request(server()).get(`${API}/email-digests/preferences`).expect(401);

    const res = await request(server())
      .get(`${API}/email-digests/preferences`)
      .set(auth(user))
      .expect(200);
    expect(res.body).toEqual({
      enabled: false,
      available: false,
      frequency: 'MONTHLY',
      sendTime: '08:00',
      timezone: 'Asia/Ho_Chi_Minh',
      recipientEmail: user.email,
      nextSendAt: null,
    });

    const refused = await request(server())
      .patch(`${API}/email-digests/preferences`)
      .set(auth(user))
      .send({ enabled: true })
      .expect(422);
    expect(refused.body.error.code).toBe('NOTIFICATION_CHANNEL_UNAVAILABLE');

    const saved = await request(server())
      .patch(`${API}/email-digests/preferences`)
      .set(auth(user))
      .send({ frequency: 'WEEKLY', sendTime: '07:30' })
      .expect(200);
    expect(saved.body).toMatchObject({ enabled: false, frequency: 'WEEKLY', sendTime: '07:30' });

    for (const body of [{ sendTime: '25:00' }, { frequency: 'DAILY' }, { recipient: 'x@y.z' }]) {
      const invalid = await request(server())
        .patch(`${API}/email-digests/preferences`)
        .set(auth(user))
        .send(body)
        .expect(422);
      expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('previews the last complete period with generic copy', async () => {
    const user = await registerUser();
    const monthly = await request(server())
      .get(`${API}/email-digests/preview`)
      .set(auth(user))
      .expect(200);
    expect(monthly.body.subject).toMatch(
      /^FinMate: Báo cáo tháng \d{1,2}\/\d{4} của bạn đã sẵn sàng$/,
    );
    expect(monthly.body.linkPath).toMatch(/^\/reports\?tab=monthly&year=\d{4}&month=\d{1,2}$/);
    expect(monthly.body.html).toContain('/email-digest/unsubscribe?token=');
    expect(`${monthly.body.text}${monthly.body.html}`).not.toContain(user.email);
    expect(`${monthly.body.text}${monthly.body.html}`).not.toContain('Minh Anh');

    const weekly = await request(server())
      .get(`${API}/email-digests/preview`)
      .query({ frequency: 'WEEKLY' })
      .set(auth(user))
      .expect(200);
    expect(weekly.body.periodLabel).toMatch(/^tuần /);
    expect(weekly.body.linkPath).toMatch(/^\/transactions\?period=custom&from=/);

    await request(server())
      .get(`${API}/email-digests/preview`)
      .query({ frequency: 'DAILY' })
      .set(auth(user))
      .expect(422);
  });

  it('unsubscribes with a valid token only, logged out and idempotently', async () => {
    const user = await registerUser();
    await enableDigestDirectly(user.userId);
    const token = signUnsubscribeToken(user.userId, process.env.JWT_ACCESS_SECRET!);

    // A GET (e.g. a link scanner) never unsubscribes.
    await request(server()).get(`${API}/email-digests/unsubscribe`).query({ token }).expect(404);

    for (const body of [
      { token: 'not-a-token' },
      { token: `${token}x` },
      {},
      { token, extra: 1 },
    ]) {
      const res = await request(server())
        .post(`${API}/email-digests/unsubscribe`)
        .send(body)
        .expect(422);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
    let prefs = await prisma.notificationPreference.findUnique({ where: { userId: user.userId } });
    expect(prefs?.emailDigestEnabled).toBe(true);

    for (let i = 0; i < 2; i += 1) {
      const res = await request(server())
        .post(`${API}/email-digests/unsubscribe`)
        .send({ token })
        .expect(200);
      expect(res.body).toEqual({ unsubscribed: true });
    }
    prefs = await prisma.notificationPreference.findUnique({ where: { userId: user.userId } });
    expect(prefs?.emailDigestEnabled).toBe(false);
  });

  it('lists only the caller’s digest email deliveries', async () => {
    const owner = await registerUser();
    const stranger = await registerUser();
    for (const type of ['REPORT_DIGEST', 'SYSTEM'] as const) {
      await prisma.notification.create({
        data: {
          id: randomUUID(),
          userId: owner.userId,
          type,
          title: 'Báo cáo tháng 11/2026 đã sẵn sàng',
          body: 'Báo cáo tài chính của bạn đã sẵn sàng.',
          deliveries: {
            create: {
              id: randomUUID(),
              channel: 'EMAIL',
              status: 'SENT',
              attemptCount: 1,
              sentAt: new Date(),
            },
          },
        },
      });
    }

    const mine = await request(server())
      .get(`${API}/email-digests/deliveries`)
      .set(auth(owner))
      .expect(200);
    expect(mine.body.data).toHaveLength(1);
    expect(mine.body.data[0]).toMatchObject({ channel: 'EMAIL', status: 'SENT' });
    expect(mine.body.meta).toMatchObject({ page: 1, total: 1, totalPages: 1 });

    const theirs = await request(server())
      .get(`${API}/email-digests/deliveries`)
      .set(auth(stranger))
      .expect(200);
    expect(theirs.body).toMatchObject({ data: [], meta: { total: 0 } });
  });

  it('rate-limits test sends to 5 per minute', async () => {
    const user = await registerUser();
    for (let i = 0; i < 5; i += 1) {
      const res = await request(server())
        .post(`${API}/email-digests/test`)
        .set(auth(user))
        .expect(422);
      expect(res.body.error.code).toBe('NOTIFICATION_CHANNEL_UNAVAILABLE');
    }
    const limited = await request(server())
      .post(`${API}/email-digests/test`)
      .set(auth(user))
      .expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });

  it('sends one digest per period through the engine when Email is available', async () => {
    const { NotificationEngineService } =
      await import('../src/modules/notifications/notification-engine.service');
    const { NotificationProvidersService } =
      await import('../src/modules/notifications/notification-providers.service');
    const { EmailDigestService } = await import('../src/modules/email-digest/email-digest.service');
    const engine = app.get(NotificationEngineService);
    const providers = app.get(NotificationProvidersService);
    const user = await registerUser();
    vi.spyOn(engine, 'getAvailability').mockReturnValue({
      webPush: false,
      email: true,
      zalo: false,
    });
    const sendEmail = vi.spyOn(providers, 'sendEmail').mockResolvedValue({ ok: true });
    try {
      await request(server())
        .patch(`${API}/email-digests/preferences`)
        .set(auth(user))
        .send({ enabled: true })
        .expect(200);
      // Enabling starts a fresh window; clear it so November 2026 (due 1 Dec) is sendable.
      await prisma.notificationPreference.update({
        where: { userId: user.userId },
        data: { emailDigestSince: null },
      });

      const digests = app.get(EmailDigestService);
      const now = new Date('2026-12-15T05:00:00.000Z');
      await digests.runDueDigests(now);
      await digests.runDueDigests(new Date(now.getTime() + 15 * 60_000));

      const rows = await prisma.notification.findMany({
        where: { userId: user.userId, type: 'REPORT_DIGEST' },
        include: { deliveries: true },
      });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        dedupeKey: 'email_digest:MONTHLY:2026-11',
        linkPath: '/reports?tab=monthly&year=2026&month=11',
      });
      expect(rows[0]?.deliveries).toHaveLength(1);
      expect(rows[0]?.deliveries[0]).toMatchObject({ channel: 'EMAIL', status: 'SENT' });

      const sent = sendEmail.mock.calls.filter(([to]) => to === user.email);
      expect(sent).toHaveLength(1);
      const payload = sent[0]![1];
      expect(payload.subject).toBe('FinMate: Báo cáo tháng 11/2026 của bạn đã sẵn sàng');
      expect(payload.html).toContain('/email-digest/unsubscribe?token=');
      expect(payload.text).not.toMatch(/₫|VND/);

      const test = await request(server())
        .post(`${API}/email-digests/test`)
        .set(auth(user))
        .expect(200);
      expect(test.body.status).toBe('SENT');
      const ledger = await request(server())
        .get(`${API}/email-digests/deliveries`)
        .set(auth(user))
        .expect(200);
      expect(ledger.body.meta.total).toBe(2);
    } finally {
      vi.restoreAllMocks();
      await prisma.notificationPreference.updateMany({
        where: { userId: user.userId },
        data: { emailDigestEnabled: false },
      });
    }
  });
});
