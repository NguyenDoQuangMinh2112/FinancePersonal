import { TransientLlmError } from './llm-errors';
import { llmInterpretResponseSchema, toInterpretResult, type InterpretResult } from './types';

const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
// gpt-oss spends part of this budget on (hidden) reasoning tokens before the JSON
// reply; too low a budget (e.g. 256-512) truncates or empties `message.content`.
const MAX_COMPLETION_TOKENS = 2048;

/** Calls Groq's OpenAI-compatible chat completions endpoint in JSON mode. Throws on any failure. */
export async function callGroq(
  apiKey: string,
  model: string,
  prompt: string,
  signal: AbortSignal,
): Promise<InterpretResult> {
  const response = await fetch(GROQ_ENDPOINT, {
    method: 'POST',
    signal,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      temperature: 0.6,
      max_completion_tokens: MAX_COMPLETION_TOKENS,
      // gpt-oss only: "low" keeps this cheap/fast extraction task off the deeper
      // (and costlier) reasoning tiers; "none" is not a supported value.
      reasoning_effort: 'low',
      // Never surface gpt-oss's internal reasoning/chain-of-thought to the user or
      // logs; with this off, `message.content` is the final answer only.
      include_reasoning: false,
      response_format: { type: 'json_object' },
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok) {
    const message = `Groq request failed with status ${response.status}`;
    if (response.status === 429 || response.status >= 500) throw new TransientLlmError(message);
    throw new Error(message);
  }

  const body = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const content = body.choices?.[0]?.message?.content;
  if (!content) throw new Error('Groq response had no message content');

  const parsed = llmInterpretResponseSchema.parse(JSON.parse(content));
  return toInterpretResult(parsed);
}
