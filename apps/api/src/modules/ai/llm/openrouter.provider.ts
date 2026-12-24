import { TransientLlmError } from './llm-errors';
import {
  usageField,
  type LlmChatRequest,
  type LlmMessage,
  type LlmToolCall,
  type LlmTurnResult,
} from './types';

export const OPENROUTER_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
export const OPENROUTER_DEFAULT_MODEL = 'openai/gpt-oss-120b:free';
const MAX_COMPLETION_TOKENS = 2048;

interface OpenRouterMessagePayload {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
  tool_call_id?: string;
}

function toOpenRouterMessages(system: string, messages: LlmMessage[]): OpenRouterMessagePayload[] {
  const payload: OpenRouterMessagePayload[] = [{ role: 'system', content: system }];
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

interface OpenRouterResponseBody {
  choices?: Array<{
    message?: {
      content?: string | null;
      tool_calls?: Array<{
        id?: string;
        type?: string;
        function?: { name?: string; arguments?: string };
      }>;
    };
    finish_reason?: string | null;
  }>;
  error?: { message?: string };
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

/**
 * Calls OpenRouter's OpenAI-compatible chat completions endpoint (free-tier
 * models via `:free` slugs) with function/tool calling. Errors never include
 * the response body, prompt, or API key.
 */
export async function callOpenRouter(
  apiKey: string,
  model: string,
  request: LlmChatRequest,
  signal: AbortSignal,
): Promise<LlmTurnResult> {
  const body: Record<string, unknown> = {
    model,
    temperature: 0.4,
    max_tokens: MAX_COMPLETION_TOKENS,
    messages: toOpenRouterMessages(request.system, request.messages),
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

  const response = await fetch(OPENROUTER_ENDPOINT, {
    method: 'POST',
    signal,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'X-Title': 'FinMate',
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const message = `OpenRouter request failed with status ${response.status}`;
    if (response.status === 429 || response.status >= 500) throw new TransientLlmError(message);
    throw new Error(message);
  }

  const parsed = (await response.json()) as OpenRouterResponseBody;
  if (parsed.error && !parsed.choices?.length) {
    throw new Error('OpenRouter response returned an error');
  }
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
    throw new Error('OpenRouter response had no message content');
  }
  return {
    text,
    toolCalls,
    ...usageField(parsed.usage?.prompt_tokens, parsed.usage?.completion_tokens),
  };
}
