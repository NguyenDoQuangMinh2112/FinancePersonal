import { Logger } from '@nestjs/common';
import type { SseEvent } from '@finmate/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiOrchestratorService, stripNul } from './ai-orchestrator.service';
import type { LlmChatRequest, LlmGenerateOutcome } from './llm/types';

const USER = 'user-1';
const CONVERSATION = '3f1f7f5e-6f0a-4c55-9d53-0a4b8d3f9a11';

const answer = (text: string): LlmGenerateOutcome => ({
  provider: 'groq',
  model: 'm',
  turn: { text, toolCalls: [], usage: { promptTokens: 900, completionTokens: 30 } },
  routing: { fallbackChain: ['groq'], skippedProviders: [], fallbackReason: null },
});

type Generate = (
  request: LlmChatRequest,
  requestId: string,
  preferred?: readonly string[],
  signal?: AbortSignal,
) => Promise<LlmGenerateOutcome>;

function setup(options: {
  generate: Generate;
  /** Newest first, as the database returns them. */
  earlier?: Array<{ role: string; content: string; metadata: unknown }>;
  birthDate?: Date;
  turnTimeoutMs?: number;
}) {
  const conversation = { id: CONVERSATION, userId: USER, title: null };
  const writes: string[] = [];
  const prisma = {
    aiConversation: {
      findFirst: vi.fn(async ({ where }: { where: { userId: string } }) =>
        where.userId === USER ? conversation : null,
      ),
      create: vi.fn(async ({ data }: { data: { id: string } }) => {
        writes.push('conversation+user');
        return { ...conversation, id: data.id };
      }),
      update: vi.fn(async (_args: { data: Record<string, unknown> }) => conversation),
    },
    aiMessage: {
      findMany: vi.fn(async (_args: { where: Record<string, unknown> }) => [
        ...(options.earlier ?? []),
      ]),
      create: vi.fn(async ({ data }: { data: { role: string; metadata: object } }) => {
        writes.push(data.role);
        return data;
      }),
    },
    user: { findUnique: vi.fn(async () => ({ birthDate: options.birthDate ?? null })) },
    $transaction: vi.fn(async (work: (tx: unknown) => Promise<unknown>) => work(prisma)),
  };
  const generate = vi.fn((...args: Parameters<Generate>) => {
    writes.push('llm');
    return options.generate(...args);
  });
  const rules = {
    respond: vi.fn(async function* () {
      yield {
        type: 'answer',
        outcome: {
          text: 'Trả lời theo luật.',
          mood: 'thinking',
          provider: 'rules',
          model: null,
          toolsUsed: [],
          iterations: 0,
        },
      };
    }),
  };
  const proposals = { create: vi.fn() };
  const titles = { nameConversation: vi.fn() };
  const service = new AiOrchestratorService(
    prisma as never,
    { generate } as never,
    proposals as never,
    { list: vi.fn(async () => ({ data: [] })) } as never,
    { requireUserTimezone: vi.fn(async () => 'Asia/Ho_Chi_Minh') } as never,
    { selectByName: () => [], toLlmTools: () => [] } as never,
    rules as never,
    { recall: vi.fn(async () => []) } as never,
    titles as never,
    { get: () => options.turnTimeoutMs ?? 25_000 } as never,
  );
  return { service, prisma, generate, rules, proposals, titles, writes };
}

async function collect(events: AsyncIterable<SseEvent>): Promise<SseEvent[]> {
  const collected: SseEvent[] = [];
  for await (const event of events) collected.push(event);
  return collected;
}

/** Resolves like the gateway does when its signal fires: no turn, no error. */
const untilAborted: Generate = (_request, _id, _preferred, signal) =>
  new Promise((resolve) => {
    signal!.addEventListener('abort', () =>
      resolve({ provider: 'rules', model: null, turn: null }),
    );
  });

describe('AiOrchestratorService.handleMessage', () => {
  const log = vi.spyOn(Logger.prototype, 'log');
  const logError = vi.spyOn(Logger.prototype, 'error');
  beforeEach(() => {
    log.mockReset();
    logError.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  const turnLine = () => {
    const line = log.mock.calls.map(([text]) => String(text)).find((t) => t.includes('milo_turn'));
    return JSON.parse(line!) as { spans: Record<string, unknown> } & Record<string, unknown>;
  };

  it('saves the message in one write with its new conversation, before calling the LLM', async () => {
    const { service, prisma, writes } = setup({ generate: async () => answer('Chào bạn!') });

    const events = await collect(service.handleMessage(USER, undefined, 'xin chào\u0000', 'req_1'));

    expect(writes).toEqual(['conversation+user', 'llm', 'assistant']);
    expect(prisma.aiConversation.create).toHaveBeenCalledWith({
      data: {
        id: expect.any(String),
        userId: USER,
        messages: { create: { id: expect.any(String), role: 'user', content: 'xin chào' } },
      },
    });
    expect(events.at(-1)).toMatchObject({ event: 'done' });
  });

  it('keeps the message when the turn fails, and logs no user text', async () => {
    const { service, prisma } = setup({
      generate: async () => {
        throw new Error('Invalid value: "phở 45k"');
      },
    });

    const events = await collect(service.handleMessage(USER, CONVERSATION, 'phở 45k', 'req_1'));

    expect(prisma.aiConversation.update).toHaveBeenCalledWith({
      where: { id: CONVERSATION },
      data: {
        updatedAt: expect.any(Date),
        messages: { create: expect.objectContaining({ role: 'user', content: 'phở 45k' }) },
      },
    });
    expect(prisma.aiMessage.create).not.toHaveBeenCalled();
    expect(events.slice(-2)).toEqual([
      { event: 'error', data: { message: expect.stringContaining('Milo gặp lỗi') } },
      { event: 'done', data: { conversationId: CONVERSATION } },
    ]);
    expect(JSON.parse(String(logError.mock.calls[0]?.[0]))).toEqual({
      event: 'milo_turn_error',
      errorName: 'Error',
      errorCode: null,
      requestId: 'req_1',
    });
  });

  it("reads only this user's latest messages of the conversation and inherits its topic", async () => {
    const { service, prisma, generate } = setup({
      generate: async () => answer('Bạn muốn xem ngân sách nào?'),
      earlier: [
        {
          role: 'assistant',
          content: 'Ngân sách ổn.',
          metadata: { domains: ['budget', 7], spans: {} },
        },
        { role: 'user', content: 'Ngân sách tháng này?', metadata: null },
      ],
    });

    await collect(service.handleMessage(USER, CONVERSATION, 'còn tháng trước thì sao?', 'req_1'));

    const created = prisma.aiConversation.update.mock.calls[0]![0].data as {
      messages: { create: { id: string } };
    };
    expect(prisma.aiMessage.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.aiMessage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          conversationId: CONVERSATION,
          conversation: { userId: USER },
          role: { in: ['user', 'assistant'] },
          id: { not: created.messages.create.id },
        },
        take: 6,
      }),
    );
    expect(generate.mock.calls[0]![0].messages.map(({ content }) => content)).toEqual([
      '<user_data>\nNgân sách tháng này?\n</user_data>',
      'Ngân sách ổn.',
      '<user_data>\ncòn tháng trước thì sao?\n</user_data>',
    ]);
    expect(prisma.aiMessage.create.mock.calls[0]![0].data.metadata).toMatchObject({
      domains: ['budget'],
    });
  });

  it('rejects a conversation of another user before saving anything', async () => {
    const { service, writes } = setup({ generate: async () => answer('unused') });
    const events = await collect(service.handleMessage('user-2', CONVERSATION, 'hi', 'req_1'));
    expect(events[0]).toMatchObject({ event: 'error' });
    expect(writes).toEqual([]);
  });

  it('wishes a happy birthday once per conversation', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-21T03:00:00.000Z'), toFake: ['Date'] });
    const birthDate = new Date('2000-12-21T00:00:00.000Z');
    const generate: Generate = async () => answer('Chào bạn!');
    const greeting = 'Xin chào Milo';

    const first = setup({ generate, birthDate });
    await collect(first.service.handleMessage(USER, CONVERSATION, greeting, 'req_1'));
    expect(first.generate.mock.calls[0]![0].system).toContain('lời chúc mừng sinh nhật');

    const again = setup({
      generate,
      birthDate,
      earlier: [{ role: 'assistant', content: 'Chúc bạn sinh nhật vui vẻ!', metadata: null }],
    });
    await collect(again.service.handleMessage(USER, CONVERSATION, greeting, 'req_2'));
    expect(again.generate.mock.calls[0]![0].system).toContain('không chúc lại');
  });

  it('drops the turn when the client leaves: no answer, proposal, title or rules run', async () => {
    const { service, prisma, rules, proposals, titles } = setup({ generate: untilAborted });
    const client = new AbortController();
    setTimeout(() => client.abort(), 10);

    const events = await collect(
      service.handleMessage(USER, CONVERSATION, 'ăn sáng 50k', 'req_1', client.signal),
    );

    expect(events.map(({ event }) => event)).toEqual(['status']);
    expect(rules.respond).not.toHaveBeenCalled();
    expect(prisma.aiMessage.create).not.toHaveBeenCalled();
    expect(proposals.create).not.toHaveBeenCalled();
    expect(titles.nameConversation).not.toHaveBeenCalled();
    expect(turnLine().spans.abortedBy).toBe('client');
  });

  it('answers with the rules when the turn runs out of time', async () => {
    const { service, prisma } = setup({ generate: untilAborted, turnTimeoutMs: 20 });

    const events = await collect(service.handleMessage(USER, CONVERSATION, 'tổng hợp', 'req_1'));

    expect(events).toContainEqual({ event: 'text_delta', data: { delta: 'Trả lời theo luật.' } });
    expect(prisma.aiMessage.create.mock.calls[0]![0].data.metadata).toMatchObject({
      provider: 'rules',
      spans: { abortedBy: 'turn_timeout' },
    });
  });

  it('logs and stores spans as plain numbers, without a word of the conversation', async () => {
    const { service, prisma } = setup({
      generate: async () => answer('Bạn đã chi 45.000đ cho phở.'),
      earlier: [{ role: 'user', content: 'lương 20 triệu', metadata: null }],
    });

    await collect(service.handleMessage(USER, CONVERSATION, 'phở 45k ở quán Hoa', 'req_1'));

    const line = turnLine();
    expect(Object.keys(line.spans).sort()).toEqual([
      'abortedBy',
      'dedupedToolCalls',
      'historyMs',
      'llmMs',
      'memoryMs',
      'parallelToolBatches',
      'routerMs',
      'routerSource',
      'toolMs',
      'totalMs',
      'verifierMs',
    ]);
    const { abortedBy, routerSource, ...numbers } = line.spans;
    expect(abortedBy).toBeNull();
    expect(routerSource).toBe('keyword');
    expect(Object.values(numbers).every(Number.isInteger)).toBe(true);
    expect(prisma.aiMessage.create.mock.calls[0]![0].data.metadata).toMatchObject({
      spans: line.spans,
    });
    expect(JSON.stringify(line)).not.toMatch(/phở|Hoa|45|triệu|lương/);
  });
});

describe('stripNul', () => {
  it('removes U+0000 from every string of an assistant outcome, keeping its shape', () => {
    const date = new Date('2026-12-23T00:00:00.000Z');
    const outcome = {
      text: 'Tuần này bạn chi 55.000đ\u0000.',
      toolsUsed: ['get_spending_summary\u0000'],
      iterations: 2,
      model: null,
      uiPayloads: [{ summary_card: { title: 'Chi tiêu\u0000 23/12/2026', transactionCount: 2 } }],
      proposals: [{ summaryVi: 'Chi 20.000đ — Ăn\u0000 sáng', payload: { amount: '20000.00' } }],
      at: date,
    };

    expect(stripNul(outcome)).toEqual({
      text: 'Tuần này bạn chi 55.000đ.',
      toolsUsed: ['get_spending_summary'],
      iterations: 2,
      model: null,
      uiPayloads: [{ summary_card: { title: 'Chi tiêu 23/12/2026', transactionCount: 2 } }],
      proposals: [{ summaryVi: 'Chi 20.000đ — Ăn sáng', payload: { amount: '20000.00' } }],
      at: date,
    });
    expect(stripNul(outcome).at).toBe(date);
  });

  it('accepts an optional field that is present but undefined', () => {
    expect(stripNul({ payload: { key: 'a\u0000', expiresAt: undefined } })).toEqual({
      payload: { key: 'a', expiresAt: undefined },
    });
  });
});
