import { callOpenAiCompatible, completionLimit } from './openai-compatible';
import type { LlmChatRequest, LlmTurnResult } from './types';

const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';

export async function callGroq(
  apiKey: string,
  model: string,
  request: LlmChatRequest,
  signal: AbortSignal,
): Promise<LlmTurnResult> {
  const { turn, headers } = await callOpenAiCompatible({
    label: 'Groq',
    url: GROQ_ENDPOINT,
    apiKey,
    request,
    signal,
    params: {
      model,
      temperature: 0.6,
      max_completion_tokens: completionLimit(request, true),
      // gpt-oss only: "low" keeps tool selection cheap/fast; "none" is not supported.
      reasoning_effort: 'low',
      // Never surface gpt-oss's internal reasoning/chain-of-thought to the user or logs.
      include_reasoning: false,
    },
  });
  // Tokens left in the current minute (Groq's TPM window).
  const remaining = headers.get('x-ratelimit-remaining-tokens');
  return remaining !== null && Number.isFinite(Number(remaining))
    ? { ...turn, remainingTokens: Number(remaining) }
    : turn;
}
