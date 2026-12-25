import { callOpenAiCompatible, completionLimit } from './openai-compatible';
import type { LlmChatRequest, LlmTurnResult } from './types';

export const REQUESTY_ENDPOINT = 'https://router.requesty.ai/v1/chat/completions';
/** Free and not used for training, but Requesty lists 30 days of data retention for it. */
export const REQUESTY_DEFAULT_MODEL = 'google/gemma-4-31b-it';

/** Requesty router: one OpenAI-compatible endpoint, models named `provider/model`. */
export async function callRequesty(
  apiKey: string,
  model: string,
  request: LlmChatRequest,
  signal: AbortSignal,
): Promise<LlmTurnResult> {
  const { turn } = await callOpenAiCompatible({
    label: 'Requesty',
    url: REQUESTY_ENDPOINT,
    apiKey,
    request,
    signal,
    params: { model, temperature: 0.4, max_tokens: completionLimit(request, true) },
  });
  return turn;
}
