import { callOpenAiCompatible, MAX_COMPLETION_TOKENS } from './openai-compatible';
import type { LlmChatRequest, LlmMessage, LlmTurnResult } from './types';

// Chat only. MISTRAL_API_KEY must not be wired to the Mistral OCR API: Free mode excludes it.
const MISTRAL_ENDPOINT = 'https://api.mistral.ai/v1/chat/completions';
export const MISTRAL_DEFAULT_MODEL = 'mistral-small-latest';

/**
 * Mistral rejects histories other providers accept: a tool call id must be exactly 9 characters
 * of a-z, A-Z, 0-9, and each assistant step's calls must be followed by one result per call, in
 * order. Ids are renumbered over the whole history, because ids from Groq ("call_abc…") have the
 * wrong shape and Gemini's ("gemini_call_0") repeat in every step.
 */
export function normalizeMistralMessages(messages: LlmMessage[]): LlmMessage[] {
  const normalized: LlmMessage[] = [];
  let nextId = 0;
  for (const [index, message] of messages.entries()) {
    if (message.role === 'tool') continue; // Emitted right after the step that made the call.
    if (message.role !== 'assistant' || !message.toolCalls?.length) {
      normalized.push(message);
      continue;
    }
    const results: Array<Extract<LlmMessage, { role: 'tool' }>> = [];
    for (const later of messages.slice(index + 1)) {
      if (later.role !== 'tool') break;
      results.push(later);
    }
    const calls = message.toolCalls.map((call) => {
      nextId += 1;
      return { ...call, id: nextId.toString().padStart(9, '0') };
    });
    normalized.push({ ...message, toolCalls: calls });
    message.toolCalls.forEach((original, position) => {
      const at = results.findIndex((result) => result.toolCallId === original.id);
      const [result] = at >= 0 ? results.splice(at, 1) : [];
      normalized.push({
        role: 'tool',
        toolCallId: calls[position]!.id,
        name: original.name,
        content: result?.content ?? '{"error":"no result"}',
      });
    });
  }
  return normalized;
}

export async function callMistral(
  apiKey: string,
  model: string,
  request: LlmChatRequest,
  signal: AbortSignal,
): Promise<LlmTurnResult> {
  const { turn } = await callOpenAiCompatible({
    label: 'Mistral',
    url: MISTRAL_ENDPOINT,
    apiKey,
    request: { ...request, messages: normalizeMistralMessages(request.messages) },
    signal,
    params: { model, temperature: 0.4, max_tokens: MAX_COMPLETION_TOKENS },
  });
  return turn;
}
