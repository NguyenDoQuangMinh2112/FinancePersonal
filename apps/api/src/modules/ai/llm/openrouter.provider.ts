import { callOpenAiCompatible, completionLimit } from './openai-compatible';
import type { LlmChatRequest, LlmTurnResult } from './types';

export const OPENROUTER_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
export const OPENROUTER_DEFAULT_MODEL = 'openrouter/free';

/** OpenRouter, free-tier models via `:free` slugs. */
export async function callOpenRouter(
  apiKey: string,
  model: string,
  request: LlmChatRequest,
  signal: AbortSignal,
): Promise<LlmTurnResult> {
  const { turn } = await callOpenAiCompatible({
    label: 'OpenRouter',
    url: OPENROUTER_ENDPOINT,
    apiKey,
    headers: { 'X-Title': 'FinMate' },
    request,
    signal,
    params: { model, temperature: 0.4, max_tokens: completionLimit(request, true) },
  });
  return turn;
}
