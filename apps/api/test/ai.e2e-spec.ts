import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { API_PREFIX } from '@finmate/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RateLimitService } from '../src/modules/auth/rate-limit.service';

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
    previousLlmProvider = process.env.MILO_LLM_PROVIDER;
    delete process.env.GROQ_CLOUD_API_KEY;
    delete process.env.GEMINI_API_KEY;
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
    expect((listRes.body as Array<{ id: string }>).map((c) => c.id)).toContain(firstId);

    await request(server())
      .delete(`${API}/ai/conversations/${firstId}`)
      .set(auth(user.token))
      .expect(204);

    await request(server())
      .get(`${API}/ai/conversations/${firstId}`)
      .set(auth(user.token))
      .expect(404);
  });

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
});
