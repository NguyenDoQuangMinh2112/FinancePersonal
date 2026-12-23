import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { API_PREFIX, type CategoryDto, type DashboardDto } from '@finmate/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RateLimitService } from '../src/modules/auth/rate-limit.service';

const API = `/${API_PREFIX}`;
const DAY_MS = 24 * 60 * 60 * 1000;

describe('Dashboard alerts (e2e)', () => {
  let app: INestApplication;
  let rateLimit: RateLimitService;

  const server = () => app.getHttpServer();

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

  it('words every alert in Vietnamese with local money, dates and times', async () => {
    rateLimit.reset();
    const email = `dashboard.${Date.now()}.${Math.random().toString(36).slice(2)}@finmate.test`;
    const registered = await request(server())
      .post(`${API}/auth/register`)
      .send({ email, password: 'Password123!', displayName: 'Minh Anh' })
      .expect(201);
    const auth = { Authorization: `Bearer ${registered.body.accessToken as string}` };

    const categories = await request(server())
      .get(`${API}/categories`)
      .query({ kind: 'EXPENSE' })
      .set(auth)
      .expect(200);
    const category = (categories.body.data as CategoryDto[])[0]!;
    const account = await request(server())
      .post(`${API}/accounts`)
      .set(auth)
      .send({ name: 'Ví tiền mặt', type: 'CASH', openingBalance: '100000' })
      .expect(201);

    const now = new Date();
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth() + 1;
    await request(server())
      .post(`${API}/budgets`)
      .set(auth)
      .send({ year, month, items: [{ categoryId: category.id, plannedAmount: '1000000' }] })
      .expect(201);
    await request(server())
      .post(`${API}/transactions`)
      .set(auth)
      .send({
        type: 'EXPENSE',
        amount: '1200000',
        categoryId: category.id,
        accountId: account.body.id as string,
        transactionDate: `${year}-${String(month).padStart(2, '0')}-01`,
        description: 'Đi chợ',
      })
      .expect(201);

    const eventStart = new Date(now.getTime() + 2 * DAY_MS);
    await request(server())
      .post(`${API}/events`)
      .set(auth)
      .send({
        title: 'Sinh nhật mẹ',
        category: 'BIRTHDAY',
        startAt: eventStart.toISOString(),
        endAt: new Date(eventStart.getTime() + 60 * 60 * 1000).toISOString(),
      })
      .expect(201);
    const yesterday = new Date(now.getTime() - DAY_MS).toISOString().slice(0, 10);
    await request(server())
      .post(`${API}/shopping-items`)
      .set(auth)
      .send({ name: 'Nồi cơm điện', estimatedPrice: '900000', plannedPurchaseDate: yesterday })
      .expect(201);

    const res = await request(server())
      .get(`${API}/dashboard`)
      .query({ year, month })
      .set(auth)
      .expect(200);
    const alerts = new Map(
      (res.body as DashboardDto).alerts.map((alert) => [alert.type, alert] as const),
    );

    expect(alerts.get('BUDGET_OVER')).toMatchObject({
      title: `${category.name} đã vượt ngân sách`,
      message: 'Đã chi 1.200.000đ trên 1.000.000đ kế hoạch.',
    });
    expect(alerts.get('NEGATIVE_ACCOUNT_BALANCE')).toMatchObject({
      title: 'Tài khoản Ví tiền mặt đang âm',
      message: 'Số dư hiện tại: -1.100.000đ.',
    });
    expect(alerts.get('EVENT_SOON')?.title).toBe('Sự kiện sắp diễn ra: Sinh nhật mẹ');
    // Local "HH:mm dd/MM/yyyy" in the user's timezone, never a raw ISO timestamp.
    expect(alerts.get('EVENT_SOON')?.message).toMatch(
      /^Bắt đầu lúc \d{2}:\d{2},? \d{2}\/\d{2}\/\d{4}\.$/,
    );
    const [y, m, d] = yesterday.split('-');
    expect(alerts.get('SHOPPING_OVERDUE')).toMatchObject({
      title: 'Món mua sắm đã quá ngày dự kiến',
      message: `Nồi cơm điện dự kiến mua ngày ${d}/${m}/${y}.`,
    });
  });
});
