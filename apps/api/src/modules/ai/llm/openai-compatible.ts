import { httpErrorFrom, type LlmHttpError } from './llm-errors';
import {
  usageField,
  type LlmChatRequest,
  type LlmMessage,
  type LlmToolCall,
  type LlmTurnResult,
} from './types';

/** Reasoning models spend part of this on hidden reasoning; 256-512 truncates the answer. */
export const MAX_COMPLETION_TOKENS = 2048;

/** Hidden reasoning counts against the limit: without room for it a short answer comes back empty. */
const REASONING_ALLOWANCE = 256;

export function completionLimit(request: LlmChatRequest, reasons = false): number {
  if (request.maxTokens === undefined) return MAX_COMPLETION_TOKENS;
  return request.maxTokens + (reasons ? REASONING_ALLOWANCE : 0);
}

interface OpenAiMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
  tool_call_id?: string;
}

function toOpenAiMessages(system: string, messages: LlmMessage[]): OpenAiMessage[] {
  const payload: OpenAiMessage[] = [{ role: 'system', content: system }];
  for (const message of messages) {
    if (message.role === 'tool') {
      payload.push({ role: 'tool', tool_call_id: message.toolCallId, content: message.content });
    } else if (message.role === 'assistant' && message.toolCalls?.length) {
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
      payload.push({ role: message.role, content: message.content });
    }
  }
  return payload;
}

interface OpenAiResponseBody {
  choices?: Array<{
    message?: {
      /** Mistral returns a list of chunks when the model reasons; only `text` chunks are shown. */
      content?: string | null | Array<{ type?: string; text?: string }>;
      tool_calls?: Array<{
        id?: string;
        function?: { name?: string; arguments?: string | Record<string, unknown> };
      }> | null;
    };
  }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export interface OpenAiCompatibleCall {
  /** Provider name used in error messages. */
  label: string;
  url: string;
  apiKey: string;
  headers?: Record<string, string>;
  /** Model, sampling and token-limit fields; messages and tools are added here. */
  params: Record<string, unknown>;
  request: LlmChatRequest;
  signal: AbortSignal;
  /** Builds the error of a non-2xx response; defaults to status + `retry-after`. */
  toError?: (response: Response) => Promise<LlmHttpError>;
}

/**
 * One OpenAI-compatible chat completion with function calling. `response_format` is never set:
 * with tools the model must be free to return `tool_calls`, and the final turn is plain text.
 * Errors never include the response body, the prompt or the API key.
 */
export async function callOpenAiCompatible(
  call: OpenAiCompatibleCall,
): Promise<{ turn: LlmTurnResult; headers: Headers }> {
  const { label, request } = call;
  const body: Record<string, unknown> = {
    ...call.params,
    messages: toOpenAiMessages(request.system, request.messages),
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

  const response = await fetch(call.url, {
    method: 'POST',
    signal: call.signal,
    headers: {
      Authorization: `Bearer ${call.apiKey}`,
      'Content-Type': 'application/json',
      ...call.headers,
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw call.toError ? await call.toError(response) : httpErrorFrom(label, response);
  }

  const parsed = (await response.json()) as OpenAiResponseBody;
  const message = parsed.choices?.[0]?.message;
  const toolCalls: LlmToolCall[] = [];
  for (const [index, toolCall] of (message?.tool_calls ?? []).entries()) {
    const name = toolCall.function?.name?.trim();
    if (!name) continue;
    const args = toolCall.function?.arguments ?? '{}';
    toolCalls.push({
      id: toolCall.id?.trim() || `call_${index}`,
      name,
      argumentsRaw: typeof args === 'string' ? args : JSON.stringify(args),
    });
  }
  const content = message?.content;
  const text = Array.isArray(content)
    ? content.map((chunk) => (chunk.type === 'text' ? (chunk.text ?? '') : '')).join('')
    : (content ?? '');
  if (toolCalls.length === 0 && !text.trim()) {
    throw new Error(`${label} response had no message content`);
  }
  return {
    turn: {
      text,
      toolCalls,
      ...usageField(parsed.usage?.prompt_tokens, parsed.usage?.completion_tokens),
    },
    headers: response.headers,
  };
}
