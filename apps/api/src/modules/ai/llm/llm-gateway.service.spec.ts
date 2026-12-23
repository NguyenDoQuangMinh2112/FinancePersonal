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

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return { ok, status, json: async () => body } as Response;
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

  it('falls back to Gemini with functionDeclarations and skips thought parts', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({}, false, 400))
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
    expect(outcome.model).toBe('gemini-2.5-flash');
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
    expect(geminiCall[0]).toContain('gemini-2.5-flash:generateContent');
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
    expect(body.contents[1]?.parts).toEqual([
      {
        functionCall: {
          name: 'get_spending_summary',
          args: { fromDate: '2026-12-21', toDate: '2026-12-21' },
        },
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

  it('retries a transient 429 once before succeeding', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({}, false, 429))
      .mockResolvedValueOnce(groqText('Đã xong.'));
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(configWith({ GROQ_CLOUD_API_KEY: 'test-groq-key' }));

    const outcome = await gateway.generate(REQUEST, REQUEST_ID);

    expect(outcome.provider).toBe('groq');
    expect(outcome.turn?.text).toBe('Đã xong.');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('never retries a non-transient 404 and tries Groq -> Gemini -> OpenRouter once each', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({}, false, 404));
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(
      configWith({
        GROQ_CLOUD_API_KEY: 'test-groq-key',
        GEMINI_API_KEY: 'test-gemini-key',
        OPENROUTER_API_KEY: 'test-openrouter-key',
      }),
    );

    const outcome = await gateway.generate(REQUEST, REQUEST_ID);

    expect(outcome).toEqual({ provider: 'rules', model: null, turn: null });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(requestBody(fetchMock, 0)).toMatchObject({ model: 'openai/gpt-oss-120b' });
    expect(requestUrl(fetchMock, 1)).toContain('gemini-2.5-flash:generateContent');
    expect(requestUrl(fetchMock, 2)).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(requestBody(fetchMock, 2)).toMatchObject({ model: OPENROUTER_DEFAULT_MODEL });
  });

  it('falls through main Groq -> Gemini -> OpenRouter on failures and returns OpenRouter result', async () => {
    let call = 0;
    const fetchMock = vi.fn(async () => {
      call += 1;
      if (call === 1) return jsonResponse({}, false, 404);
      if (call === 2 || call === 3) return jsonResponse({}, false, 500);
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
    const fetchMock = vi.fn(async () => jsonResponse({}, false, 500));
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(
      configWith({
        GROQ_CLOUD_API_KEY: 'test-groq-key',
        GEMINI_API_KEY: 'test-gemini-key',
        OPENROUTER_API_KEY: 'test-openrouter-key',
      }),
    );

    const outcome = await gateway.generate(REQUEST, REQUEST_ID);

    expect(outcome).toEqual({ provider: 'rules', model: null, turn: null });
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

    expect(outcome).toEqual({ provider: 'rules', model: null, turn: null });
    // Non-transient (empty response): skipped immediately without a retry.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('goes straight to rules when no API keys are configured', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(configWith({}));

    const outcome = await gateway.generate(REQUEST, REQUEST_ID);

    expect(outcome).toEqual({ provider: 'rules', model: null, turn: null });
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

    expect(outcome).toEqual({ provider: 'rules', model: null, turn: null });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('can force a single provider (gemini only)', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ candidates: [{ content: { parts: [{ text: 'Chỉ Gemini.' }] } }] }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(
      configWith({
        GROQ_CLOUD_API_KEY: 'test-groq-key',
        GEMINI_API_KEY: 'test-gemini-key',
        MILO_LLM_PROVIDER: 'gemini',
      }),
    );

    const outcome = await gateway.generate(REQUEST, REQUEST_ID);

    expect(outcome.provider).toBe('gemini');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toContain('gemini-2.5-flash');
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
});
