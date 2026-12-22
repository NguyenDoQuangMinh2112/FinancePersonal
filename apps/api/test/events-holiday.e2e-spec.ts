import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { API_PREFIX } from '@finmate/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { todayInTimeZone } from '../src/common/date';
import type { RateLimitService } from '../src/modules/auth/rate-limit.service';
import { LlmGatewayService } from '../src/modules/ai/llm/llm-gateway.service';

const API = `/${API_PREFIX}`;

interface SseFrame {
  event: string;
  data: Record<string, unknown>;
}

function parseSseEvents(text: string): SseFrame[] {
  return text
    .split('\n\n')
    .map((frame) => frame.trim())
    .filter(Boolean)
    .map((frame) => {
      const lines = frame.split('\n');
      const eventLine = lines.find((line) => line.startsWith('event:'));
      const dataLine = lines.find((line) => line.startsWith('data:'));
      return {
        event: eventLine?.slice('event:'.length).trim() ?? '',
        data: JSON.parse(dataLine?.slice('data:'.length).trim() ?? 'null') as Record<
          string,
          unknown
        >,
      };
    });
}

function centsOf(money: string): bigint {
  const [whole, fraction = '00'] = money.split('.');
  return BigInt(whole ?? '0') * 100n + BigInt(fraction.padEnd(2, '0').slice(0, 2));
}

function moneyOf(cents: bigint): string {
  return `${cents / 100n}.${(cents % 100n).toString().padStart(2, '0')}`;
}

function expectedWeeklySaving(budget: string, daysUntil: number): string {
  const cents = centsOf(budget);
  if (cents <= 0n) return '0.00';
  const weeks = BigInt(Math.max(1, Math.ceil(Math.max(0, daysUntil) / 7)));
  return moneyOf((cents + weeks - 1n) / weeks);
}

interface HolidayItem {
  key: string;
  title: string;
  date: string;
  lunarLabel?: string;
  daysUntil: number;
  category: string;
  miloMood: string;
  defaultChecklist: string[];
  isAdded: boolean;
}

describe('Events holidays & AI planner (e2e)', () => {
  let app: INestApplication;
  let rateLimit: RateLimitService;
  let uploadDir: string;
  let previousUploadDir: string | undefined;
  let previousGroqKey: string | undefined;
  let previousGeminiKey: string | undefined;
  let previousOpenRouterKey: string | undefined;
  let previousOpenRouterAlias: string | undefined;
  let previousLlmProvider: string | undefined;
  let counter = 0;

  const server = () => app.getHttpServer();

  function auth(token: string) {
    return { Authorization: `Bearer ${token}` };
  }

  async function registerUser(): Promise<{ token: string; userId: string }> {
    rateLimit.reset();
    counter += 1;
    const email = `holiday.${counter}.${Date.now()}@finmate.test`;
    const res = await request(server())
      .post(`${API}/auth/register`)
      .send({ email, password: 'Password123!', displayName: 'Minh Anh' })
      .expect(201);
    return { token: res.body.accessToken as string, userId: res.body.user.id as string };
  }

  async function createCashAccount(token: string, openingBalance = '5000000'): Promise<void> {
    await request(server())
      .post(`${API}/accounts`)
      .set(auth(token))
      .send({ name: 'Ví tiền mặt', type: 'CASH', openingBalance })
      .expect(201);
  }

  async function getHolidays(token: string, query = ''): Promise<HolidayItem[]> {
    const res = await request(server())
      .get(`${API}/events/upcoming-holidays${query}`)
      .set(auth(token))
      .expect(200);
    expect(res.body.data).toBeInstanceOf(Array);
    return res.body.data as HolidayItem[];
  }

  async function streamChat(token: string, message: string): Promise<SseFrame[]> {
    const res = await request(server())
      .post(`${API}/ai/chat/stream`)
      .set(auth(token))
      .send({ message })
      .expect(200);
    return parseSseEvents(res.text);
  }

  beforeAll(async () => {
    uploadDir = await mkdtemp(path.join(tmpdir(), 'finmate-holiday-e2e-'));
    previousUploadDir = process.env.UPLOAD_DIR;
    process.env.UPLOAD_DIR = uploadDir;
    process.env.NODE_ENV = 'test';
    process.env.JWT_ACCESS_SECRET =
      process.env.JWT_ACCESS_SECRET ?? 'test-only-secret-finmate-0123456789abcdef';
    process.env.WEB_ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:8080';
    process.env.COOKIE_SECURE = process.env.COOKIE_SECURE ?? 'false';
    // Force deterministic rules: no live Groq/Gemini/OpenRouter calls in e2e.
    previousGroqKey = process.env.GROQ_CLOUD_API_KEY;
    previousGeminiKey = process.env.GEMINI_API_KEY;
    previousOpenRouterKey = process.env.OPENROUTER_API_KEY;
    previousOpenRouterAlias = process.env.OPEN_ROUTER;
    previousLlmProvider = process.env.MILO_LLM_PROVIDER;
    delete process.env.GROQ_CLOUD_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.OPEN_ROUTER;
    process.env.MILO_LLM_PROVIDER = 'rules';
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
    if (previousUploadDir === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = previousUploadDir;
    if (previousGroqKey === undefined) delete process.env.GROQ_CLOUD_API_KEY;
    else process.env.GROQ_CLOUD_API_KEY = previousGroqKey;
    if (previousGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousGeminiKey;
    if (previousOpenRouterKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = previousOpenRouterKey;
    if (previousOpenRouterAlias === undefined) delete process.env.OPEN_ROUTER;
    else process.env.OPEN_ROUTER = previousOpenRouterAlias;
    if (previousLlmProvider === undefined) delete process.env.MILO_LLM_PROVIDER;
    else process.env.MILO_LLM_PROVIDER = previousLlmProvider;
    if (uploadDir) await rm(uploadDir, { recursive: true, force: true });
  });

  it('lists upcoming holidays deterministically with zero LLM calls and default/custom windows', async () => {
    const llmSpy = vi.spyOn(app.get(LlmGatewayService), 'generate');
    try {
      const unauth = await request(server()).get(`${API}/events/upcoming-holidays`).expect(401);
      expect(unauth.body.error.code).toBe('UNAUTHENTICATED');

      const user = await registerUser();
      const res = await request(server())
        .get(`${API}/events/upcoming-holidays`)
        .set(auth(user.token))
        .expect(200);
      const today = todayInTimeZone('Asia/Ho_Chi_Minh');
      expect(res.body.days).toBe(90);
      expect(res.body.fromDate).toBe(today);
      const data = res.body.data as HolidayItem[];
      expect(data.length).toBeGreaterThan(0);
      expect(data.every((holiday) => holiday.isAdded === false)).toBe(true);

      // Sorted soonest first, within the window, complete contract shape.
      const dates = data.map((holiday) => holiday.date);
      expect([...dates].sort()).toEqual(dates);
      for (const holiday of data) {
        expect(holiday.date >= today).toBe(true);
        expect(holiday.daysUntil).toBeGreaterThanOrEqual(0);
        expect(holiday.daysUntil).toBeLessThanOrEqual(90);
        expect(holiday.defaultChecklist.length).toBeGreaterThanOrEqual(4);
        expect(holiday.defaultChecklist.length).toBeLessThanOrEqual(6);
        expect(typeof holiday.key).toBe('string');
        expect(typeof holiday.title).toBe('string');
      }
      expect(llmSpy).not.toHaveBeenCalled();

      const custom = await request(server())
        .get(`${API}/events/upcoming-holidays?days=30`)
        .set(auth(user.token))
        .expect(200);
      expect(custom.body.days).toBe(30);
      expect((custom.body.data as HolidayItem[]).every((holiday) => holiday.daysUntil <= 30)).toBe(
        true,
      );

      const emptyDays = await request(server())
        .get(`${API}/events/upcoming-holidays?days=`)
        .set(auth(user.token))
        .expect(200);
      expect(emptyDays.body.days).toBe(90);

      const invalidZero = await request(server())
        .get(`${API}/events/upcoming-holidays?days=0`)
        .set(auth(user.token))
        .expect(422);
      expect(invalidZero.body.error.code).toBe('VALIDATION_ERROR');

      const invalidHigh = await request(server())
        .get(`${API}/events/upcoming-holidays?days=367`)
        .set(auth(user.token))
        .expect(422);
      expect(invalidHigh.body.error.code).toBe('VALIDATION_ERROR');
      expect(llmSpy).not.toHaveBeenCalled();
    } finally {
      llmSpy.mockRestore();
    }
  });

  it('marks a holiday isAdded only for the owning user when an equivalent event exists on that date', async () => {
    const owner = await registerUser();
    const before = await getHolidays(owner.token, '?days=90');
    const target = before[0];
    expect(target).toBeDefined();
    expect(target?.isAdded).toBe(false);

    // All-day event in the user's local timezone (+07:00), equivalent title.
    await request(server())
      .post(`${API}/events`)
      .set(auth(owner.token))
      .send({
        title: target!.title,
        category: target!.category,
        allDay: true,
        startAt: `${target!.date}T00:00:00.000+07:00`,
        endAt: `${target!.date}T23:59:00.000+07:00`,
      })
      .expect(201);

    const after = await getHolidays(owner.token, '?days=90');
    const updated = after.find((holiday) => holiday.key === target!.key);
    expect(updated?.isAdded).toBe(true);
    expect(after.filter((holiday) => holiday.isAdded).map((holiday) => holiday.key)).toEqual([
      target!.key,
    ]);

    // Another user's holiday list is unaffected (strict userId scoping).
    const other = await registerUser();
    const otherList = await getHolidays(other.token, '?days=90');
    expect(otherList.every((holiday) => holiday.isAdded === false)).toBe(true);
  });

  it('plans a holiday with the deterministic rules fallback, canonical money and computed weekly target', async () => {
    const user = await registerUser();
    const plan = await request(server())
      .post(`${API}/events/ai-plan-holiday`)
      .set(auth(user.token))
      .send({
        holidayKey: 'tet-am-2027',
        title: 'Tết Nguyên Đán 2027',
        date: '2027-02-10',
        customNote: 'Về quê 3 ngày',
      })
      .expect(200);

    // The deterministic lunar engine overrides the client-supplied date.
    expect(plan.body).toMatchObject({
      holidayKey: 'tet-am-2027',
      title: 'Tết Nguyên Đán 2027',
      date: '2027-02-06',
      // Fresh user: no balance, no spending -> Tết default budget.
      suggestedBudget: '1500000.00',
      miloMood: 'celebration',
    });
    expect(Number.isInteger(plan.body.daysUntil)).toBe(true);
    expect(plan.body.daysUntil).toBeGreaterThanOrEqual(0);
    expect(plan.body.weeklySavingTarget).toBe(
      expectedWeeklySaving(plan.body.suggestedBudget as string, plan.body.daysUntil as number),
    );
    expect(plan.body.checklist.length).toBeGreaterThanOrEqual(4);
    expect(plan.body.checklist.length).toBeLessThanOrEqual(6);
    expect(typeof plan.body.miloAdvice).toBe('string');
    expect((plan.body.miloAdvice as string).length).toBeGreaterThan(10);

    // L2 safety: planning never auto-saves an event; user must confirm separately.
    const events = await request(server()).get(`${API}/events`).set(auth(user.token)).expect(200);
    expect(events.body.data).toHaveLength(0);
    const holidaysAfter = await getHolidays(user.token, '?days=366');
    expect(holidaysAfter.every((holiday) => holiday.isAdded === false)).toBe(true);

    const invalid = await request(server())
      .post(`${API}/events/ai-plan-holiday`)
      .set(auth(user.token))
      .send({ holidayKey: 'tet-am-2027', title: '', date: 'not-a-date' })
      .expect(422);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('answers holiday chat questions through the L0 get_upcoming_holidays tool (rules provider)', async () => {
    const user = await registerUser();
    await createCashAccount(user.token, '5000000');
    const nextHoliday = (await getHolidays(user.token, '?days=90'))[0];

    const holidayEvents = await streamChat(user.token, 'Sắp tới có ngày lễ gì không?');
    const statusTexts = holidayEvents
      .filter((frame) => frame.event === 'status')
      .map((frame) => String(frame.data.message ?? ''));
    expect(statusTexts).toContain('Milo đang tra các ngày lễ sắp tới...');
    expect(holidayEvents.find((frame) => frame.event === 'proposal')).toBeUndefined();
    const holidayText = String(
      holidayEvents.find((frame) => frame.event === 'text_delta')?.data.delta ?? '',
    );
    expect(holidayText).toContain('Ngày lễ sắp tới');
    expect(holidayText).toContain(nextHoliday!.title);
    expect(holidayText).toContain('Gợi ý chuẩn bị');
    expect(holidayText.split('\n').filter((line) => line.startsWith('• '))).toHaveLength(
      Math.min(5, (await getHolidays(user.token, '?days=90')).length),
    );
    expect(holidayText.split('\n').length).toBeLessThanOrEqual(10);

    const tetEvents = await streamChat(user.token, 'Tết này cần chuẩn bị bao nhiêu tiền?');
    const tetStatuses = tetEvents
      .filter((frame) => frame.event === 'status')
      .map((frame) => String(frame.data.message ?? ''));
    expect(tetStatuses).toContain('Milo đang tra các ngày lễ sắp tới...');
    expect(tetStatuses).toContain('Milo đang kiểm tra số dư tài khoản...');
    const tetText = String(
      tetEvents.find((frame) => frame.event === 'text_delta')?.data.delta ?? '',
    );
    expect(tetText).toContain('Ngày lễ sắp tới: Tết Nguyên Đán');
    expect(tetText).toContain('Gợi ý chuẩn bị cho Tết Nguyên Đán');
    expect(tetText).not.toContain('Halloween');
    expect(tetText).toContain('Số dư hiện tại của bạn');
    expect(tetText).toContain('5.000.000đ');
  });
});
