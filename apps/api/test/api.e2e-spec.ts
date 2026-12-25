import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { API_PREFIX } from '@finmate/contracts';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RateLimitService } from '../src/modules/auth/rate-limit.service';

const API = `/${API_PREFIX}`;

interface TestUser {
  token: string;
  userId: string;
  email: string;
  refreshCookie: string;
}

describe('FinMate API vertical slice (e2e)', () => {
  let app: INestApplication;
  let rateLimit: RateLimitService;
  let uploadDir: string;
  let previousUploadDir: string | undefined;
  let counter = 0;

  const server = () => app.getHttpServer();

  function nextEmail(prefix = 'user'): string {
    counter += 1;
    return `${prefix}.${counter}.${Date.now()}@finmate.test`;
  }

  async function registerUser(prefix = 'user'): Promise<TestUser> {
    rateLimit.reset();
    const email = nextEmail(prefix);
    const res = await request(server())
      .post(`${API}/auth/register`)
      .send({ email, password: 'Password123!', displayName: 'Minh Anh' })
      .expect(201);
    const cookieHeader = res.headers['set-cookie'];
    const firstCookie = Array.isArray(cookieHeader) ? cookieHeader[0] : cookieHeader;
    return {
      token: res.body.accessToken as string,
      userId: res.body.user.id as string,
      email,
      refreshCookie: String(firstCookie).split(';')[0] ?? '',
    };
  }

  function auth(token: string) {
    return { Authorization: `Bearer ${token}` };
  }

  async function createAccount(
    user: TestUser,
    overrides: Record<string, unknown> = {},
  ): Promise<{ id: string; name: string }> {
    const res = await request(server())
      .post(`${API}/accounts`)
      .set(auth(user.token))
      .send({
        name: 'Vietcombank',
        type: 'BANK',
        openingBalance: '1000000',
        ...overrides,
      })
      .expect(201);
    return res.body;
  }

  async function createCategory(
    user: TestUser,
    name: string,
    kind: 'INCOME' | 'EXPENSE' = 'EXPENSE',
  ): Promise<{ id: string; name: string }> {
    const res = await request(server())
      .post(`${API}/categories`)
      .set(auth(user.token))
      .send({ name, kind })
      .expect(201);
    return res.body;
  }

  async function defaultCategories(user: TestUser): Promise<Record<string, string>> {
    const res = await request(server()).get(`${API}/categories`).set(auth(user.token)).expect(200);
    const map: Record<string, string> = {};
    for (const category of res.body.data) map[category.name] = category.id;
    return map;
  }

  function createExpenseTransaction(
    user: TestUser,
    accountId: string,
    categoryId: string | undefined,
    amount: string,
    overrides: Record<string, unknown> = {},
  ) {
    return request(server())
      .post(`${API}/transactions`)
      .set(auth(user.token))
      .send({
        type: 'EXPENSE',
        amount,
        categoryId,
        transactionDate: '2026-12-03',
        accountId,
        description: 'Monthly groceries',
        ...overrides,
      });
  }

  beforeAll(async () => {
    uploadDir = await mkdtemp(path.join(tmpdir(), 'finmate-api-e2e-'));
    previousUploadDir = process.env.UPLOAD_DIR;
    process.env.UPLOAD_DIR = uploadDir;
    process.env.NODE_ENV = 'test';
    process.env.JWT_ACCESS_SECRET =
      process.env.JWT_ACCESS_SECRET ?? 'test-only-secret-finmate-0123456789abcdef';
    process.env.WEB_ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:8080';
    process.env.COOKIE_SECURE = process.env.COOKIE_SECURE ?? 'false';
    // Pin the access-token lifetime so `expiresIn` assertions stay deterministic
    // regardless of a developer's local `.env` tuning.
    process.env.ACCESS_TOKEN_TTL = '15m';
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

  beforeEach(() => {
    rateLimit.reset();
  });

  afterAll(async () => {
    await app?.close();
    if (previousUploadDir === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = previousUploadDir;
    if (uploadDir) await rm(uploadDir, { recursive: true, force: true });
  });

  // ---------------------------------------------------------------------------
  // Auth & profile
  // ---------------------------------------------------------------------------

  it('registers a user with 15 seeded categories, HttpOnly refresh cookie and working access token', async () => {
    const res = await request(server())
      .post(`${API}/auth/register`)
      .send({
        email: `  New.User.${Date.now()}@FinMate.Test `,
        password: 'Password123!',
        displayName: 'Minh Anh',
      })
      .expect(201);

    expect(res.body.user.email).toMatch(/^new\.user\.\d+@finmate\.test$/);
    expect(res.body.user.locale).toBe('vi');
    expect(res.body.user.timezone).toBe('Asia/Ho_Chi_Minh');
    expect(res.body.expiresIn).toBe(900);

    const cookies = res.headers['set-cookie'];
    const cookie = (Array.isArray(cookies) ? cookies : [cookies]).join(';');
    expect(cookie).toContain('finmate_rt=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/api/v1/auth');

    const me = await request(server())
      .get(`${API}/auth/me`)
      .set(auth(res.body.accessToken))
      .expect(200);
    expect(me.body.user.id).toBe(res.body.user.id);

    const categories = await request(server())
      .get(`${API}/categories`)
      .set(auth(res.body.accessToken))
      .expect(200);
    expect(categories.body.data).toHaveLength(15);
    expect(categories.body.data.filter((c: { kind: string }) => c.kind === 'INCOME')).toHaveLength(
      4,
    );
    expect(categories.body.data.filter((c: { kind: string }) => c.kind === 'EXPENSE')).toHaveLength(
      11,
    );
    expect(categories.body.data.every((c: { isSystem: boolean }) => c.isSystem)).toBe(true);

    const duplicate = await request(server())
      .post(`${API}/auth/register`)
      .send({
        email: res.body.user.email,
        password: 'Password123!',
        displayName: 'Other',
      })
      .expect(409);
    expect(duplicate.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('enforces auth, validation envelope, login, refresh rotation and reuse detection', async () => {
    const unauthenticated = await request(server()).get(`${API}/accounts`).expect(401);
    expect(unauthenticated.body.error.code).toBe('UNAUTHENTICATED');
    expect(typeof unauthenticated.body.error.requestId).toBe('string');

    const invalid = await request(server())
      .post(`${API}/auth/register`)
      .send({ email: 'not-an-email', password: 'short', displayName: '' })
      .expect(422);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(invalid.body.error.details.issues)).toBe(true);

    const user = await registerUser('auth');
    const wrong = await request(server())
      .post(`${API}/auth/login`)
      .send({ email: user.email, password: 'WrongPassword!' })
      .expect(401);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');

    const login = await request(server())
      .post(`${API}/auth/login`)
      .send({ email: user.email.toUpperCase(), password: 'Password123!' })
      .expect(200);
    const loginCookie = String(login.headers['set-cookie']).split(';')[0] ?? '';
    expect(loginCookie).toContain('finmate_rt=');

    const refreshed = await request(server())
      .post(`${API}/auth/refresh`)
      .set('Cookie', loginCookie)
      .expect(200);
    const nextCookie = String(refreshed.headers['set-cookie']).split(';')[0] ?? '';
    expect(nextCookie).toContain('finmate_rt=');
    expect(nextCookie).not.toBe(loginCookie);
    expect(refreshed.body.accessToken).toBeTruthy();

    const reuse = await request(server())
      .post(`${API}/auth/refresh`)
      .set('Cookie', loginCookie)
      .expect(401);
    expect(reuse.body.error.code).toBe('REFRESH_TOKEN_INVALID');

    const afterRevoke = await request(server())
      .post(`${API}/auth/refresh`)
      .set('Cookie', nextCookie)
      .expect(401);
    expect(afterRevoke.body.error.code).toBe('REFRESH_TOKEN_INVALID');

    const profile = await request(server())
      .patch(`${API}/users/me`)
      .set(auth(login.body.accessToken))
      .send({ displayName: 'Minh Anh 2', locale: 'en' })
      .expect(200);
    expect(profile.body.user.displayName).toBe('Minh Anh 2');
    expect(profile.body.user.locale).toBe('en');
    expect(profile.body.user.appearance).toEqual({ mode: 'system', accent: 'blue' });

    const appearance = { mode: 'dark', accent: 'teal' };
    await request(server())
      .patch(`${API}/users/me`)
      .set(auth(login.body.accessToken))
      .send({ appearance })
      .expect(200);
    await request(server())
      .patch(`${API}/users/me`)
      .set(auth(login.body.accessToken))
      .send({ appearance: { mode: 'dark', accent: '#ff0000' } })
      .expect(422);
    const signedInAgain = await request(server())
      .post(`${API}/auth/login`)
      .send({ email: user.email, password: 'Password123!' })
      .expect(200);
    expect(signedInAgain.body.user.appearance).toEqual(appearance);
    expect(signedInAgain.body.user.displayName).toBe('Minh Anh 2');
    const neighbour = await registerUser('auth-neighbour');
    const neighbourProfile = await request(server())
      .get(`${API}/auth/me`)
      .set(auth(neighbour.token))
      .expect(200);
    expect(neighbourProfile.body.user.appearance).toEqual({ mode: 'system', accent: 'blue' });

    const logout = await request(server())
      .post(`${API}/auth/logout`)
      .set(auth(login.body.accessToken))
      .expect(204);
    expect(String(logout.headers['set-cookie'])).toContain('Max-Age=0');
  });

  // ---------------------------------------------------------------------------
  // Categories & accounts
  // ---------------------------------------------------------------------------

  it('manages categories with case-insensitive uniqueness and system protection', async () => {
    const user = await registerUser('cat');
    const other = await registerUser('cat-other');
    const created = await createCategory(user, 'Pets');
    expect(created.name).toBe('Pets');

    const duplicate = await request(server())
      .post(`${API}/categories`)
      .set(auth(user.token))
      .send({ name: 'pets', kind: 'EXPENSE' })
      .expect(409);
    expect(duplicate.body.error.code).toBe('CATEGORY_NAME_TAKEN');

    const sameNameOtherKind = await request(server())
      .post(`${API}/categories`)
      .set(auth(user.token))
      .send({ name: 'Pets', kind: 'INCOME' })
      .expect(201);
    expect(sameNameOtherKind.body.kind).toBe('INCOME');

    const patched = await request(server())
      .patch(`${API}/categories/${created.id}`)
      .set(auth(user.token))
      .send({ icon: 'paw-print', color: '#22C55E', isArchived: true })
      .expect(200);
    expect(patched.body.isArchived).toBe(true);

    const defaults = await request(server())
      .get(`${API}/categories`)
      .set(auth(user.token))
      .expect(200);
    const food = defaults.body.data.find((c: { name: string }) => c.name === 'Food');
    expect(food).toBeTruthy();

    const deleteSystem = await request(server())
      .delete(`${API}/categories/${food.id}`)
      .set(auth(user.token))
      .expect(422);
    expect(deleteSystem.body.error.code).toBe('CATEGORY_SYSTEM_PROTECTED');

    await request(server())
      .delete(`${API}/categories/${created.id}`)
      .set(auth(other.token))
      .expect(404);
    await request(server())
      .patch(`${API}/categories/${created.id}`)
      .set(auth(other.token))
      .send({ name: 'Hijacked' })
      .expect(404);

    await request(server())
      .delete(`${API}/categories/${created.id}`)
      .set(auth(user.token))
      .expect(204);
  });

  it('tracks account balances from income, expenses and refunds; blocks deleting used accounts', async () => {
    const user = await registerUser('acct');
    const other = await registerUser('acct-other');
    const categories = await defaultCategories(user);

    const unsupported = await request(server())
      .post(`${API}/accounts`)
      .set(auth(user.token))
      .send({ name: 'USD', type: 'CASH', openingBalance: '100', currency: 'USD' })
      .expect(422);
    expect(unsupported.body.error.code).toBe('UNSUPPORTED_CURRENCY');

    const account = await createAccount(user, {
      name: 'Cash',
      type: 'CASH',
      openingBalance: '1000000',
    });

    const income = await request(server())
      .post(`${API}/transactions`)
      .set(auth(user.token))
      .send({
        type: 'INCOME',
        amount: '500000',
        categoryId: categories.Salary,
        transactionDate: '2026-12-01',
        accountId: account.id,
        description: 'December salary',
      })
      .expect(201);
    expect(income.body.warnings).toBeUndefined();

    const expense = await createExpenseTransaction(
      user,
      account.id,
      categories.Food,
      '200000',
    ).expect(201);

    const refund = await request(server())
      .post(`${API}/transactions/${expense.body.id}/refunds`)
      .set(auth(user.token))
      .send({ amount: '50000', transactionDate: '2026-12-05' })
      .expect(201);
    expect(refund.body.refund.description).toBe('Refund: Monthly groceries');
    expect(refund.body.refund.category.id).toBe(categories.Food);
    expect(refund.body.original.refundedAmount).toBe('50000.00');
    expect(refund.body.original.remainingRefundable).toBe('150000.00');

    const list = await request(server()).get(`${API}/accounts`).set(auth(user.token)).expect(200);
    expect(list.body.data[0].balance).toBe('1350000.00');
    expect(list.body.summary.totalBalance).toBe('1350000.00');
    expect(list.body.summary.liquidBalance).toBe('1350000.00');

    const detail = await request(server())
      .get(`${API}/accounts/${account.id}`)
      .set(auth(user.token))
      .expect(200);
    expect(detail.body.composition).toMatchObject({
      openingBalance: '1000000.00',
      income: '500000.00',
      expenses: '200000.00',
      refunds: '50000.00',
      currentBalance: '1350000.00',
    });
    expect(detail.body.activityCount).toBe(3);

    const activity = await request(server())
      .get(`${API}/accounts/${account.id}/activity`)
      .set(auth(user.token))
      .expect(200);
    expect(activity.body.data).toHaveLength(3);
    expect(activity.body.data.at(-1).runningBalance).toBe('1350000.00');

    await request(server()).get(`${API}/accounts/${account.id}`).set(auth(other.token)).expect(404);

    const deleteUsed = await request(server())
      .delete(`${API}/accounts/${account.id}`)
      .set(auth(user.token))
      .expect(409);
    expect(deleteUsed.body.error.code).toBe('ACCOUNT_HAS_ACTIVITY');

    const unused = await createAccount(user, {
      name: 'Empty wallet',
      type: 'E_WALLET',
      openingBalance: '0',
    });
    await request(server())
      .delete(`${API}/accounts/${unused.id}`)
      .set(auth(user.token))
      .expect(204);
  });

  it('moves money between accounts with a transfer, then edits and deletes it', async () => {
    const user = await registerUser('transfer');
    const other = await registerUser('transfer-other');
    const bank = await createAccount(user, { openingBalance: '1000000' });
    const wallet = await createAccount(user, {
      name: 'MoMo',
      type: 'E_WALLET',
      openingBalance: '0',
    });
    const foreign = await createAccount(other);
    const balances = async () => {
      const res = await request(server()).get(`${API}/accounts`).set(auth(user.token)).expect(200);
      const byId = new Map(
        (res.body.data as Array<{ id: string; balance: string }>).map((account) => [
          account.id,
          account.balance,
        ]),
      );
      return [byId.get(bank.id), byId.get(wallet.id)];
    };
    const send = (toAccountId: string) =>
      request(server()).post(`${API}/transfers`).set(auth(user.token)).send({
        fromAccountId: bank.id,
        toAccountId,
        amount: '300000',
        transferDate: '2026-12-10',
      });

    const created = await send(wallet.id).expect(201);
    expect(created.body).toMatchObject({
      amount: '300000.00',
      fromAccount: { id: bank.id },
      toAccount: { id: wallet.id },
    });
    expect(await balances()).toEqual(['700000.00', '300000.00']);

    await send(bank.id).expect(422);
    await send(foreign.id).expect(422);
    const url = `${API}/transfers/${created.body.id}`;
    await request(server()).delete(url).set(auth(other.token)).expect(404);

    await request(server()).patch(url).set(auth(user.token)).send({ amount: '100000' }).expect(200);
    expect(await balances()).toEqual(['900000.00', '100000.00']);

    await request(server()).delete(url).set(auth(user.token)).expect(204);
    expect(await balances()).toEqual(['1000000.00', '0.00']);
  });

  // ---------------------------------------------------------------------------
  // Transactions & refunds
  // ---------------------------------------------------------------------------

  it('warns on negative balances, supports dryRun and validates category/account rules', async () => {
    const user = await registerUser('tx');
    const other = await registerUser('tx-other');
    const categories = await defaultCategories(user);

    const account = await createAccount(user, {
      name: 'Wallet',
      type: 'CASH',
      openingBalance: '100000',
    });
    const dry = await request(server())
      .post(`${API}/transactions?dryRun=true`)
      .set(auth(user.token))
      .send({
        type: 'EXPENSE',
        amount: '150000',
        categoryId: categories.Food,
        transactionDate: '2026-12-03',
        accountId: account.id,
        description: 'Big dinner',
      })
      .expect(200);
    expect(dry.body.valid).toBe(true);
    expect(dry.body.projectedAccountBalance).toBe('-50000.00');
    expect(dry.body.warnings[0].code).toBe('ACCOUNT_NEGATIVE');

    const empty = await request(server())
      .get(`${API}/transactions`)
      .set(auth(user.token))
      .expect(200);
    expect(empty.body.meta.total).toBe(0);

    const created = await createExpenseTransaction(
      user,
      account.id,
      categories.Food,
      '150000',
    ).expect(201);
    expect(created.body.warnings[0]).toMatchObject({
      code: 'ACCOUNT_NEGATIVE',
      projectedBalance: '-50000.00',
    });

    const mismatch = await request(server())
      .post(`${API}/transactions`)
      .set(auth(user.token))
      .send({
        type: 'INCOME',
        amount: '100000',
        categoryId: categories.Food,
        transactionDate: '2026-12-03',
        accountId: account.id,
        description: 'Wrong category kind',
      })
      .expect(422);
    expect(mismatch.body.error.code).toBe('CATEGORY_KIND_MISMATCH');

    await request(server())
      .patch(`${API}/accounts/${account.id}`)
      .set(auth(user.token))
      .send({ isArchived: true })
      .expect(200);
    const archived = await createExpenseTransaction(
      user,
      account.id,
      categories.Food,
      '100000',
    ).expect(422);
    expect(archived.body.error.code).toBe('ACCOUNT_ARCHIVED');

    const foreignAccount = await createAccount(other, {
      name: 'Other cash',
      type: 'CASH',
      openingBalance: '0',
    });
    const foreign = await createExpenseTransaction(
      user,
      foreignAccount.id,
      categories.Food,
      '100000',
    ).expect(422);
    expect(foreign.body.error.code).toBe('VALIDATION_ERROR');

    const filtered = await request(server())
      .get(`${API}/transactions?search=big%20dinner&sort=amount_desc`)
      .set(auth(user.token))
      .expect(200);
    expect(filtered.body.meta.total).toBe(0);
    const searched = await request(server())
      .get(`${API}/transactions?search=groceries`)
      .set(auth(user.token))
      .expect(200);
    expect(searched.body.meta.total).toBe(1);
    expect(searched.body.data[0].account.name).toBe('Wallet');

    const foreignDetail = await request(server())
      .get(`${API}/transactions/${created.body.id}`)
      .set(auth(other.token))
      .expect(404);
    expect(foreignDetail.body.error.code).toBe('NOT_FOUND');
  });

  it('enforces refund caps, immutable accounting fields and delete guards', async () => {
    const user = await registerUser('refund');
    const categories = await defaultCategories(user);
    const account = await createAccount(user, {
      name: 'Bank',
      type: 'BANK',
      openingBalance: '5000000',
    });

    const expense = await createExpenseTransaction(
      user,
      account.id,
      categories.Food,
      '1000000',
    ).expect(201);
    const income = await request(server())
      .post(`${API}/transactions`)
      .set(auth(user.token))
      .send({
        type: 'INCOME',
        amount: '500000',
        categoryId: categories.Salary,
        transactionDate: '2026-12-01',
        accountId: account.id,
        description: 'Bonus',
      })
      .expect(201);

    const refundIncome = await request(server())
      .post(`${API}/transactions/${income.body.id}/refunds`)
      .set(auth(user.token))
      .send({ amount: '100000', transactionDate: '2026-12-02' })
      .expect(422);
    expect(refundIncome.body.error.code).toBe('REFUND_ORIGINAL_INVALID');

    const refundExceeds = await request(server())
      .post(`${API}/transactions/${expense.body.id}/refunds`)
      .set(auth(user.token))
      .send({ amount: '1000001', transactionDate: '2026-12-05' })
      .expect(422);
    expect(refundExceeds.body.error.code).toBe('REFUND_EXCEEDS_ORIGINAL');
    expect(refundExceeds.body.error.details.remainingRefundable).toBe('1000000.00');

    const refund = await request(server())
      .post(`${API}/transactions/${expense.body.id}/refunds`)
      .set(auth(user.token))
      .send({ amount: '300000', transactionDate: '2026-12-05', description: 'Partial refund' })
      .expect(201);

    const detail = await request(server())
      .get(`${API}/transactions/${expense.body.id}`)
      .set(auth(user.token))
      .expect(200);
    expect(detail.body.refundedAmount).toBe('300000.00');
    expect(detail.body.remainingRefundable).toBe('700000.00');
    expect(detail.body.refunds).toHaveLength(1);
    expect(detail.body.refunds[0].description).toBe('Partial refund');

    const refundDetail = await request(server())
      .get(`${API}/transactions/${refund.body.refund.id}`)
      .set(auth(user.token))
      .expect(200);
    expect(refundDetail.body.type).toBe('REFUND');
    expect(refundDetail.body.links.originalTransaction).toMatchObject({
      id: expense.body.id,
      description: 'Monthly groceries',
    });

    const changeCategory = await request(server())
      .patch(`${API}/transactions/${expense.body.id}`)
      .set(auth(user.token))
      .send({ categoryId: categories.Travel })
      .expect(409);
    expect(changeCategory.body.error.code).toBe('EXPENSE_HAS_REFUNDS');

    const lowerAmount = await request(server())
      .patch(`${API}/transactions/${expense.body.id}`)
      .set(auth(user.token))
      .send({ amount: '200000' })
      .expect(409);
    expect(lowerAmount.body.error.code).toBe('EXPENSE_HAS_REFUNDS');
    expect(lowerAmount.body.error.details.refundedAmount).toBe('300000.00');

    const edited = await request(server())
      .patch(`${API}/transactions/${expense.body.id}`)
      .set(auth(user.token))
      .send({ amount: '1200000', description: 'Updated groceries', notes: 'Receipt kept' })
      .expect(200);
    expect(edited.body.amount).toBe('1200000.00');
    expect(edited.body.notes).toBe('Receipt kept');

    const immutableType = await request(server())
      .patch(`${API}/transactions/${expense.body.id}`)
      .set(auth(user.token))
      .send({ type: 'INCOME', accountId: account.id })
      .expect(422);
    expect(immutableType.body.error.code).toBe('VALIDATION_ERROR');

    const deleteBlocked = await request(server())
      .delete(`${API}/transactions/${expense.body.id}`)
      .set(auth(user.token))
      .expect(409);
    expect(deleteBlocked.body.error.code).toBe('EXPENSE_HAS_REFUNDS');

    await request(server())
      .delete(`${API}/transactions/${refund.body.refund.id}`)
      .set(auth(user.token))
      .expect(204);
    await request(server())
      .delete(`${API}/transactions/${expense.body.id}`)
      .set(auth(user.token))
      .expect(204);
    await request(server())
      .get(`${API}/transactions/${expense.body.id}`)
      .set(auth(user.token))
      .expect(404);
  });

  // ---------------------------------------------------------------------------
  // Events, cost lines, schedule & checklist
  // ---------------------------------------------------------------------------

  it('builds event costs from cost lines, links transactions and tracks totals/timeline/checklist', async () => {
    const user = await registerUser('event');
    const other = await registerUser('event-other');
    const categories = await defaultCategories(user);
    const account = await createAccount(user, { openingBalance: '5000000' });

    const createRes = await request(server())
      .post(`${API}/events`)
      .set(auth(user.token))
      .send({
        title: 'Da Lat Trip',
        location: 'Da Lat',
        category: 'TRAVEL',
        startAt: '2027-01-15T00:00:00.000Z',
        endAt: '2027-01-17T10:00:00.000Z',
        allDay: true,
        reminderMinutesBefore: 1440,
        costLines: [
          { title: 'Accommodation', categoryId: categories.Travel, plannedAmount: '2000000' },
          { title: 'Food', categoryId: categories.Food, plannedAmount: '1000000' },
        ],
      })
      .expect(201);

    const event = createRes.body;
    expect(event.costLines).toHaveLength(2);
    expect(event.estimatedCost).toBe('3000000.00');
    expect(event.actualCost).toBe('0.00');
    expect(event.totals).toEqual({
      estimatedCost: '3000000.00',
      actualCost: '0.00',
      variance: '3000000.00',
      utilizationPercent: '0.0',
    });
    expect(event.reminderMinutesBefore).toBe(1440);

    const line = event.costLines[0];
    const createdTx = await request(server())
      .post(`${API}/event-expenses/${line.id}/create-transaction`)
      .set(auth(user.token))
      .send({
        amount: '1800000',
        accountId: account.id,
        transactionDate: '2026-12-10',
      })
      .expect(201);
    expect(createdTx.body.expenseLine.transaction.id).toBe(createdTx.body.transaction.id);
    expect(createdTx.body.expenseLine.actualAmount).toBe('1800000.00');
    expect(createdTx.body.expenseLine.variance).toBe('200000.00');
    expect(createdTx.body.transaction.category.id).toBe(categories.Travel);
    expect(createdTx.body.transaction.description).toBe('Accommodation');

    const refetched = await request(server())
      .get(`${API}/events/${event.id}`)
      .set(auth(user.token))
      .expect(200);
    expect(refetched.body.actualCost).toBe('1800000.00');
    expect(refetched.body.totals.variance).toBe('1200000.00');
    expect(refetched.body.totals.utilizationPercent).toBe('60.0');

    // Link an existing expense to the second line, guard duplicate links, unlink and delete.
    const secondLine = refetched.body.costLines[1];
    const secondTx = await createExpenseTransaction(user, account.id, categories.Food, '500000', {
      description: 'Street food',
    }).expect(201);
    const linked = await request(server())
      .post(`${API}/event-expenses/${secondLine.id}/link-transaction`)
      .set(auth(user.token))
      .send({ transactionId: secondTx.body.id })
      .expect(200);
    expect(linked.body.actualAmount).toBe('500000.00');
    expect(linked.body.transaction.id).toBe(secondTx.body.id);

    const duplicateLink = await request(server())
      .post(`${API}/event-expenses/${secondLine.id}/link-transaction`)
      .set(auth(user.token))
      .send({ transactionId: secondTx.body.id })
      .expect(409);
    expect(duplicateLink.body.error.code).toBe('TRANSACTION_ALREADY_LINKED');

    const otherLine = await request(server())
      .post(`${API}/events/${event.id}/expenses`)
      .set(auth(user.token))
      .send({ title: 'Transport', plannedAmount: '300000' })
      .expect(201);
    const linkAcross = await request(server())
      .post(`${API}/event-expenses/${otherLine.body.id}/link-transaction`)
      .set(auth(user.token))
      .send({ transactionId: secondTx.body.id })
      .expect(409);
    expect(linkAcross.body.error.code).toBe('TRANSACTION_ALREADY_LINKED');

    const linkedTxDelete = await request(server())
      .delete(`${API}/transactions/${secondTx.body.id}`)
      .set(auth(user.token))
      .expect(409);
    expect(linkedTxDelete.body.error.code).toBe('TRANSACTION_LINKED');

    const linkedLineDelete = await request(server())
      .delete(`${API}/event-expenses/${secondLine.id}`)
      .set(auth(user.token))
      .expect(409);
    expect(linkedLineDelete.body.error.code).toBe('EVENT_EXPENSE_LINKED');

    const unlinked = await request(server())
      .delete(`${API}/event-expenses/${secondLine.id}/link`)
      .set(auth(user.token))
      .expect(200);
    expect(unlinked.body.transaction).toBeNull();
    expect(unlinked.body.actualAmount).toBe('0.00');

    await request(server())
      .delete(`${API}/event-expenses/${secondLine.id}`)
      .set(auth(user.token))
      .expect(204);

    // Schedule and checklist items.
    const schedule = await request(server())
      .post(`${API}/events/${event.id}/schedule`)
      .set(auth(user.token))
      .send({
        title: 'Check in',
        startAt: '2027-01-15T06:00:00.000Z',
        location: 'Hotel',
      })
      .expect(201);
    const scheduleBad = await request(server())
      .patch(`${API}/event-schedule/${schedule.body.id}`)
      .set(auth(user.token))
      .send({ endAt: '2027-01-15T05:00:00.000Z' })
      .expect(422);
    expect(scheduleBad.body.error.code).toBe('VALIDATION_ERROR');

    const checklist = await request(server())
      .post(`${API}/events/${event.id}/checklist`)
      .set(auth(user.token))
      .send({ title: 'Book hotel', dueDate: '2027-01-01' })
      .expect(201);
    expect(checklist.body.isDone).toBe(false);
    const checked = await request(server())
      .patch(`${API}/event-checklist/${checklist.body.id}`)
      .set(auth(user.token))
      .send({ isDone: true })
      .expect(200);
    expect(checked.body.isDone).toBe(true);

    const finalEvent = await request(server())
      .get(`${API}/events/${event.id}`)
      .set(auth(user.token))
      .expect(200);
    expect(finalEvent.body.scheduleItems).toHaveLength(1);
    expect(finalEvent.body.checklist).toEqual({ done: 1, total: 1 });
    expect(finalEvent.body.totals.actualCost).toBe('1800000.00');

    // Invalid time ordering and estimatedBudget alternative.
    const invalidCreate = await request(server())
      .post(`${API}/events`)
      .set(auth(user.token))
      .send({
        title: 'Backwards',
        startAt: '2027-01-15T10:00:00.000Z',
        endAt: '2027-01-15T09:00:00.000Z',
      })
      .expect(422);
    expect(invalidCreate.body.error.code).toBe('EVENT_TIME_INVALID');

    const invalidUpdate = await request(server())
      .patch(`${API}/events/${event.id}`)
      .set(auth(user.token))
      .send({ startAt: '2027-01-18T00:00:00.000Z' })
      .expect(422);
    expect(invalidUpdate.body.error.code).toBe('EVENT_TIME_INVALID');

    const budgetEvent = await request(server())
      .post(`${API}/events`)
      .set(auth(user.token))
      .send({
        title: 'Birthday',
        startAt: '2027-02-01T00:00:00.000Z',
        endAt: '2027-02-02T00:00:00.000Z',
        estimatedBudget: '750000',
      })
      .expect(201);
    expect(budgetEvent.body.costLines).toHaveLength(1);
    expect(budgetEvent.body.costLines[0]).toMatchObject({
      title: 'General',
      plannedAmount: '750000.00',
    });

    const range = await request(server())
      .get(`${API}/events?from=2027-01-01T00:00:00.000Z&to=2027-02-15T00:00:00.000Z`)
      .set(auth(user.token))
      .expect(200);
    expect(range.body.data.map((e: { title: string }) => e.title)).toEqual([
      'Da Lat Trip',
      'Birthday',
    ]);
    expect(range.body.data[0].checklist).toEqual({ done: 1, total: 1 });
    expect(range.body.data[0].estimatedCost).toBe('2300000.00');
    expect(range.body.data[0].actualCost).toBe('1800000.00');

    // Cross-user isolation
    await request(server()).get(`${API}/events/${event.id}`).set(auth(other.token)).expect(404);
    await request(server())
      .patch(`${API}/events/${event.id}`)
      .set(auth(other.token))
      .send({ title: 'Hijack' })
      .expect(404);
    await request(server()).delete(`${API}/events/${event.id}`).set(auth(other.token)).expect(404);

    // Deleting a linked transaction is allowed after the event is deleted.
    await request(server()).delete(`${API}/events/${event.id}`).set(auth(user.token)).expect(204);
    await request(server()).get(`${API}/events/${event.id}`).set(auth(user.token)).expect(404);
    await request(server())
      .delete(`${API}/transactions/${createdTx.body.transaction.id}`)
      .set(auth(user.token))
      .expect(204);
  });

  // ---------------------------------------------------------------------------
  // Shopping planner
  // ---------------------------------------------------------------------------

  it('marks purchases atomically, links event cost lines and reverts cleanly', async () => {
    const user = await registerUser('shop');
    const other = await registerUser('shop-other');
    const categories = await defaultCategories(user);
    const account = await createAccount(user, { openingBalance: '5000000' });

    const eventRes = await request(server())
      .post(`${API}/events`)
      .set(auth(user.token))
      .send({
        title: 'Da Lat Trip',
        category: 'TRAVEL',
        startAt: '2027-03-20T00:00:00.000Z',
        endAt: '2027-03-22T00:00:00.000Z',
      })
      .expect(201);
    const eventId = eventRes.body.id as string;

    const itemRes = await request(server())
      .post(`${API}/shopping-items`)
      .set(auth(user.token))
      .send({
        name: 'Sunscreen',
        url: 'https://example.com/sunscreen',
        estimatedPrice: '200000',
        plannedPurchaseDate: '2027-03-12',
        priority: 'HIGH',
        eventId,
      })
      .expect(201);
    const item = itemRes.body;
    expect(item.status).toBe('PLANNED');
    expect(item.event).toEqual({ id: eventId, title: 'Da Lat Trip' });
    expect(item.estimatedPrice).toBe('200000.00');

    const purchased = await request(server())
      .post(`${API}/shopping-items/${item.id}/mark-purchased`)
      .set(auth(user.token))
      .send({
        actualPrice: '185000',
        accountId: account.id,
        categoryId: categories.Shopping,
        purchaseDate: '2026-12-05',
      })
      .expect(200);
    expect(purchased.body.item.status).toBe('PURCHASED');
    expect(purchased.body.item.actualPrice).toBe('185000.00');
    expect(purchased.body.item.transactionId).toBe(purchased.body.transaction.id);
    expect(purchased.body.item.purchasedAt).toBeTruthy();
    expect(purchased.body.transaction).toMatchObject({
      type: 'EXPENSE',
      amount: '185000.00',
      description: 'Sunscreen',
      transactionDate: '2026-12-05',
    });
    expect(purchased.body.transaction.links.shoppingItem).toEqual({
      id: item.id,
      name: 'Sunscreen',
    });
    expect(purchased.body.transaction.links.event).toMatchObject({ id: eventId });

    const eventAfter = await request(server())
      .get(`${API}/events/${eventId}`)
      .set(auth(user.token))
      .expect(200);
    expect(eventAfter.body.costLines).toHaveLength(1);
    expect(eventAfter.body.costLines[0]).toMatchObject({
      title: 'Sunscreen',
      plannedAmount: '200000.00',
      actualAmount: '185000.00',
      variance: '15000.00',
    });
    expect(eventAfter.body.costLines[0].transaction.id).toBe(purchased.body.transaction.id);
    expect(eventAfter.body.shoppingCount).toBe(1);

    const markAgain = await request(server())
      .post(`${API}/shopping-items/${item.id}/mark-purchased`)
      .set(auth(user.token))
      .send({
        actualPrice: '190000',
        accountId: account.id,
        categoryId: categories.Shopping,
        purchaseDate: '2026-12-06',
      })
      .expect(409);
    expect(markAgain.body.error.code).toBe('SHOPPING_ITEM_ALREADY_PURCHASED');

    const deletePurchased = await request(server())
      .delete(`${API}/shopping-items/${item.id}`)
      .set(auth(user.token))
      .expect(409);
    expect(deletePurchased.body.error.code).toBe('SHOPPING_ITEM_ALREADY_PURCHASED');

    // Editing actual price above refunds updates the linked transaction.
    const updatedPrice = await request(server())
      .patch(`${API}/shopping-items/${item.id}`)
      .set(auth(user.token))
      .send({ actualPrice: '195000' })
      .expect(200);
    expect(updatedPrice.body.actualPrice).toBe('195000.00');
    const txAfterEdit = await request(server())
      .get(`${API}/transactions/${purchased.body.transaction.id}`)
      .set(auth(user.token))
      .expect(200);
    expect(txAfterEdit.body.amount).toBe('195000.00');

    // Revert removes the event line and soft-deletes the expense.
    const reverted = await request(server())
      .post(`${API}/shopping-items/${item.id}/revert-purchase`)
      .set(auth(user.token))
      .expect(200);
    expect(reverted.body.item).toMatchObject({
      status: 'PLANNED',
      actualPrice: null,
      transactionId: null,
      purchasedAt: null,
    });
    await request(server())
      .get(`${API}/transactions/${purchased.body.transaction.id}`)
      .set(auth(user.token))
      .expect(404);
    const eventAfterRevert = await request(server())
      .get(`${API}/events/${eventId}`)
      .set(auth(user.token))
      .expect(200);
    expect(eventAfterRevert.body.costLines).toHaveLength(0);
    expect(eventAfterRevert.body.actualCost).toBe('0.00');

    // Revert on a non-purchased item and purchase guards.
    const revertPlanned = await request(server())
      .post(`${API}/shopping-items/${item.id}/revert-purchase`)
      .set(auth(user.token))
      .expect(409);
    expect(revertPlanned.body.error.code).toBe('SHOPPING_ITEM_NOT_PURCHASED');

    const cancelled = await request(server())
      .post(`${API}/shopping-items`)
      .set(auth(user.token))
      .send({ name: 'Old jacket', estimatedPrice: '300000' })
      .expect(201);
    await request(server())
      .patch(`${API}/shopping-items/${cancelled.body.id}`)
      .set(auth(user.token))
      .send({ status: 'CANCELLED' })
      .expect(200);
    const markCancelled = await request(server())
      .post(`${API}/shopping-items/${cancelled.body.id}/mark-purchased`)
      .set(auth(user.token))
      .send({
        actualPrice: '290000',
        accountId: account.id,
        categoryId: categories.Shopping,
        purchaseDate: '2026-12-07',
      })
      .expect(409);
    expect(markCancelled.body.error.code).toBe('SHOPPING_ITEM_NOT_PLANNED');

    // Refund guard on a purchased item.
    const repurchased = await request(server())
      .post(`${API}/shopping-items/${item.id}/mark-purchased`)
      .set(auth(user.token))
      .send({
        actualPrice: '200000',
        accountId: account.id,
        categoryId: categories.Shopping,
        purchaseDate: '2026-12-08',
      })
      .expect(200);
    const refund = await request(server())
      .post(`${API}/transactions/${repurchased.body.transaction.id}/refunds`)
      .set(auth(user.token))
      .send({ amount: '50000', transactionDate: '2026-12-09' })
      .expect(201);
    expect(refund.body.original.remainingRefundable).toBe('150000.00');

    const revertRefunded = await request(server())
      .post(`${API}/shopping-items/${item.id}/revert-purchase`)
      .set(auth(user.token))
      .expect(409);
    expect(revertRefunded.body.error.code).toBe('SHOPPING_ITEM_HAS_REFUNDS');

    const priceBelowRefunded = await request(server())
      .patch(`${API}/shopping-items/${item.id}`)
      .set(auth(user.token))
      .send({ actualPrice: '40000' })
      .expect(409);
    expect(priceBelowRefunded.body.error.code).toBe('EXPENSE_HAS_REFUNDS');
    expect(priceBelowRefunded.body.error.details.refundedAmount).toBe('50000.00');

    // Cross-user isolation and validation paths.
    const foreignItem = await request(server())
      .get(`${API}/shopping-items/${item.id}`)
      .set(auth(other.token))
      .expect(404);
    expect(foreignItem.body.error.code).toBe('NOT_FOUND');
    // Pick a valid UUID that is guaranteed different from the existing event
    // (replacing the last char with '0' collides when the UUID already ends in '0').
    const foreignEventId = `${eventId.slice(0, -1)}${eventId.endsWith('0') ? '1' : '0'}`;
    const badEvent = await request(server())
      .post(`${API}/shopping-items`)
      .set(auth(user.token))
      .send({ name: 'Ticket', eventId: foreignEventId })
      .expect(422);
    expect(badEvent.body.error.code).toBe('VALIDATION_ERROR');

    // Deleting an event detaches its planned shopping items.
    await request(server()).delete(`${API}/events/${eventId}`).set(auth(user.token)).expect(204);
    const detached = await request(server())
      .get(`${API}/shopping-items/${cancelled.body.id}`)
      .set(auth(user.token))
      .expect(200);
    expect(detached.body.event).toBeNull();
  });

  it('lists shopping items with filters, sorting and summary totals', async () => {
    const user = await registerUser('list');
    const categories = await defaultCategories(user);
    const account = await createAccount(user, { openingBalance: '1000000' });

    await request(server())
      .post(`${API}/shopping-items`)
      .set(auth(user.token))
      .send({
        name: 'Laptop',
        estimatedPrice: '2000000',
        plannedPurchaseDate: '2020-01-01',
        priority: 'HIGH',
      })
      .expect(201);
    await request(server())
      .post(`${API}/shopping-items`)
      .set(auth(user.token))
      .send({
        name: 'Mouse',
        estimatedPrice: '500000',
        plannedPurchaseDate: '2099-01-01',
        priority: 'LOW',
      })
      .expect(201);

    const planned = await request(server())
      .get(`${API}/shopping-items?status=PLANNED&sort=price_desc`)
      .set(auth(user.token))
      .expect(200);
    expect(planned.body.meta.total).toBe(2);
    expect(planned.body.data.map((i: { name: string }) => i.name)).toEqual(['Laptop', 'Mouse']);
    expect(planned.body.summary.plannedEstimatedTotal).toBe('2500000.00');
    expect(planned.body.summary.overdueCount).toBe(1);

    const search = await request(server())
      .get(`${API}/shopping-items?search=mouse&sort=priority_desc`)
      .set(auth(user.token))
      .expect(200);
    expect(search.body.meta.total).toBe(1);
    expect(search.body.data[0].name).toBe('Mouse');

    const created = await request(server())
      .post(`${API}/shopping-items`)
      .set(auth(user.token))
      .send({ name: 'Coffee', estimatedPrice: '120000' })
      .expect(201);
    const purchased = await request(server())
      .post(`${API}/shopping-items/${created.body.id}/mark-purchased`)
      .set(auth(user.token))
      .send({
        actualPrice: '110000',
        accountId: account.id,
        categoryId: categories.Food,
        purchaseDate: '2026-12-10',
      })
      .expect(200);
    expect(purchased.body.item.status).toBe('PURCHASED');

    const afterPurchase = await request(server())
      .get(`${API}/shopping-items`)
      .set(auth(user.token))
      .expect(200);
    expect(afterPurchase.body.meta.total).toBe(3);
    expect(afterPurchase.body.summary.purchasedActualThisMonth).toBe('110000.00');
    expect(afterPurchase.body.summary.plannedEstimatedTotal).toBe('2500000.00');

    await request(server())
      .delete(`${API}/shopping-items/${created.body.id}`)
      .set(auth(user.token))
      .expect(409);
  });
});
