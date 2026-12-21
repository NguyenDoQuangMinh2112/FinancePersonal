import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppEnv } from '../../../config/env';
import { LlmGatewayService } from './llm-gateway.service';

function configWith(overrides: Partial<AppEnv>): ConfigService<AppEnv, true> {
  const values: Partial<AppEnv> = {
    AGENT_TIMEOUT_MS: 1000,
    GROQ_MODEL: 'openai/gpt-oss-120b',
    GROQ_FAST_MODEL: 'openai/gpt-oss-20b',
    MILO_LLM_PROVIDER: 'auto',
    MILO_LLM_TIMEOUT_MS: 1000,
    ...overrides,
  };
  return { get: (key: keyof AppEnv) => values[key] } as unknown as ConfigService<AppEnv, true>;
}

function groqChoice(content: string | null): Response {
  return {
    ok: true,
    status: 200,
    json: async () => ({ choices: [{ message: { content } }] }),
  } as Response;
}

function requestBody(fetchMock: ReturnType<typeof vi.fn>, callIndex: number): Record<string, unknown> {
  const call = fetchMock.mock.calls[callIndex] as [unknown, RequestInit] | undefined;
  return JSON.parse(String(call?.[1]?.body)) as Record<string, unknown>;
}

const CONTEXT = { todayLocal: '2026-12-21', categoryNames: ['Food', 'Other'] };
const NOW = new Date(2026, 11, 21);
const REQUEST_ID = 'req_test';

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return { ok, status, json: async () => body } as Response;
}

describe('LlmGatewayService', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('uses Groq when it succeeds', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  isTransaction: true,
                  type: 'EXPENSE',
                  amount: 450000,
                  transactionDate: '2026-12-20',
                  description: 'Ăn lẩu',
                  categoryName: 'Food',
                  confidence: 0.9,
                  warnings: [],
                  replyVi: 'Đã ghi nhận.',
                  miloMood: 'saving',
                }),
              },
            },
          ],
        }),
      ),
    );
    const gateway = new LlmGatewayService(configWith({ GROQ_CLOUD_API_KEY: 'test-groq-key' }));
    const outcome = await gateway.interpret('hôm qua ăn lẩu hết 450k', CONTEXT, NOW, REQUEST_ID);
    expect(outcome.provider).toBe('groq');
    expect(outcome.result.amount).toBe(450000);
  });

  it('falls back to Gemini when Groq fails', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({}, false, 400))
      .mockResolvedValueOnce(
        jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      isTransaction: true,
                      type: 'EXPENSE',
                      amount: 450000,
                      transactionDate: '2026-12-20',
                      description: 'Ăn lẩu',
                      categoryName: 'Food',
                      confidence: 0.8,
                      warnings: [],
                      replyVi: 'Đã ghi nhận.',
                      miloMood: 'saving',
                    }),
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
    const outcome = await gateway.interpret('hôm qua ăn lẩu hết 450k', CONTEXT, NOW, REQUEST_ID);
    expect(outcome.provider).toBe('gemini');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('falls back to the deterministic rules parser when every provider fails or no keys are set', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({}, false, 500)),
    );
    const gateway = new LlmGatewayService(
      configWith({ GROQ_CLOUD_API_KEY: 'test-groq-key', GEMINI_API_KEY: 'test-gemini-key' }),
    );
    const outcome = await gateway.interpret('hôm qua ăn lẩu hết 450k', CONTEXT, NOW, REQUEST_ID);
    expect(outcome.provider).toBe('rules');
    expect(outcome.result.amount).toBe(450000);
  });

  it('goes straight to rules when no API keys are configured', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(configWith({}));
    const outcome = await gateway.interpret('hôm qua ăn lẩu hết 450k', CONTEXT, NOW, REQUEST_ID);
    expect(outcome.provider).toBe('rules');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the gpt-oss request parameters and never retries a non-transient 404 (model removed from the tier)', async () => {
    const fetchMock = vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }) as Response);
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(configWith({ GROQ_CLOUD_API_KEY: 'test-groq-key' }));
    const outcome = await gateway.interpret('hôm qua ăn lẩu hết 450k', CONTEXT, NOW, REQUEST_ID);

    expect(outcome.provider).toBe('rules');
    // A 404 is not transient, so each model is attempted once: main, then the fast fallback.
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(requestBody(fetchMock, 0)).toMatchObject({
      model: 'openai/gpt-oss-120b',
      max_completion_tokens: 2048,
      reasoning_effort: 'low',
      include_reasoning: false,
    });
    expect(requestBody(fetchMock, 1)).toMatchObject({ model: 'openai/gpt-oss-20b' });
  });

  it('falls back smoothly when Groq returns empty content (hidden-reasoning gibberish)', async () => {
    const fetchMock = vi.fn(async () => groqChoice(null));
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(configWith({ GROQ_CLOUD_API_KEY: 'test-groq-key' }));
    const outcome = await gateway.interpret('hôm qua ăn lẩu hết 450k', CONTEXT, NOW, REQUEST_ID);
    expect(outcome.provider).toBe('rules');
  });

  it('falls through to the fast Groq model when the main model and Gemini both fail', async () => {
    let call = 0;
    const fetchMock = vi.fn(async () => {
      call += 1;
      if (call === 1) return { ok: false, status: 404, json: async () => ({}) } as Response;
      if (call === 2 || call === 3) {
        return { ok: false, status: 500, json: async () => ({}) } as Response;
      }
      return groqChoice(
        JSON.stringify({
          isTransaction: true,
          type: 'EXPENSE',
          amount: 450000,
          transactionDate: '2026-12-20',
          description: 'Ăn lẩu',
          categoryName: 'Food',
          confidence: 0.7,
          warnings: [],
          replyVi: 'Đã ghi nhận.',
          miloMood: 'saving',
        }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    const gateway = new LlmGatewayService(
      configWith({ GROQ_CLOUD_API_KEY: 'test-groq-key', GEMINI_API_KEY: 'test-gemini-key' }),
    );
    const outcome = await gateway.interpret('hôm qua ăn lẩu hết 450k', CONTEXT, NOW, REQUEST_ID);

    expect(outcome.provider).toBe('groq');
    expect(outcome.result.amount).toBe(450000);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(requestBody(fetchMock, 3)).toMatchObject({ model: 'openai/gpt-oss-20b' });
  });
});
