import { httpErrorFrom, type LlmHttpError } from './llm-errors';
import { callOpenAiCompatible, completionLimit } from './openai-compatible';
import type { LlmChatRequest, LlmTurnResult, LlmUsage } from './types';

export const CLOUDFLARE_DEFAULT_CHAT_MODEL = '@cf/zai-org/glm-4.7-flash';

/** Neurons per million tokens, from Cloudflare's Workers AI pricing page (read 2026-12-24). */
const NEURONS_PER_MILLION_TOKENS: Record<string, { input: number; output: number }> = {
  '@cf/zai-org/glm-4.7-flash': { input: 5_500, output: 36_400 },
  '@cf/openai/gpt-oss-120b': { input: 31_818, output: 68_182 },
  '@cf/baai/bge-m3': { input: 1_075, output: 0 },
};

/** An ESTIMATE of the neurons a call used, from the price list; undefined for an unlisted model. */
export function estimateNeurons(model: string, usage: LlmUsage | undefined): number | undefined {
  const rate = NEURONS_PER_MILLION_TOKENS[model];
  if (!rate || !usage) return undefined;
  const neurons =
    (usage.promptTokens * rate.input + usage.completionTokens * rate.output) / 1_000_000;
  return Math.round(neurons * 10) / 10;
}

/** Calls the Workers AI REST API directly: AI Gateway could log or cache prompts, this cannot. */
export function cloudflareUrl(accountId: string, path: 'chat/completions' | 'embeddings'): string {
  return `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/v1/${path}`;
}

/**
 * Cloudflare answers 429 both for "daily free allocation used up" (code 3036, resets 00:00 UTC)
 * and for a busy model (code 3040), so only the body tells them apart. It is never logged.
 */
export async function cloudflareError(label: string, response: Response): Promise<LlmHttpError> {
  const body = response.status === 429 ? await response.text().catch(() => '') : '';
  return httpErrorFrom(label, response, /\b3036\b|daily free allocation/i.test(body));
}

export async function callCloudflare(
  credentials: { apiToken: string; accountId: string },
  model: string,
  request: LlmChatRequest,
  signal: AbortSignal,
): Promise<LlmTurnResult> {
  const { turn } = await callOpenAiCompatible({
    label: 'Cloudflare',
    url: cloudflareUrl(credentials.accountId, 'chat/completions'),
    apiKey: credentials.apiToken,
    request,
    signal,
    params: {
      model,
      temperature: 0.4,
      max_completion_tokens: completionLimit(request, !model.includes('/glm-')),
      // GLM thinks by default, which spends neurons and the token budget before the answer.
      ...(model.includes('/glm-') ? { chat_template_kwargs: { enable_thinking: false } } : {}),
    },
    toError: (response) => cloudflareError('Cloudflare', response),
  });
  return turn;
}
