import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { API_PREFIX, UiPayloadSchema } from '@finmate/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';
import type { RateLimitService } from '../src/modules/auth/rate-limit.service';
import { addDaysToDateOnly, todayInTimeZone } from '../src/common/date';

const API = `/${API_PREFIX}`;

interface SseFrame {
  event: string;
  data: Record<string, unknown>;
}

/** Splits a fully-buffered text/event-stream body into its {event, data} frames. */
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

describe('Milo AI agent (e2e)', () => {
  let app: INestApplication;
  let rateLimit: RateLimitService;
  let uploadDir: string;
  let previousUploadDir: string | undefined;
  let previousGroqKey: string | undefined;
  let previousGeminiKey: string | undefined;
  let previousOpenRouterKey: string | undefined;
  let previousOpenRouterAlias: string | undefined;
  let previousLlmProvider: string | undefined;

  const server = () => app.getHttpServer();

  function auth(token: string) {
    return { Authorization: `Bearer ${token}` };
  }

  async function registerUser(): Promise<{ token: string; userId: string }> {
    rateLimit.reset();
    const email = `milo.${Date.now()}.${Math.random().toString(36).slice(2)}@finmate.test`;
    const res = await request(server())
      .post(`${API}/auth/register`)
      .send({ email, password: 'Password123!', displayName: 'Minh Anh' })
      .expect(201);
    return { token: res.body.accessToken as string, userId: res.body.user.id as string };
  }

  async function createCashAccount(token: string): Promise<void> {
    await request(server())
      .post(`${API}/accounts`)
      .set(auth(token))
      .send({ name: 'Ví tiền mặt', type: 'CASH', openingBalance: '0' })
      .expect(201);
  }

  beforeAll(async () => {
    uploadDir = await mkdtemp(path.join(tmpdir(), 'finmate-ai-e2e-'));
    previousUploadDir = process.env.UPLOAD_DIR;
    process.env.UPLOAD_DIR = uploadDir;
    process.env.NODE_ENV = 'test';
    process.env.JWT_ACCESS_SECRET =
      process.env.JWT_ACCESS_SECRET ?? 'test-only-secret-finmate-0123456789abcdef';
    process.env.WEB_ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:8080';
    process.env.COOKIE_SECURE = process.env.COOKIE_SECURE ?? 'false';
    // This suite exercises the deterministic `rules` fallback only — it must never
    // depend on live Groq/Gemini quota or network availability. Deleting the key
    // env vars alone is not reliable: ConfigModule's dotenv loading (envFilePath:
    // ['.env', '../../.env']) repopulates them from the repo's real .env on every
    // compile() if a real key is configured there, so force the provider instead —
    // that value is read directly, never refilled from a missing key.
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

  it('turns a Vietnamese expense message into a proposal, then approving it writes a real transaction', async () => {
    const user = await registerUser();
    await createCashAccount(user.token);

    const streamRes = await request(server())
      .post(`${API}/ai/chat/stream`)
      .set(auth(user.token))
      .send({ message: 'hôm qua ăn lẩu hết 450k' })
      .expect(200);

    const events = parseSseEvents(streamRes.text);
    expect(events.find((frame) => frame.event === 'milo_mood')?.data.mood).toBe('saving');

    const proposalFrame = events.find((frame) => frame.event === 'proposal');
    expect(proposalFrame).toBeDefined();
    const payload = proposalFrame!.data.payload as Record<string, unknown>;
    expect(payload.amount).toBe('450000');
    expect(payload.transactionDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(events.find((frame) => frame.event === 'done')?.data.conversationId).toBeTruthy();

    const proposalId = proposalFrame!.data.proposalId as string;
    const approveRes = await request(server())
      .post(`${API}/ai/proposals/${proposalId}/approve`)
      .set(auth(user.token))
      .expect(201);
    expect(approveRes.body.transaction.amount).toBe('450000.00');
    expect(approveRes.body.transaction.type).toBe('EXPENSE');

    // Re-approving an already-resolved proposal is rejected, never silently duplicated.
    await request(server())
      .post(`${API}/ai/proposals/${proposalId}/approve`)
      .set(auth(user.token))
      .expect(409);

    const txRes = await request(server())
      .get(`${API}/transactions`)
      .set(auth(user.token))
      .expect(200);
    const amounts = (txRes.body.data as Array<{ amount: string }>).map((t) => t.amount);
    expect(amounts).toContain('450000.00');
  });

  it('two concurrent approve calls on the same proposal never write two transactions', async () => {
    const user = await registerUser();
    await createCashAccount(user.token);

    const streamRes = await request(server())
      .post(`${API}/ai/chat/stream`)
      .set(auth(user.token))
      .send({ message: 'cà phê 30 nghìn' })
      .expect(200);
    const proposalId = parseSseEvents(streamRes.text).find((frame) => frame.event === 'proposal')!
      .data.proposalId as string;

    // Simulates a double-click: both requests race against the same PENDING row.
    const [first, second] = await Promise.all([
      request(server()).post(`${API}/ai/proposals/${proposalId}/approve`).set(auth(user.token)),
      request(server()).post(`${API}/ai/proposals/${proposalId}/approve`).set(auth(user.token)),
    ]);
    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([201, 409]);

    const txRes = await request(server())
      .get(`${API}/transactions`)
      .set(auth(user.token))
      .expect(200);
    const matching = (txRes.body.data as Array<{ amount: string }>).filter(
      (t) => t.amount === '30000.00',
    );
    expect(matching).toHaveLength(1);
  });

  it('rejecting a proposal never creates a transaction', async () => {
    const user = await registerUser();
    await createCashAccount(user.token);

    const streamRes = await request(server())
      .post(`${API}/ai/chat/stream`)
      .set(auth(user.token))
      .send({ message: 'cà phê 30 nghìn' })
      .expect(200);
    const proposalId = parseSseEvents(streamRes.text).find((frame) => frame.event === 'proposal')!
      .data.proposalId as string;

    await request(server())
      .post(`${API}/ai/proposals/${proposalId}/reject`)
      .set(auth(user.token))
      .expect(204);

    const txRes = await request(server())
      .get(`${API}/transactions`)
      .set(auth(user.token))
      .expect(200);
    expect(txRes.body.data).toHaveLength(0);
  });

  it('a chitchat message with no amount never creates a proposal', async () => {
    const user = await registerUser();
    const streamRes = await request(server())
      .post(`${API}/ai/chat/stream`)
      .set(auth(user.token))
      .send({ message: 'tôi muốn xem báo cáo tháng này' })
      .expect(200);

    const events = parseSseEvents(streamRes.text);
    expect(events.find((frame) => frame.event === 'proposal')).toBeUndefined();
    expect(events.find((frame) => frame.event === 'milo_mood')?.data.mood).toBe('thinking');
  });

  it('greets back instead of complaining about a missing amount', async () => {
    const user = await registerUser();
    const streamRes = await request(server())
      .post(`${API}/ai/chat/stream`)
      .set(auth(user.token))
      .send({ message: 'xin chào' })
      .expect(200);

    const events = parseSseEvents(streamRes.text);
    expect(events.find((frame) => frame.event === 'proposal')).toBeUndefined();
    expect(events.find((frame) => frame.event === 'milo_mood')?.data.mood).toBe('welcome');
    expect(events.find((frame) => frame.event === 'text_delta')?.data.delta).toContain(
      'cà phê 30 nghìn',
    );
  });

  it('approves an edited payload instead of the one Milo originally proposed', async () => {
    const user = await registerUser();
    await createCashAccount(user.token);

    const streamRes = await request(server())
      .post(`${API}/ai/chat/stream`)
      .set(auth(user.token))
      .send({ message: 'cà phê 30 nghìn' })
      .expect(200);
    const proposalId = parseSseEvents(streamRes.text).find((frame) => frame.event === 'proposal')!
      .data.proposalId as string;

    const approveRes = await request(server())
      .post(`${API}/ai/proposals/${proposalId}/approve`)
      .set(auth(user.token))
      .send({ payload: { amount: '35000', description: 'Cà phê sáng (đã sửa)' } })
      .expect(201);
    expect(approveRes.body.transaction.amount).toBe('35000.00');
    expect(approveRes.body.transaction.description).toBe('Cà phê sáng (đã sửa)');

    const txRes = await request(server())
      .get(`${API}/transactions`)
      .set(auth(user.token))
      .expect(200);
    const amounts = (txRes.body.data as Array<{ amount: string }>).map((t) => t.amount);
    expect(amounts).toContain('35000.00');
    expect(amounts).not.toContain('30000.00');
  });

  it("rejects an edited payload that points at another user's account", async () => {
    const user = await registerUser();
    await createCashAccount(user.token);
    const stranger = await registerUser();
    await createCashAccount(stranger.token);
    const strangerAccounts = await request(server())
      .get(`${API}/accounts`)
      .set(auth(stranger.token))
      .expect(200);
    const strangerAccountId = (strangerAccounts.body.data as Array<{ id: string }>)[0]!.id;

    const streamRes = await request(server())
      .post(`${API}/ai/chat/stream`)
      .set(auth(user.token))
      .send({ message: 'cà phê 30 nghìn' })
      .expect(200);
    const proposalId = parseSseEvents(streamRes.text).find((frame) => frame.event === 'proposal')!
      .data.proposalId as string;

    // transactions.create() scopes account lookup by { id, userId }, so a foreign
    // accountId is rejected the same way it would be on a direct POST /transactions.
    await request(server())
      .post(`${API}/ai/proposals/${proposalId}/approve`)
      .set(auth(user.token))
      .send({ payload: { accountId: strangerAccountId } })
      .expect(422);
  });

  it('lists conversations newest-first and deletes one by id', async () => {
    const user = await registerUser();
    const first = await request(server())
      .post(`${API}/ai/chat/stream`)
      .set(auth(user.token))
      .send({ message: 'xin chào' })
      .expect(200);
    const firstId = parseSseEvents(first.text).find((frame) => frame.event === 'done')!.data
      .conversationId as string;

    const listRes = await request(server())
      .get(`${API}/ai/conversations`)
      .set(auth(user.token))
      .expect(200);
    // Rules mode has no model to name it, so the first message stands in for the title.
    expect(listRes.body).toEqual([
      { id: firstId, title: 'Xin chào', updatedAt: expect.any(String) },
    ]);

    await request(server())
      .delete(`${API}/ai/conversations/${firstId}`)
      .set(auth(user.token))
      .expect(204);

    await request(server())
      .get(`${API}/ai/conversations/${firstId}`)
      .set(auth(user.token))
      .expect(404);
  });

  async function streamChat(token: string, message: string): Promise<SseFrame[]> {
    const res = await request(server())
      .post(`${API}/ai/chat/stream`)
      .set(auth(token))
      .send({ message })
      .expect(200);
    return parseSseEvents(res.text);
  }

  async function createAccountWithId(
    token: string,
    openingBalance: string,
  ): Promise<{ id: string }> {
    const res = await request(server())
      .post(`${API}/accounts`)
      .set(auth(token))
      .send({ name: 'Ví tiền mặt', type: 'CASH', openingBalance })
      .expect(201);
    return { id: res.body.id as string };
  }

  async function firstExpenseCategoryId(token: string): Promise<string> {
    const res = await request(server()).get(`${API}/categories`).set(auth(token)).expect(200);
    const existing = (res.body.data as Array<{ id: string; kind: string }>).find(
      (category) => category.kind === 'EXPENSE',
    );
    if (existing) return existing.id;
    const created = await request(server())
      .post(`${API}/categories`)
      .set(auth(token))
      .send({ name: 'Food', kind: 'EXPENSE' })
      .expect(201);
    return created.body.id as string;
  }

  async function createExpense(
    token: string,
    input: {
      accountId: string;
      categoryId: string;
      amount: string;
      transactionDate: string;
      description: string;
    },
  ): Promise<void> {
    await request(server())
      .post(`${API}/transactions`)
      .set(auth(token))
      .send({ type: 'EXPENSE', ...input })
      .expect(201);
  }

  it('rejects a conversationId that belongs to another user', async () => {
    const owner = await registerUser();
    const streamRes = await request(server())
      .post(`${API}/ai/chat/stream`)
      .set(auth(owner.token))
      .send({ message: 'cà phê 20 nghìn' })
      .expect(200);
    const conversationId = parseSseEvents(streamRes.text).find((frame) => frame.event === 'done')!
      .data.conversationId as string;

    const intruder = await registerUser();
    const intruderRes = await request(server())
      .post(`${API}/ai/chat/stream`)
      .set(auth(intruder.token))
      .send({ conversationId, message: 'hi' })
      .expect(200);
    const events = parseSseEvents(intruderRes.text);
    expect(events.find((frame) => frame.event === 'error')).toBeDefined();
  });

  it('answers Vietnamese spending/balance lookups with real tool data, deterministic dates, and ui_payload', async () => {
    const user = await registerUser();
    const account = await createAccountWithId(user.token, '1000000');
    const categoryId = await firstExpenseCategoryId(user.token);
    const today = todayInTimeZone('Asia/Ho_Chi_Minh');
    const threeDaysAgo = addDaysToDateOnly(today, -3);
    const weekday = new Date(`${today}T00:00:00.000Z`).getUTCDay();
    const weekStart = addDaysToDateOnly(today, -((weekday + 6) % 7));
    const monthStart = `${today.slice(0, 8)}01`;

    await createExpense(user.token, {
      accountId: account.id,
      categoryId,
      amount: '50000',
      transactionDate: today,
      description: 'Bữa trưa hôm nay',
    });
    await createExpense(user.token, {
      accountId: account.id,
      categoryId,
      amount: '20000',
      transactionDate: threeDaysAgo,
      description: 'Cà phê ba ngày trước',
    });
    const t3SameMonth = threeDaysAgo.slice(0, 7) === today.slice(0, 7);
    const t3SameWeek = threeDaysAgo >= weekStart;

    const statusTexts = (events: SseFrame[]): string[] =>
      events
        .filter((frame) => frame.event === 'status')
        .map((frame) => String(frame.data.message ?? ''));
    const summaryCard = (events: SseFrame[]): Record<string, unknown> =>
      events.find((frame) => frame.event === 'ui_payload')?.data.summary_card as Record<
        string,
        unknown
      >;
    const textOf = (events: SseFrame[]): string =>
      String(events.find((frame) => frame.event === 'text_delta')?.data.delta ?? '');

    // "Tháng này tôi đã chi tiêu bao nhiêu?" → month start..today.
    const monthEvents = await streamChat(user.token, 'Tháng này tôi đã chi tiêu bao nhiêu?');
    expect(monthEvents.find((frame) => frame.event === 'proposal')).toBeUndefined();
    expect(monthEvents.find((frame) => frame.event === 'milo_mood')?.data.mood).toBe('warning');
    expect(statusTexts(monthEvents)).toContain('Milo đang xem chi tiêu của bạn...');
    expect(summaryCard(monthEvents)).toMatchObject({
      fromDate: monthStart,
      toDate: today,
      totalExpense: t3SameMonth ? '70000.00' : '50000.00',
      transactionCount: t3SameMonth ? 2 : 1,
    });
    expect(textOf(monthEvents)).toContain(t3SameMonth ? '70.000đ' : '50.000đ');
    const monthConversationId = monthEvents.find((frame) => frame.event === 'done')!.data
      .conversationId as string;
    const detailRes = await request(server())
      .get(`${API}/ai/conversations/${monthConversationId}`)
      .set(auth(user.token))
      .expect(200);
    const messages = detailRes.body.messages as Array<{ role: string; proposalId: string | null }>;
    expect(messages).toHaveLength(2);
    expect(messages[1]).toMatchObject({ role: 'assistant', proposalId: null });

    // "Tổng chi tiêu trong tuần" → Monday..today.
    const weekEvents = await streamChat(user.token, 'Tổng chi tiêu trong tuần');
    expect(weekEvents.find((frame) => frame.event === 'proposal')).toBeUndefined();
    expect(summaryCard(weekEvents)).toMatchObject({
      fromDate: weekStart,
      toDate: today,
      totalExpense: t3SameWeek ? '70000.00' : '50000.00',
      transactionCount: t3SameWeek ? 2 : 1,
    });
    expect(statusTexts(weekEvents)).toContain('Milo đang xem chi tiêu của bạn...');

    // "3 ngày trước tiêu gì?" → single day T-3, summary + transaction detail list.
    const t3Events = await streamChat(user.token, '3 ngày trước tiêu gì?');
    expect(t3Events.find((frame) => frame.event === 'proposal')).toBeUndefined();
    expect(summaryCard(t3Events)).toMatchObject({
      fromDate: threeDaysAgo,
      toDate: threeDaysAgo,
      totalExpense: '20000.00',
      transactionCount: 1,
    });
    expect(textOf(t3Events)).toContain('20.000đ');
    expect(textOf(t3Events)).toContain('Cà phê ba ngày trước');
    expect(statusTexts(t3Events)).toContain('Milo đang tra cứu giao dịch...');

    // "Số dư hiện tại" → real account balance (1.000.000 − 50.000 − 20.000).
    const balanceEvents = await streamChat(user.token, 'Số dư hiện tại');
    expect(balanceEvents.find((frame) => frame.event === 'proposal')).toBeUndefined();
    expect(statusTexts(balanceEvents)).toContain('Milo đang kiểm tra số dư tài khoản...');
    expect(textOf(balanceEvents)).toContain('Số dư hiện tại');
    expect(textOf(balanceEvents)).toContain('930.000đ');
  });

  it('persists emitted ui_payloads on the assistant message and returns summary_card + chart_data from history', async () => {
    const user = await registerUser();
    const account = await createAccountWithId(user.token, '2000000');
    const categoryId = await firstExpenseCategoryId(user.token);
    const today = todayInTimeZone('Asia/Ho_Chi_Minh');
    const weekday = new Date(`${today}T00:00:00.000Z`).getUTCDay();
    const weekStart = addDaysToDateOnly(today, -((weekday + 6) % 7));

    await createExpense(user.token, {
      accountId: account.id,
      categoryId,
      amount: '45000',
      transactionDate: today,
      description: 'Bữa trưa hôm nay',
    });

    const events = await streamChat(user.token, 'Tổng chi tiêu tuần này');
    const ssePayloads = events
      .filter((frame) => frame.event === 'ui_payload')
      .map((frame) => frame.data);
    expect(ssePayloads).toHaveLength(1);
    expect(ssePayloads[0]).toMatchObject({
      summary_card: {
        title: expect.stringContaining('Chi tiêu'),
        fromDate: weekStart,
        toDate: today,
        totalExpense: '45000.00',
        totalIncome: '0.00',
        net: '-45000.00',
        transactionCount: 1,
      },
      chart_data: {
        type: 'pie',
        title: 'Chi tiêu theo danh mục',
        data: [{ label: expect.any(String), value: 45000 }],
      },
    });
    const conversationId = events.find((frame) => frame.event === 'done')!.data
      .conversationId as string;

    const detailRes = await request(server())
      .get(`${API}/ai/conversations/${conversationId}`)
      .set(auth(user.token))
      .expect(200);
    const messages = detailRes.body.messages as Array<{ role: string; uiPayloads?: unknown }>;
    expect(messages).toHaveLength(2);
    expect(messages[1]?.role).toBe('assistant');
    const parsed = UiPayloadSchema.array().safeParse(messages[1]?.uiPayloads);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data).toHaveLength(1);
    expect(parsed.data[0]).toMatchObject({
      summary_card: {
        fromDate: weekStart,
        toDate: today,
        totalExpense: '45000.00',
        totalIncome: '0.00',
        net: '-45000.00',
        transactionCount: 1,
      },
      chart_data: {
        type: 'pie',
        title: 'Chi tiêu theo danh mục',
        data: [{ label: expect.any(String), value: 45000 }],
      },
    });
  });

  it('keeps every proposal of a multi-item turn, in order, with its latest status after a reload', async () => {
    const user = await registerUser();
    await createAccountWithId(user.token, '1000000');

    const events = await streamChat(user.token, 'hôm nay ăn sáng 20k, ăn trưa 35k');
    const streamed = events
      .filter((frame) => frame.event === 'proposal')
      .map((frame) => frame.data as { proposalId: string; payload: { amount: string } });
    expect(streamed.map((proposal) => proposal.payload.amount)).toEqual(['20000', '35000']);
    const proposalIds = streamed.map((proposal) => proposal.proposalId);
    const conversationId = events.find((frame) => frame.event === 'done')!.data
      .conversationId as string;

    const load = async () => {
      const res = await request(server())
        .get(`${API}/ai/conversations/${conversationId}`)
        .set(auth(user.token))
        .expect(200);
      return res.body as {
        messages: Array<{ role: string; content: string; proposalIds?: string[] }>;
        proposals: Array<{ proposalId: string; status: string; summaryVi: string }>;
      };
    };
    const statusOf = (detail: Awaited<ReturnType<typeof load>>): Array<string | undefined> =>
      proposalIds.map(
        (id) => detail.proposals.find((proposal) => proposal.proposalId === id)?.status,
      );

    let detail = await load();
    expect(detail.messages.map((message) => message.role)).toEqual(['user', 'assistant']);
    expect(detail.messages[1]!.proposalIds).toEqual(proposalIds);
    expect(statusOf(detail)).toEqual(['PENDING', 'PENDING']);
    // Vietnamese dates in the stored card titles and in Milo's reply.
    for (const proposal of detail.proposals) {
      expect(proposal.summaryVi).toMatch(/\(\d{2}\/\d{2}\/\d{4}\)$/);
    }
    expect(detail.messages[1]!.content).not.toMatch(/\d{4}-\d{2}-\d{2}/);

    // Latest statuses survive a reload: one approved, the other past its TTL.
    await request(server())
      .post(`${API}/ai/proposals/${proposalIds[0]}/approve`)
      .set(auth(user.token))
      .expect(201);
    await app.get(PrismaService).aiActionProposal.update({
      where: { id: proposalIds[1] },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    detail = await load();
    expect(statusOf(detail)).toEqual(['APPROVED', 'EXPIRED']);
  });

  it('saves a turn whose text carries a NUL byte instead of failing the whole insert', async () => {
    const user = await registerUser();
    await createAccountWithId(user.token, '1000000');

    // Postgres text/jsonb reject U+0000 (seen in real LLM replies); the turn must still persist.
    const events = await streamChat(user.token, 'cà phê\u0000 30k');
    expect(events.find((frame) => frame.event === 'error')).toBeUndefined();
    expect(events.filter((frame) => frame.event === 'proposal')).toHaveLength(1);
    const conversationId = events.find((frame) => frame.event === 'done')!.data
      .conversationId as string;

    const res = await request(server())
      .get(`${API}/ai/conversations/${conversationId}`)
      .set(auth(user.token))
      .expect(200);
    const detail = res.body as { messages: Array<{ role: string }>; proposals: unknown[] };
    expect(detail.messages.map((message) => message.role)).toEqual(['user', 'assistant']);
    expect(detail.proposals).toHaveLength(1);
    expect(JSON.stringify(detail)).not.toContain('\\u0000');
  });

  it('returns uiPayloads safely for legacy metadata or malformed stored payloads', async () => {
    const user = await registerUser();
    const prisma = app.get(PrismaService);
    const conversationId = randomUUID();
    const legacyPayload = {
      summary_card: {
        title: 'Chi tiêu hôm nay',
        fromDate: '2026-12-21',
        toDate: '2026-12-21',
        totalExpense: '50000.00',
      },
    };
    await prisma.aiConversation.create({ data: { id: conversationId, userId: user.userId } });
    await prisma.aiMessage.create({
      data: {
        id: randomUUID(),
        conversationId,
        role: 'assistant',
        content: 'Tin nhắn cũ chỉ lưu metadata.uiPayload',
        metadata: { uiPayload: legacyPayload },
        createdAt: new Date('2026-12-21T10:00:00.000Z'),
      },
    });
    await prisma.aiMessage.create({
      data: {
        id: randomUUID(),
        conversationId,
        role: 'assistant',
        content: 'Dữ liệu uiPayloads hỏng',
        metadata: {},
        uiPayloads: { broken: true },
        createdAt: new Date('2026-12-21T10:00:01.000Z'),
      },
    });

    const res = await request(server())
      .get(`${API}/ai/conversations/${conversationId}`)
      .set(auth(user.token))
      .expect(200);
    const messages = res.body.messages as Array<{ content: string; uiPayloads: unknown }>;
    expect(
      messages.find((message) => message.content.startsWith('Tin nhắn cũ'))?.uiPayloads,
    ).toEqual([legacyPayload]);
    expect(messages.find((message) => message.content.startsWith('Dữ liệu'))?.uiPayloads).toEqual(
      [],
    );
  });

  it('isolates lookup data, conversations, and proposals strictly by authenticated userId (IDOR)', async () => {
    const owner = await registerUser();
    const ownerAccount = await createAccountWithId(owner.token, '9990000');
    const ownerCategory = await firstExpenseCategoryId(owner.token);
    const today = todayInTimeZone('Asia/Ho_Chi_Minh');
    await createExpense(owner.token, {
      accountId: ownerAccount.id,
      categoryId: ownerCategory,
      amount: '123000',
      transactionDate: today,
      description: 'Chi riêng của chủ tài khoản',
    });

    const ownerProposalEvents = await streamChat(owner.token, 'cà phê 30 nghìn');
    const proposalId = ownerProposalEvents.find((frame) => frame.event === 'proposal')!.data
      .proposalId as string;
    const ownerConversationId = ownerProposalEvents.find((frame) => frame.event === 'done')!.data
      .conversationId as string;

    const intruder = await registerUser();

    // Intruder spending lookup must never aggregate the owner's transaction.
    const monthEvents = await streamChat(intruder.token, 'Tháng này tôi đã chi tiêu bao nhiêu?');
    const monthText = String(
      monthEvents.find((frame) => frame.event === 'text_delta')?.data.delta ?? '',
    );
    expect(monthText).toContain('chưa có giao dịch nào');
    expect(monthText).not.toContain('123.000');
    expect(
      monthEvents.find((frame) => frame.event === 'ui_payload')?.data.summary_card,
    ).toMatchObject({ totalExpense: '0.00', transactionCount: 0 });

    // Intruder balance lookup must never expose the owner's account.
    const balanceEvents = await streamChat(intruder.token, 'Số dư hiện tại');
    const balanceText = String(
      balanceEvents.find((frame) => frame.event === 'text_delta')?.data.delta ?? '',
    );
    expect(balanceText).toContain('chưa có tài khoản');
    expect(balanceText).not.toContain('9.990.000');

    // Cross-user proposal approval / conversation access are rejected as not found.
    await request(server())
      .post(`${API}/ai/proposals/${proposalId}/approve`)
      .set(auth(intruder.token))
      .expect(404);
    await request(server())
      .get(`${API}/ai/conversations/${ownerConversationId}`)
      .set(auth(intruder.token))
      .expect(404);
    await request(server())
      .delete(`${API}/ai/conversations/${ownerConversationId}`)
      .set(auth(intruder.token))
      .expect(404);

    // The owner's proposal was untouched and still approves exactly once.
    const approveRes = await request(server())
      .post(`${API}/ai/proposals/${proposalId}/approve`)
      .set(auth(owner.token))
      .expect(201);
    expect(approveRes.body.transaction.amount).toBe('30000.00');
  });

  it('answers recurring and shopping questions from the owner data only, read-only', async () => {
    const owner = await registerUser();
    const account = await createAccountWithId(owner.token, '5000000');
    const categoryId = await firstExpenseCategoryId(owner.token);
    const today = todayInTimeZone('Asia/Ho_Chi_Minh');
    await request(server())
      .post(`${API}/recurring-transactions`)
      .set(auth(owner.token))
      .send({
        type: 'EXPENSE',
        amount: '260000',
        categoryId,
        accountId: account.id,
        description: 'Netflix',
        frequency: 'MONTHLY',
        startDate: addDaysToDateOnly(today, 2),
      })
      .expect(201);
    await request(server())
      .post(`${API}/shopping-items`)
      .set(auth(owner.token))
      .send({
        name: 'Nồi chiên không dầu',
        estimatedPrice: '1500000',
        plannedPurchaseDate: addDaysToDateOnly(today, 3),
        priority: 'HIGH',
      })
      .expect(201);
    const textOf = (events: SseFrame[]): string =>
      String(events.find((frame) => frame.event === 'text_delta')?.data.delta ?? '');
    const ask = async (token: string, message: string): Promise<string> => {
      const events = await streamChat(token, message);
      expect(events.find((frame) => frame.event === 'proposal')).toBeUndefined();
      return textOf(events);
    };

    const ownerRules = await ask(owner.token, 'Tôi có những khoản định kỳ nào?');
    expect(ownerRules).toContain('Netflix');
    expect(ownerRules).toContain('260.000đ');
    expect(ownerRules).toContain('/settings?tab=recurring');
    expect(await ask(owner.token, 'Khoản nào sắp đến hạn?')).toContain('Netflix');
    const ownerShopping = await ask(owner.token, 'Tổng quan mua sắm');
    expect(ownerShopping).toContain('Nồi chiên không dầu');
    expect(ownerShopping).toContain('1.500.000đ');

    const intruder = await registerUser();
    const intruderRules = await ask(intruder.token, 'Tôi có những khoản định kỳ nào?');
    expect(intruderRules).toContain('chưa có khoản định kỳ nào');
    expect(intruderRules).not.toContain('Netflix');
    const intruderShopping = await ask(intruder.token, 'Tổng quan mua sắm');
    expect(intruderShopping).toContain('đang trống');
    expect(intruderShopping).not.toContain('Nồi chiên');
  });

  it('answers "báo cáo tài chính" with a financial overview card and chart, never a capture', async () => {
    const user = await registerUser();
    const account = await createAccountWithId(user.token, '5000000');
    await createExpense(user.token, {
      accountId: account.id,
      categoryId: await firstExpenseCategoryId(user.token),
      amount: '120000',
      transactionDate: todayInTimeZone('Asia/Ho_Chi_Minh'),
      description: 'Bữa trưa',
    });

    const events = await streamChat(user.token, 'báo cáo tài chính');
    const text = String(events.find((frame) => frame.event === 'text_delta')?.data.delta ?? '');
    expect(text).toContain('Tổng quan tài chính tháng');
    expect(text).not.toContain('chưa có giao dịch nào được ghi nhận');
    expect(events.find((frame) => frame.event === 'proposal')).toBeUndefined();
    const uiPayload = events.find((frame) => frame.event === 'ui_payload')?.data as
      { summary_card?: { title?: string }; chart_data?: { type?: string } } | undefined;
    expect(uiPayload?.summary_card?.title).toContain('Tổng quan tài chính tháng');
    expect(uiPayload?.chart_data?.type).toBe('pie');
  });

  it('proposes a dated event, approves it into a real event, and never duplicates on a repeat ask', async () => {
    const user = await registerUser();
    const events = await streamChat(user.token, 'sinh nhật người yêu vào ngày 18 tháng 6 2027');
    const proposalFrame = events.find((frame) => frame.event === 'proposal');
    expect(proposalFrame).toBeDefined();
    expect(proposalFrame!.data.actionType).toBe('create_event');
    expect(proposalFrame!.data.payload).toMatchObject({
      title: 'Sinh nhật người yêu',
      date: '2027-06-18',
      category: 'BIRTHDAY',
    });
    expect(events.find((frame) => frame.event === 'milo_mood')?.data.mood).toBe('love');

    const proposalId = proposalFrame!.data.proposalId as string;
    const approveRes = await request(server())
      .post(`${API}/ai/proposals/${proposalId}/approve`)
      .set(auth(user.token))
      .expect(201);
    expect(approveRes.body.event.title).toBe('Sinh nhật người yêu');
    expect(approveRes.body.event.category).toBe('BIRTHDAY');
    expect(approveRes.body.event.allDay).toBe(true);

    // Re-approving the same proposal is rejected, never duplicated.
    await request(server())
      .post(`${API}/ai/proposals/${proposalId}/approve`)
      .set(auth(user.token))
      .expect(409);

    // Asking again finds the existing event and creates no second proposal.
    const repeat = await streamChat(user.token, 'sinh nhật người yêu vào ngày 18 tháng 6 2027');
    expect(repeat.find((frame) => frame.event === 'proposal')).toBeUndefined();
    expect(
      String(repeat.find((frame) => frame.event === 'text_delta')?.data.delta ?? ''),
    ).toContain('đã có');

    const list = await request(server())
      .get(`${API}/events?from=2027-06-01T00:00:00.000Z&to=2027-07-01T00:00:00.000Z`)
      .set(auth(user.token))
      .expect(200);
    expect(
      (list.body.data as Array<{ title: string }>).filter((e) => e.title === 'Sinh nhật người yêu'),
    ).toHaveLength(1);
  });

  it('returns 429 with a friendly Vietnamese message once the AI rate limit is exceeded', async () => {
    const user = await registerUser();
    // The default limit is 30 requests / 15 minutes per user; exhaust it.
    let limited: {
      status: number;
      body: { error: { code: string; message: string } };
      headers: Record<string, string>;
    } | null = null;
    for (let i = 0; i < 40; i += 1) {
      const res = await request(server())
        .post(`${API}/ai/chat/stream`)
        .set(auth(user.token))
        .send({ message: 'xin chào' });
      if (res.status === 429) {
        limited = res;
        break;
      }
    }
    expect(limited).not.toBeNull();
    expect(limited!.body.error.code).toBe('RATE_LIMITED');
    expect(limited!.body.error.message).toContain('Milo');
    expect(limited!.headers['retry-after']).toBeTruthy();
  });

  it('POST /reports/ai-insights returns deterministic rules output without caching it', async () => {
    const user = await registerUser();
    const account = await createAccountWithId(user.token, '5000000');
    await createExpense(user.token, {
      accountId: account.id,
      categoryId: await firstExpenseCategoryId(user.token),
      amount: '120000',
      transactionDate: todayInTimeZone('Asia/Ho_Chi_Minh'),
      description: 'Bữa trưa',
    });
    const month = todayInTimeZone('Asia/Ho_Chi_Minh').slice(0, 7);

    const first = await request(server())
      .post(`${API}/reports/ai-insights`)
      .set(auth(user.token))
      .send({ month })
      .expect(200);
    expect(first.body.month).toBe(month);
    expect(first.body.cached).toBe(false);
    expect(first.body.dataHash).toMatch(/^[0-9a-f]{64}$/);
    expect(first.body.metrics.totalExpense).toBe('120000.00');
    expect(first.body.headline).toEqual(expect.any(String));
    expect(first.body.highlights.length).toBeGreaterThanOrEqual(3);
    expect(first.body.actionableTips.length).toBeGreaterThanOrEqual(2);

    // E2E forces MILO_LLM_PROVIDER=rules: the deterministic fallback is returned to
    // the user but never written to ai_insight_cache, so a later call can get real
    // AI commentary once a provider is available.
    const second = await request(server())
      .post(`${API}/reports/ai-insights`)
      .set(auth(user.token))
      .send({ month })
      .expect(200);
    expect(second.body.cached).toBe(false);
    expect(second.body.dataHash).toBe(first.body.dataHash);
    expect(second.body.headline).toBe(first.body.headline);

    // Another user's cache is isolated: same month, different dataHash, not cached.
    const stranger = await registerUser();
    const strangerRes = await request(server())
      .post(`${API}/reports/ai-insights`)
      .set(auth(stranger.token))
      .send({ month })
      .expect(200);
    expect(strangerRes.body.cached).toBe(false);
    expect(strangerRes.body.dataHash).not.toBe(first.body.dataHash);
  });

  it('POST /budgets/ai-suggest suggests tidy limits from real spend, never writes a budget or caches rules output', async () => {
    const user = await registerUser();
    const account = await createAccountWithId(user.token, '5000000');
    const categoryId = await firstExpenseCategoryId(user.token);
    const today = todayInTimeZone('Asia/Ho_Chi_Minh');
    const month = today.slice(0, 7);
    // Last month counts; what this unfinished month has so far does not.
    for (const [amount, transactionDate] of [
      ['3000000', addDaysToDateOnly(`${month}-01`, -1)],
      ['900000', today],
    ] as const) {
      await createExpense(user.token, {
        accountId: account.id,
        categoryId,
        amount,
        transactionDate,
        description: 'Ăn uống',
      });
    }

    const res = await request(server())
      .post(`${API}/budgets/ai-suggest`)
      .set(auth(user.token))
      .send({ month })
      .expect(200);
    expect(res.body.month).toBe(month);
    expect(res.body.cached).toBe(false);
    expect(res.body.items.length).toBeGreaterThanOrEqual(1);
    expect(res.body.items[0].suggestedAmount).toBe('3000000.00');
    expect(res.body.summary).toEqual(expect.any(String));

    // Nothing was written: the month still has no budget.
    const budgets = await request(server())
      .get(`${API}/budgets`)
      .query({ year: Number(month.slice(0, 4)), month: Number(month.slice(5, 7)) })
      .set(auth(user.token))
      .expect(200);
    expect(budgets.body.data).toEqual([]);

    const second = await request(server())
      .post(`${API}/budgets/ai-suggest`)
      .set(auth(user.token))
      .send({ month })
      .expect(200);
    expect(second.body.cached).toBe(false);
    expect(second.body.items[0].suggestedAmount).toBe('3000000.00');
  });

  it('POST /shopping-items/:id/ai-evaluate returns a deterministic verdict and isolates users', async () => {
    const user = await registerUser();
    await createAccountWithId(user.token, '5000000');
    const item = await request(server())
      .post(`${API}/shopping-items`)
      .set(auth(user.token))
      .send({ name: 'Tai nghe', estimatedPrice: '2000000' })
      .expect(201);

    const res = await request(server())
      .post(`${API}/shopping-items/${item.body.id}/ai-evaluate`)
      .set(auth(user.token))
      .expect(200);
    expect(res.body.verdict).toBe('BUY_NOW');
    expect(res.body.impactSummary.price).toBe('2000000.00');
    expect(res.body.impactSummary.balanceAfterPurchase).toBe('3000000.00');
    expect(res.body.miloAdvice).toEqual(expect.any(String));

    // Another user gets 404 (indistinguishable from missing).
    const stranger = await registerUser();
    await request(server())
      .post(`${API}/shopping-items/${item.body.id}/ai-evaluate`)
      .set(auth(stranger.token))
      .expect(404);
  });
});
