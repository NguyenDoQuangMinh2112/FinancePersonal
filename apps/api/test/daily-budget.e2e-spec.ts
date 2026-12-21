import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { API_PREFIX, type CategoryDto } from '@finmate/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RateLimitService } from '../src/modules/auth/rate-limit.service';

const API = `/${API_PREFIX}`;

describe('Daily budget config (e2e)', () => {
  let app: INestApplication;
  let rateLimit: RateLimitService;

  const server = () => app.getHttpServer();

  function auth(token: string) {
    return { Authorization: `Bearer ${token}` };
  }

  async function registerUser(): Promise<{ token: string }> {
    rateLimit.reset();
    const email = `daily-budget.${Date.now()}.${Math.random().toString(36).slice(2)}@finmate.test`;
    const res = await request(server())
      .post(`${API}/auth/register`)
      .send({ email, password: 'Password123!', displayName: 'Minh Anh' })
      .expect(201);
    return { token: res.body.accessToken as string };
  }

  async function expenseCategoryId(token: string): Promise<string> {
    const res = await request(server())
      .get(`${API}/categories`)
      .query({ kind: 'EXPENSE' })
      .set(auth(token))
      .expect(200);
    return (res.body.data as CategoryDto[])[0]!.id;
  }

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_ACCESS_SECRET =
      process.env.JWT_ACCESS_SECRET ?? 'test-only-secret-finmate-0123456789abcdef';
    process.env.WEB_ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:8080';
    process.env.COOKIE_SECURE = process.env.COOKIE_SECURE ?? 'false';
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
  });

  afterAll(async () => {
    await app?.close();
  });

  it('returns an empty body before the user has configured one', async () => {
    const user = await registerUser();
    const res = await request(server())
      .get(`${API}/daily-budget-config`)
      .set(auth(user.token))
      .expect(200);
    // Nest sends no body at all for a controller returning `null`; the web
    // client (api-client.ts) already treats an empty body as `undefined`.
    expect(res.text).toBe('');
  });

  it('creates then updates the single per-user config, and rejects a foreign category id', async () => {
    const user = await registerUser();
    const categoryId = await expenseCategoryId(user.token);

    const created = await request(server())
      .patch(`${API}/daily-budget-config`)
      .set(auth(user.token))
      .send({
        enabled: true,
        totalAmount: '2000000',
        startDate: '2026-12-01',
        days: 30,
        includedCategoryIds: [categoryId],
      })
      .expect(200);
    expect(created.body).toMatchObject({
      enabled: true,
      totalAmount: '2000000.00',
      startDate: '2026-12-01',
      days: 30,
      includedCategoryIds: [categoryId],
    });

    const fetched = await request(server())
      .get(`${API}/daily-budget-config`)
      .set(auth(user.token))
      .expect(200);
    expect(fetched.body.totalAmount).toBe('2000000.00');

    const updated = await request(server())
      .patch(`${API}/daily-budget-config`)
      .set(auth(user.token))
      .send({
        enabled: false,
        totalAmount: '500000',
        startDate: '2026-12-01',
        days: 10,
        includedCategoryIds: [categoryId],
      })
      .expect(200);
    expect(updated.body).toMatchObject({ enabled: false, totalAmount: '500000.00', days: 10 });

    const other = await registerUser();
    const otherCategoryId = await expenseCategoryId(other.token);
    await request(server())
      .patch(`${API}/daily-budget-config`)
      .set(auth(user.token))
      .send({
        enabled: true,
        totalAmount: '100000',
        startDate: '2026-12-01',
        days: 5,
        includedCategoryIds: [otherCategoryId],
      })
      .expect(422);
  });

  it("never reads or writes another user's config", async () => {
    const owner = await registerUser();
    const ownerCategoryId = await expenseCategoryId(owner.token);
    await request(server())
      .patch(`${API}/daily-budget-config`)
      .set(auth(owner.token))
      .send({
        enabled: true,
        totalAmount: '1000000',
        startDate: '2026-12-01',
        days: 20,
        includedCategoryIds: [ownerCategoryId],
      })
      .expect(200);

    const stranger = await registerUser();
    const strangerRes = await request(server())
      .get(`${API}/daily-budget-config`)
      .set(auth(stranger.token))
      .expect(200);
    expect(strangerRes.text).toBe('');
  });
});
