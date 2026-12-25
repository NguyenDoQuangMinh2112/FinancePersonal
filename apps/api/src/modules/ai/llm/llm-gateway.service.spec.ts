import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppEnv } from '../../../config/env';
import { LlmGatewayService } from './llm-gateway.service';
import { OPENROUTER_DEFAULT_MODEL } from './openrouter.provider';
import type { LlmChatRequest } from './types';

function configWith(overrides: Partial<AppEnv>): ConfigService<AppEnv, true> {
  const values: Partial<AppEnv> = {
    AGENT_TIMEOUT_MS: 1000,
    GROQ_MODEL: 'openai/gpt-oss-120b',
    OPENROUTER_MODEL: OPENROUTER_DEFAULT_MODEL,
    MILO_LLM_PROVIDER: 'auto',
    MILO_LLM_TIMEOUT_MS: 1000,
    ...overrides,
  };
  return { get: (key: keyof AppEnv) => values[key] } as unknown as ConfigService<AppEnv, true>;
}

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers });
}

function openAiToolCall(name: string, args: Record<string, unknown>, id = 'call_1'): Response {
  return jsonResponse({
    choices: [
      {
        message: {
          content: null,
          tool_calls: [
            { id, type: 'function', function: { name, arguments: JSON.stringify(args) } },
          ],
        },
      },
    ],
  });
}

function groqText(content: string): Response {
  return jsonResponse({ choices: [{ message: { content } }] });
}

function requestBody(
  fetchMock: ReturnType<typeof vi.fn>,
  callIndex: number,
): Record<string, unknown> {
  const call = fetchMock.mock.calls[callIndex] as [unknown, RequestInit] | undefined;
  return JSON.parse(String(call?.[1]?.body)) as Record<string, unknown>;
}

function requestUrl(fetchMock: ReturnType<typeof vi.fn>, callIndex: number): string {
  const call = fetchMock.mock.calls[callIndex] as [unknown, RequestInit] | undefined;
  return String(call?.[0]);
}

const REQUEST: LlmChatRequest = {
  feature: 'milo_chat',
  system: 'Bạn là Milo, hôm nay là Thứ Hai, ngày 2026-12-21.',
  messages: [{ role: 'user', content: '<user_data>\nHôm nay tiêu bao nhiêu?\n</user_data>' }],
  tools: [
    {
      name: 'get_spending_summary',
      description: 'Tổng hợp chi tiêu trong khoảng ngày.',
      inputSchema: {
        type: 'object',
        properties: { fromDate: { type: 'string' }, toDate: { type: 'string' } },
        required: ['fromDate', 'toDate'],
        additionalProperties: false,
      },
    },
  ],
};

const REQUEST_ID = 'req_test';

describe('LlmGatewayService (tool calling)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('calls Groq with tool definitions and gpt-oss parameters (no response_format)', async () => {
    const fetchMock = vi.fn(async () =>
      openAiToolCall('get_spending_summary', { fromDate: '2026-12-21', toDate: '2026-12-21' }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(configWith({ GROQ_CLOUD_API_KEY: 'test-groq-key' }));

    const outcome = await gateway.generate(REQUEST, REQUEST_ID);

    expect(outcome.provider).toBe('groq');
    expect(outcome.model).toBe('openai/gpt-oss-120b');
    expect(outcome.turn?.toolCalls).toEqual([
      {
        id: 'call_1',
        name: 'get_spending_summary',
        argumentsRaw: JSON.stringify({ fromDate: '2026-12-21', toDate: '2026-12-21' }),
      },
    ]);

    const body = requestBody(fetchMock, 0);
    expect(body).toMatchObject({
      model: 'openai/gpt-oss-120b',
      max_completion_tokens: 2048,
      reasoning_effort: 'low',
      include_reasoning: false,
      tool_choice: 'auto',
    });
    expect(body).not.toHaveProperty('response_format');
    expect(body.tools).toEqual([
      {
        type: 'function',
        function: {
          name: 'get_spending_summary',
          description: REQUEST.tools[0]?.description,
          parameters: REQUEST.tools[0]?.inputSchema,
        },
      },
    ]);
    const messages = body.messages as Array<Record<string, unknown>>;
    expect(messages[0]).toEqual({ role: 'system', content: REQUEST.system });
    expect(messages[1]).toEqual({ role: 'user', content: REQUEST.messages[0]?.content });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns plain final text without tool calls', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => groqText('Hôm nay bạn chưa chi gì.')),
    );
    const gateway = new LlmGatewayService(configWith({ GROQ_CLOUD_API_KEY: 'test-groq-key' }));

    const outcome = await gateway.generate(REQUEST, REQUEST_ID);

    expect(outcome.provider).toBe('groq');
    expect(outcome.turn).toEqual({ text: 'Hôm nay bạn chưa chi gì.', toolCalls: [] });
  });

  it('reports the token usage Groq and Gemini return (Gemini thinking counts as output)', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          choices: [{ message: { content: 'Xin chào!' } }],
          usage: { prompt_tokens: 1200, completion_tokens: 85, total_tokens: 1285 },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({}, 400))
      .mockResolvedValueOnce(
        jsonResponse({
          candidates: [{ content: { parts: [{ text: 'Xin chào!' }] } }],
          usageMetadata: {
            promptTokenCount: 900,
            candidatesTokenCount: 20,
            thoughtsTokenCount: 60,
          },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(
      configWith({ GROQ_CLOUD_API_KEY: 'test-groq-key', GEMINI_API_KEY: 'test-gemini-key' }),
    );

    const groq = await gateway.generate(REQUEST, REQUEST_ID);
    const gemini = await gateway.generate(REQUEST, REQUEST_ID);

    expect(groq.turn?.usage).toEqual({ promptTokens: 1200, completionTokens: 85 });
    expect(gemini.provider).toBe('gemini');
    expect(gemini.turn?.usage).toEqual({ promptTokens: 900, completionTokens: 80 });
  });

  it('falls back to Gemini with functionDeclarations and skips thought parts', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({}, 400))
      .mockResolvedValueOnce(
        jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  { text: 'internal reasoning that must stay hidden', thought: true },
                  {
                    functionCall: {
                      name: 'get_spending_summary',
                      args: { fromDate: '2026-12-21', toDate: '2026-12-21' },
                    },
                  },
                ],
              },
            },
          ],
        }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(
      configWith({ GROQ_CLOUD_API_KEY: 'test-groq-key', GEMINI_API_KEY: 'test-gemini-key' }),
    );

    const outcome = await gateway.generate(REQUEST, REQUEST_ID);

    expect(outcome.provider).toBe('gemini');
    expect(outcome.model).toBe('gemini-3.5-flash-lite');
    expect(outcome.turn?.text).toBe('');
    expect(outcome.turn?.toolCalls).toEqual([
      {
        id: 'gemini_call_0',
        name: 'get_spending_summary',
        argumentsRaw: JSON.stringify({ fromDate: '2026-12-21', toDate: '2026-12-21' }),
      },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const geminiCall = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    expect(geminiCall[0]).toContain('gemini-3.5-flash-lite:generateContent');
    expect(geminiCall[0]).not.toContain('key=');
    expect(geminiCall[0]).not.toContain('test-gemini-key');
    expect((geminiCall[1].headers as Record<string, string>)['x-goog-api-key']).toBe(
      'test-gemini-key',
    );
    const geminiBody = JSON.parse(String(geminiCall[1].body)) as Record<string, unknown>;
    expect(geminiBody.systemInstruction).toEqual({ parts: [{ text: REQUEST.system }] });
    // Gemini receives the sanitized OpenAPI-subset schema (uppercase types, no additionalProperties).
    expect(geminiBody.tools).toEqual([
      {
        functionDeclarations: [
          {
            name: 'get_spending_summary',
            description: REQUEST.tools[0]?.description,
            parameters: {
              type: 'OBJECT',
              properties: { fromDate: { type: 'STRING' }, toDate: { type: 'STRING' } },
              required: ['fromDate', 'toDate'],
            },
          },
        ],
      },
    ]);
  });

  it('sends the Gemini API key in the x-goog-api-key header, never in the URL', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ candidates: [{ content: { parts: [{ text: 'Xin chào!' }] } }] }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(
      configWith({ GEMINI_API_KEY: 'secret-gemini-key', MILO_LLM_PROVIDER: 'gemini' }),
    );

    await gateway.generate(REQUEST, REQUEST_ID);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
    );
    expect(url).not.toContain('key=');
    expect(url).not.toContain('secret-gemini-key');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('secret-gemini-key');
  });

  it('opens the breaker for 5 minutes on a Gemini 400 invalid-key body, but not on a plain 400', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T10:00:00Z') });
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        {
          error: {
            code: 400,
            message: 'API key not valid. Please pass a valid API key.',
            status: 'INVALID_ARGUMENT',
            details: [{ reason: 'API_KEY_INVALID' }],
          },
        },
        400,
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(
      configWith({ GEMINI_API_KEY: 'bad-key', MILO_LLM_PROVIDER: 'gemini' }),
    );

    const first = await gateway.generate(REQUEST, REQUEST_ID);
    expect(first.routing?.fallbackReason).toBe('key_rejected');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date('2026-12-24T10:04:59Z'));
    const duringCooldown = await gateway.generate(REQUEST, REQUEST_ID);
    expect(duringCooldown.routing).toMatchObject({
      skippedProviders: ['gemini'],
      fallbackReason: 'cooldown',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date('2026-12-24T10:05:01Z'));
    await gateway.generate(REQUEST, REQUEST_ID);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const plain400 = vi.fn(async () => jsonResponse({}, 400));
    vi.stubGlobal('fetch', plain400);
    const plainGateway = new LlmGatewayService(
      configWith({ GEMINI_API_KEY: 'key', MILO_LLM_PROVIDER: 'gemini' }),
    );
    const plainFirst = await plainGateway.generate(REQUEST, REQUEST_ID);
    expect(plainFirst.routing?.fallbackReason).toBe('http_error');
    const plainSecond = await plainGateway.generate(REQUEST, REQUEST_ID);
    expect(plainSecond.routing?.skippedProviders).toEqual([]);
    expect(plain400).toHaveBeenCalledTimes(2);
  });

  it('serializes assistant tool calls and tool responses into Gemini contents (merging consecutive responses)', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        candidates: [
          {
            content: {
              parts: [{ text: 'Xong rồi.' }],
            },
          },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(
      configWith({ GEMINI_API_KEY: 'test-gemini-key', MILO_LLM_PROVIDER: 'gemini' }),
    );
    const request: LlmChatRequest = {
      ...REQUEST,
      messages: [
        { role: 'user', content: '<user_data>\nHôm nay tiêu bao nhiêu?\n</user_data>' },
        {
          role: 'assistant',
          content: '',
          toolCalls: [
            {
              id: 'a',
              name: 'get_spending_summary',
              argumentsRaw: '{"fromDate":"2026-12-21","toDate":"2026-12-21"}',
            },
            { id: 'b', name: 'get_transactions', argumentsRaw: '{}' },
          ],
        },
        {
          role: 'tool',
          toolCallId: 'a',
          name: 'get_spending_summary',
          content: '{"totalExpense":"100.00"}',
        },
        { role: 'tool', toolCallId: 'b', name: 'get_transactions', content: '{"transactions":[]}' },
      ],
    };

    const outcome = await gateway.generate(request, REQUEST_ID);

    expect(outcome.provider).toBe('gemini');
    expect(outcome.turn?.text).toBe('Xong rồi.');
    const body = JSON.parse(
      String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body),
    ) as {
      contents: Array<{ role: string; parts: Array<Record<string, unknown>> }>;
    };
    expect(body.contents.map((item) => item.role)).toEqual(['user', 'model', 'user']);
    // These calls came from another provider (no signature), so the first gets Google's skip value.
    expect(body.contents[1]?.parts).toEqual([
      {
        functionCall: {
          name: 'get_spending_summary',
          args: { fromDate: '2026-12-21', toDate: '2026-12-21' },
        },
        thoughtSignature: 'skip_thought_signature_validator',
      },
      { functionCall: { name: 'get_transactions', args: {} } },
    ]);
    // Consecutive tool results are merged into one user turn for Gemini.
    expect(body.contents[2]?.parts).toEqual([
      {
        functionResponse: {
          name: 'get_spending_summary',
          response: { content: '{"totalExpense":"100.00"}' },
        },
      },
      {
        functionResponse: {
          name: 'get_transactions',
          response: { content: '{"transactions":[]}' },
        },
      },
    ]);
  });

  it("sends Gemini's thought signature back with its own tool call (Gemini 3 answers 400 without it)", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    functionCall: { name: 'get_spending_summary', args: {} },
                    thoughtSignature: 'sig-from-gemini',
                  },
                  { functionCall: { name: 'get_transactions', args: {} } },
                ],
              },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ candidates: [{ content: { parts: [{ text: 'Xong rồi.' }] } }] }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(
      configWith({ GEMINI_API_KEY: 'test-gemini-key', MILO_LLM_PROVIDER: 'gemini' }),
    );

    const first = await gateway.generate(REQUEST, REQUEST_ID);
    const calls = first.turn?.toolCalls ?? [];
    expect(calls.map((call) => call.thoughtSignature)).toEqual(['sig-from-gemini', undefined]);

    await gateway.generate(
      {
        ...REQUEST,
        messages: [
          ...REQUEST.messages,
          { role: 'assistant', content: '', toolCalls: calls },
          ...calls.map((call) => ({
            role: 'tool' as const,
            toolCallId: call.id,
            name: call.name,
            content: '{}',
          })),
        ],
      },
      REQUEST_ID,
    );

    const body = JSON.parse(
      String((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body),
    ) as { contents: Array<{ role: string; parts: Array<Record<string, unknown>> }> };
    // Gemini's own step goes back exactly as it came: signature on the first call only.
    expect(body.contents[1]?.parts).toEqual([
      {
        functionCall: { name: 'get_spending_summary', args: {} },
        thoughtSignature: 'sig-from-gemini',
      },
      { functionCall: { name: 'get_transactions', args: {} } },
    ]);
  });

  it('retries a 5xx once before succeeding', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({}, 503))
      .mockResolvedValueOnce(groqText('Đã xong.'));
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(configWith({ GROQ_CLOUD_API_KEY: 'test-groq-key' }));

    const outcome = await gateway.generate(REQUEST, REQUEST_ID);

    expect(outcome.provider).toBe('groq');
    expect(outcome.turn?.text).toBe('Đã xong.');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('never retries a 429: falls through, then skips the provider until retry-after', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T10:00:00Z') });
    const fetchMock = vi.fn(async (url: string) =>
      url.includes('groq')
        ? jsonResponse({}, 429, { 'retry-after': '30' })
        : groqText('Từ OpenRouter.'),
    );
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(
      configWith({ GROQ_CLOUD_API_KEY: 'k', OPENROUTER_API_KEY: 'k' }),
    );

    const first = await gateway.generate(REQUEST, REQUEST_ID);
    expect(first.routing).toEqual({
      fallbackChain: ['groq', 'openrouter'],
      skippedProviders: [],
      fallbackReason: 'rate_limited',
    });
    const second = await gateway.generate(REQUEST, REQUEST_ID);
    expect(second.routing).toEqual({
      fallbackChain: ['openrouter'],
      skippedProviders: ['groq'],
      fallbackReason: 'cooldown',
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);

    vi.setSystemTime(new Date('2026-12-24T10:00:31Z'));
    const third = await gateway.generate(REQUEST, REQUEST_ID);
    expect(third.routing?.fallbackChain).toEqual(['groq', 'openrouter']);
  });

  it('never retries a non-transient 404 and tries Groq -> Gemini -> OpenRouter once each', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({}, 404));
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(
      configWith({
        GROQ_CLOUD_API_KEY: 'test-groq-key',
        GEMINI_API_KEY: 'test-gemini-key',
        OPENROUTER_API_KEY: 'test-openrouter-key',
      }),
    );

    const outcome = await gateway.generate(REQUEST, REQUEST_ID);

    expect(outcome).toMatchObject({ provider: 'rules', model: null, turn: null });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(requestBody(fetchMock, 0)).toMatchObject({ model: 'openai/gpt-oss-120b' });
    expect(requestUrl(fetchMock, 1)).toContain('gemini-3.5-flash-lite:generateContent');
    expect(requestUrl(fetchMock, 2)).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(requestBody(fetchMock, 2)).toMatchObject({ model: OPENROUTER_DEFAULT_MODEL });
  });

  it('falls through main Groq -> Gemini -> OpenRouter on failures and returns OpenRouter result', async () => {
    let call = 0;
    const fetchMock = vi.fn(async () => {
      call += 1;
      if (call === 1) return jsonResponse({}, 404);
      if (call === 2 || call === 3) return jsonResponse({}, 500);
      return openAiToolCall('get_spending_summary', {
        fromDate: '2026-12-21',
        toDate: '2026-12-21',
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(
      configWith({
        GROQ_CLOUD_API_KEY: 'test-groq-key',
        GEMINI_API_KEY: 'test-gemini-key',
        OPENROUTER_API_KEY: 'test-openrouter-key',
        OPENROUTER_MODEL: 'qwen/qwen3-30b:free',
      }),
    );

    const outcome = await gateway.generate(REQUEST, REQUEST_ID);

    expect(outcome.provider).toBe('openrouter');
    expect(outcome.model).toBe('qwen/qwen3-30b:free');
    expect(outcome.turn?.toolCalls[0]?.name).toBe('get_spending_summary');
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(requestUrl(fetchMock, 3)).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(requestBody(fetchMock, 3)).toMatchObject({
      model: 'qwen/qwen3-30b:free',
      tool_choice: 'auto',
    });
  });

  it('returns provider rules with null turn when every provider fails', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({}, 500));
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(
      configWith({
        GROQ_CLOUD_API_KEY: 'test-groq-key',
        GEMINI_API_KEY: 'test-gemini-key',
        OPENROUTER_API_KEY: 'test-openrouter-key',
      }),
    );

    const outcome = await gateway.generate(REQUEST, REQUEST_ID);

    expect(outcome).toMatchObject({ provider: 'rules', model: null, turn: null });
    // 2 attempts per provider: Groq, Gemini, OpenRouter.
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  it('falls through when Groq returns empty content with no tool calls', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ choices: [{ message: { content: null } }] }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(configWith({ GROQ_CLOUD_API_KEY: 'test-groq-key' }));

    const outcome = await gateway.generate(REQUEST, REQUEST_ID);

    expect(outcome).toMatchObject({ provider: 'rules', model: null, turn: null });
    // Non-transient (empty response): skipped immediately without a retry.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('goes straight to rules when no API keys are configured', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(configWith({}));

    const outcome = await gateway.generate(REQUEST, REQUEST_ID);

    expect(outcome).toMatchObject({ provider: 'rules', model: null, turn: null });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('respects MILO_LLM_PROVIDER=rules without touching the network', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(
      configWith({
        GROQ_CLOUD_API_KEY: 'test-groq-key',
        GEMINI_API_KEY: 'test-gemini-key',
        OPENROUTER_API_KEY: 'test-openrouter-key',
        MILO_LLM_PROVIDER: 'rules',
      }),
    );

    const outcome = await gateway.generate(REQUEST, REQUEST_ID);

    expect(outcome).toMatchObject({ provider: 'rules', model: null, turn: null });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('can force a single provider (gemini only) and take its model from GEMINI_MODEL', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ candidates: [{ content: { parts: [{ text: 'Chỉ Gemini.' }] } }] }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(
      configWith({
        GROQ_CLOUD_API_KEY: 'test-groq-key',
        GEMINI_API_KEY: 'test-gemini-key',
        GEMINI_MODEL: 'gemini-flash-latest',
        MILO_LLM_PROVIDER: 'gemini',
      }),
    );

    const outcome = await gateway.generate(REQUEST, REQUEST_ID);

    expect(outcome).toMatchObject({ provider: 'gemini', model: 'gemini-flash-latest' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(requestUrl(fetchMock, 0)).toContain('/models/gemini-flash-latest:generateContent');
  });

  it('defaults OpenRouter to the openrouter/free model slug', () => {
    expect(OPENROUTER_DEFAULT_MODEL).toBe('openrouter/free');
  });

  it('can force OpenRouter only and accepts the legacy OPEN_ROUTER env alias', async () => {
    const fetchMock = vi.fn(async () => groqText('Chỉ OpenRouter.'));
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(
      configWith({
        GROQ_CLOUD_API_KEY: 'test-groq-key',
        GEMINI_API_KEY: 'test-gemini-key',
        OPEN_ROUTER: 'legacy-openrouter-key',
        MILO_LLM_PROVIDER: 'openrouter',
      }),
    );

    const outcome = await gateway.generate(REQUEST, REQUEST_ID);

    expect(outcome.provider).toBe('openrouter');
    expect(outcome.model).toBe(OPENROUTER_DEFAULT_MODEL);
    expect(outcome.turn?.text).toBe('Chỉ OpenRouter.');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(requestUrl(fetchMock, 0)).toBe('https://openrouter.ai/api/v1/chat/completions');
    const headers = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1]
      .headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer legacy-openrouter-key');
  });

  const ALL_KEYS: Partial<AppEnv> = {
    GROQ_CLOUD_API_KEY: 'groq-key',
    CLOUDFLARE_API_TOKEN: 'cf-token',
    CLOUDFLARE_ACCOUNT_ID: 'acc1',
    MISTRAL_API_KEY: 'mistral-key',
    GEMINI_API_KEY: 'gemini-key',
    OPENROUTER_API_KEY: 'openrouter-key',
  };

  it.each([
    [undefined, ['groq', 'cloudflare', 'mistral', 'gemini', 'openrouter', 'rules']],
    [['mistral', 'rules', 'groq'] as AppEnv['LLM_FALLBACK_ORDER'], ['mistral', 'rules']],
  ])('follows LLM_FALLBACK_ORDER %j', async (order, chain) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({}, 404)),
    );
    const gateway = new LlmGatewayService(configWith({ ...ALL_KEYS, LLM_FALLBACK_ORDER: order }));

    const outcome = await gateway.generate(REQUEST, REQUEST_ID);

    expect(outcome.routing?.fallbackChain).toEqual(chain);
  });

  it('tries a preferred Requesty first, then the cascade, and leaves it out of normal chat', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.includes('requesty') ? jsonResponse({}, 402) : groqText('Ngân sách tháng này'),
    );
    vi.stubGlobal('fetch', fetchMock);
    const config = configWith({ ...ALL_KEYS, REQUESTY_API_KEY: 'requesty-key' });

    const preferred = await new LlmGatewayService(config).generate(REQUEST, REQUEST_ID, [
      'requesty',
    ]);
    expect(requestUrl(fetchMock, 0)).toBe('https://router.requesty.ai/v1/chat/completions');
    expect(requestBody(fetchMock, 0).model).toBe('google/gemma-4-31b-it');
    expect(preferred.routing).toMatchObject({
      fallbackChain: ['requesty', 'groq'],
      fallbackReason: 'key_rejected',
    });

    const chat = await new LlmGatewayService(config).generate(REQUEST, REQUEST_ID);
    expect(chat.routing?.fallbackChain).toEqual(['groq']);
  });

  it('keeps rules mode free of AI calls even with a preferred provider', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(
      configWith({ REQUESTY_API_KEY: 'requesty-key', MILO_LLM_PROVIDER: 'rules' }),
    );

    expect((await gateway.generate(REQUEST, REQUEST_ID, ['requesty'])).turn).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('spends no title or routing call on a provider that is nearly out of tokens', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-25T03:00:00.000Z'), toFake: ['Date'] });
    const fetchMock = vi.fn(async () =>
      jsonResponse({ choices: [{ message: { content: 'ok' } }] }, 200, {
        'x-ratelimit-remaining-tokens': '900',
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(configWith({ GROQ_CLOUD_API_KEY: 'k' }));
    const small: LlmChatRequest = { ...REQUEST, feature: 'intent_classify', tools: [] };

    await gateway.generate(REQUEST, REQUEST_ID);
    const skipped = await gateway.generate(small, REQUEST_ID);
    expect(skipped.turn).toBeNull();
    expect(skipped.routing).toEqual({
      fallbackChain: ['rules'],
      skippedProviders: ['groq'],
      fallbackReason: 'near_limit',
    });
    // The user's own message still goes out, and so does the small call once the minute is over.
    expect((await gateway.generate(REQUEST, REQUEST_ID)).turn).not.toBeNull();
    vi.setSystemTime(new Date('2026-12-25T03:01:01.000Z'));
    expect((await gateway.generate(small, REQUEST_ID)).turn).not.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('caps a small request, leaving room for the reasoning of gpt-oss', async () => {
    const fetchMock = vi.fn(async () => groqText('{"domains":["ledger"]}'));
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(configWith({ GROQ_CLOUD_API_KEY: 'k' }));

    await gateway.generate({ ...REQUEST, tools: [], maxTokens: 80 }, REQUEST_ID);

    expect(requestBody(fetchMock, 0).max_completion_tokens).toBe(336);
  });

  it('leaves Cloudflare out when the token has no account id', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(configWith({ CLOUDFLARE_API_TOKEN: 'cf-token' }));

    const outcome = await gateway.generate(REQUEST, REQUEST_ID);

    expect(outcome.routing?.fallbackChain).toEqual(['rules']);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('calls Workers AI directly (no AI Gateway) and estimates its neurons', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        choices: [
          {
            message: {
              content: null,
              tool_calls: [
                { id: 'c1', type: 'function', function: { name: 'get_x', arguments: '{}' } },
              ],
            },
          },
        ],
        usage: { prompt_tokens: 1000, completion_tokens: 100 },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(
      configWith({ ...ALL_KEYS, MILO_LLM_PROVIDER: 'cloudflare' }),
    );

    const outcome = await gateway.generate(REQUEST, REQUEST_ID);

    expect(requestUrl(fetchMock, 0)).toBe(
      'https://api.cloudflare.com/client/v4/accounts/acc1/ai/v1/chat/completions',
    );
    expect(requestBody(fetchMock, 0)).toMatchObject({
      model: '@cf/zai-org/glm-4.7-flash',
      tool_choice: 'auto',
      chat_template_kwargs: { enable_thinking: false },
    });
    expect(outcome.turn?.toolCalls).toEqual([{ id: 'c1', name: 'get_x', argumentsRaw: '{}' }]);
    // 1000 x 5,500/1M + 100 x 36,400/1M.
    expect(outcome.estimatedNeurons).toBe(9.1);
  });

  it.each([
    ['daily quota (3036)', 3036, '2026-12-24T23:59:59Z', 'daily_quota'],
    ['a busy model (3040)', 3040, '2026-12-24T10:00:59Z', 'rate_limited'],
  ])('keeps Cloudflare out after %s as long as needed', async (_name, code, until, reason) => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T10:00:00Z') });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ errors: [{ code, message: 'nope' }] }, 429)),
    );
    const gateway = new LlmGatewayService(
      configWith({ ...ALL_KEYS, MILO_LLM_PROVIDER: 'cloudflare' }),
    );

    const first = await gateway.generate(REQUEST, REQUEST_ID);
    expect(first.routing?.fallbackReason).toBe(reason);
    vi.setSystemTime(new Date(until));
    const blocked = await gateway.generate(REQUEST, REQUEST_ID);
    expect(blocked.routing?.skippedProviders).toEqual(['cloudflare']);
    vi.setSystemTime(new Date(Date.parse(until) + 1_000));
    const open = await gateway.generate(REQUEST, REQUEST_ID);
    expect(open.routing?.fallbackChain).toEqual(['cloudflare', 'rules']);
  });

  it('gives Mistral 9-character call ids and one result per call, in call order', async () => {
    const fetchMock = vi.fn(async () => groqText('Xong.'));
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(
      configWith({ ...ALL_KEYS, MILO_LLM_PROVIDER: 'mistral' }),
    );
    const step = (ids: string[], results: string[]): LlmChatRequest['messages'] => [
      {
        role: 'assistant',
        content: '',
        toolCalls: ids.map((id) => ({ id, name: `tool_${id}`, argumentsRaw: '{}' })),
      },
      ...results.map((id) => ({
        role: 'tool' as const,
        toolCallId: id,
        name: `tool_${id}`,
        content: `result ${id}`,
      })),
    ];

    await gateway.generate(
      {
        ...REQUEST,
        // Gemini repeats its ids in every step; the second step's results are out of order.
        messages: [
          ...REQUEST.messages,
          ...step(['g0'], ['g0']),
          ...step(['g0', 'g1'], ['g1', 'g0']),
        ],
      },
      REQUEST_ID,
    );

    const body = requestBody(fetchMock, 0) as {
      messages: Array<{
        role: string;
        content: string;
        tool_call_id?: string;
        tool_calls?: Array<{ id: string }>;
      }>;
    };
    const sent = body.messages.slice(2);
    expect(sent.flatMap((message) => message.tool_calls?.map((call) => call.id) ?? [])).toEqual([
      '000000001',
      '000000002',
      '000000003',
    ]);
    expect(
      sent
        .filter((message) => message.role === 'tool')
        .map((message) => [message.tool_call_id, message.content]),
    ).toEqual([
      ['000000001', 'result g0'],
      ['000000002', 'result g0'],
      ['000000003', 'result g1'],
    ]);
  });

  it('keeps signatures with their own step when Groq hands over to Gemini mid-turn', async () => {
    const parts = [
      { functionCall: { name: 'get_a', args: {} }, thoughtSignature: 'sig-gemini' },
      { functionCall: { name: 'get_b', args: {} } },
    ];
    const answers = [
      openAiToolCall('get_groq', {}),
      jsonResponse({}, 429),
      jsonResponse({ candidates: [{ content: { parts } }] }),
      jsonResponse({ candidates: [{ content: { parts: [{ text: 'Xong.' }] } }] }),
    ];
    const fetchMock = vi.fn(async () => answers.shift()!);
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(
      configWith({ GROQ_CLOUD_API_KEY: 'k', GEMINI_API_KEY: 'k' }),
    );

    const messages = [...REQUEST.messages];
    for (let turn = 0; turn < 3; turn += 1) {
      const outcome = await gateway.generate({ ...REQUEST, messages }, REQUEST_ID);
      const calls = outcome.turn?.toolCalls ?? [];
      messages.push({ role: 'assistant', content: '', toolCalls: calls });
      for (const call of calls) {
        messages.push({ role: 'tool', toolCallId: call.id, name: call.name, content: '{}' });
      }
    }

    const { contents } = requestBody(fetchMock, 3) as {
      contents: Array<{ role: string; parts: unknown[] }>;
    };
    expect(contents.filter((item) => item.role === 'model').map((item) => item.parts)).toEqual([
      [
        {
          functionCall: { name: 'get_groq', args: {} },
          thoughtSignature: 'skip_thought_signature_validator',
        },
      ],
      parts,
    ]);
  });

  describe('with a turn signal', () => {
    /** A provider that never answers until its request is aborted. */
    const hang = (_url: unknown, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal!.addEventListener('abort', () =>
          reject(new DOMException('This operation was aborted', 'AbortError')),
        );
      });
    const TWO_PROVIDERS = { GROQ_CLOUD_API_KEY: 'k', GEMINI_API_KEY: 'k' };

    it('an abort stops the running call and the cascade without counting as a failure', async () => {
      const fetchMock = vi.fn(hang);
      vi.stubGlobal('fetch', fetchMock);
      const gateway = new LlmGatewayService(configWith(TWO_PROVIDERS));

      // Enough aborts to open the breaker if they were counted.
      for (let turn = 0; turn < 5; turn += 1) {
        const client = new AbortController();
        const pending = gateway.generate(REQUEST, REQUEST_ID, undefined, client.signal);
        client.abort();
        const outcome = await pending;
        expect(outcome).toMatchObject({
          provider: 'rules',
          turn: null,
          routing: { fallbackChain: ['groq', 'rules'], fallbackReason: 'aborted' },
        });
      }
      expect(fetchMock).toHaveBeenCalledTimes(5);

      fetchMock.mockImplementation(async () => groqText('Xin chào!'));
      const next = await gateway.generate(REQUEST, REQUEST_ID);
      expect(next.provider).toBe('groq');
      expect(next.routing?.skippedProviders).toEqual([]);
    });

    it('a provider that times out is not tried again, so the next one still has time', async () => {
      const fetchMock = vi.fn(hang).mockImplementationOnce(hang);
      fetchMock.mockImplementation(async () =>
        jsonResponse({ candidates: [{ content: { parts: [{ text: 'Xin chào!' }] } }] }),
      );
      vi.stubGlobal('fetch', fetchMock);
      const gateway = new LlmGatewayService(
        configWith({ ...TWO_PROVIDERS, MILO_LLM_TIMEOUT_MS: 20 }),
      );

      const outcome = await gateway.generate(
        REQUEST,
        REQUEST_ID,
        undefined,
        new AbortController().signal,
      );

      expect(outcome.provider).toBe('gemini');
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(outcome.routing?.fallbackReason).toBe('timeout');
    });
  });

  it('logs which feature the call was for, and nothing the user wrote', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => groqText('Bạn chi 50.000đ.')),
    );
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    try {
      const gateway = new LlmGatewayService(configWith({ GROQ_CLOUD_API_KEY: 'secret-key' }));
      await gateway.generate({ ...REQUEST, feature: 'budget_suggest' }, REQUEST_ID);
      const line = String(log.mock.calls.at(-1)?.[0]);
      expect(JSON.parse(line)).toMatchObject({ feature: 'budget_suggest', provider: 'groq' });
      expect(line).not.toMatch(/secret-key|50\.000|tiêu/);
    } finally {
      log.mockRestore();
    }
  });

  it("does not send Gemini's signature to an OpenAI-compatible provider", async () => {
    const fetchMock = vi.fn(async () => groqText('Xong.'));
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(configWith({ GROQ_CLOUD_API_KEY: 'k' }));

    await gateway.generate(
      {
        ...REQUEST,
        messages: [
          ...REQUEST.messages,
          {
            role: 'assistant',
            content: '',
            toolCalls: [
              { id: 'gemini_call_0', name: 'get_a', argumentsRaw: '{}', thoughtSignature: 'sig' },
            ],
          },
          { role: 'tool', toolCallId: 'gemini_call_0', name: 'get_a', content: '{}' },
        ],
      },
      REQUEST_ID,
    );

    expect(JSON.stringify(requestBody(fetchMock, 0))).not.toMatch(/sig"|signature/i);
  });
});
