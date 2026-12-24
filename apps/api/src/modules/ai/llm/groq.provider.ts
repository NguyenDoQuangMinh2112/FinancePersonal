import { TransientLlmError } from './llm-errors';
import {
  usageField,
  type LlmChatRequest,
  type LlmMessage,
  type LlmToolCall,
  type LlmTurnResult,
} from './types';

const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
// gpt-oss spends part of this budget on (hidden) reasoning tokens before the
// answer/tool call; too low a budget (e.g. 256-512) truncates or empties `message.content`.
const MAX_COMPLETION_TOKENS = 2048;

interface GroqMessagePayload {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
  tool_call_id?: string;
}

function toGroqMessages(system: string, messages: LlmMessage[]): GroqMessagePayload[] {
  const payload: GroqMessagePayload[] = [{ role: 'system', content: system }];
  for (const message of messages) {
    if (message.role === 'user') {
      payload.push({ role: 'user', content: message.content });
    } else if (message.role === 'assistant') {
      if (message.toolCalls && message.toolCalls.length > 0) {
        payload.push({
          role: 'assistant',
          content: message.content.length > 0 ? message.content : null,
          tool_calls: message.toolCalls.map((call) => ({
            id: call.id,
            type: 'function',
            function: { name: call.name, arguments: call.argumentsRaw },
          })),
        });
      } else {
        payload.push({ role: 'assistant', content: message.content });
      }
    } else {
      payload.push({
        role: 'tool',
        tool_call_id: message.toolCallId,
        content: message.content,
      });
    }
  }
  return payload;
}

interface GroqResponseBody {
  choices?: Array<{
    message?: {
      content?: string | null;
      tool_calls?: Array<{
        id?: string;
        type?: string;
        function?: { name?: string; arguments?: string };
      }>;
    };
  }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

/**
 * Calls Groq's OpenAI-compatible chat completions endpoint with function/tool
 * calling. `response_format` is intentionally omitted: with tools the model must
 * be free to return `tool_calls`, and the final turn is plain text.
 */
export async function callGroq(
  apiKey: string,
  model: string,
  request: LlmChatRequest,
  signal: AbortSignal,
): Promise<LlmTurnResult> {
  const body: Record<string, unknown> = {
    model,
    temperature: 0.6,
    max_completion_tokens: MAX_COMPLETION_TOKENS,
    // gpt-oss only: "low" keeps tool selection cheap/fast; "none" is not supported.
    reasoning_effort: 'low',
    // Never surface gpt-oss's internal reasoning/chain-of-thought to the user or logs.
    include_reasoning: false,
    messages: toGroqMessages(request.system, request.messages),
  };
  if (request.tools.length > 0) {
    body.tools = request.tools.map((tool) => ({
      type: 'function',
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.inputSchema,
      },
    }));
    body.tool_choice = 'auto';
  }

  const response = await fetch(GROQ_ENDPOINT, {
    method: 'POST',
    signal,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const message = `Groq request failed with status ${response.status}`;
    if (response.status === 429 || response.status >= 500) throw new TransientLlmError(message);
    throw new Error(message);
  }

  const parsed = (await response.json()) as GroqResponseBody;
  const message = parsed.choices?.[0]?.message;
  const toolCalls: LlmToolCall[] = [];
  for (const [index, call] of (message?.tool_calls ?? []).entries()) {
    const name = call.function?.name?.trim();
    if (!name) continue;
    toolCalls.push({
      id: call.id?.trim() || `call_${index}`,
      name,
      argumentsRaw: call.function?.arguments ?? '{}',
    });
  }
  const text = typeof message?.content === 'string' ? message.content : '';
  if (toolCalls.length === 0 && !text.trim()) {
    throw new Error('Groq response had no message content');
  }
  return {
    text,
    toolCalls,
    ...usageField(parsed.usage?.prompt_tokens, parsed.usage?.completion_tokens),
  };
}
