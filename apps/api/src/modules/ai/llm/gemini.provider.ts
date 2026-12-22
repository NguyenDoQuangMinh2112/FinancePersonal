import { sanitizeSchemaForGemini } from '../tool-schema';
import { TransientLlmError } from './llm-errors';
import type { LlmChatRequest, LlmToolCall, LlmTurnResult } from './types';

export const GEMINI_MODEL = 'gemini-2.5-flash';

interface GeminiPart {
  text?: string;
  thought?: boolean;
  functionCall?: { id?: string; name?: string; args?: Record<string, unknown> };
  functionResponse?: { name: string; response: Record<string, unknown> };
}

interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

function parseArgumentsObject(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Invalid JSON args are sent as {} in history; the loop feeds the parse error back.
  }
  return {};
}

function toGeminiContents(request: LlmChatRequest): GeminiContent[] {
  const contents: GeminiContent[] = [];
  for (const message of request.messages) {
    if (message.role === 'user') {
      contents.push({ role: 'user', parts: [{ text: message.content }] });
    } else if (message.role === 'assistant') {
      const parts: GeminiPart[] = [];
      if (message.content.trim().length > 0) parts.push({ text: message.content });
      for (const call of message.toolCalls ?? []) {
        parts.push({
          functionCall: { name: call.name, args: parseArgumentsObject(call.argumentsRaw) },
        });
      }
      if (parts.length > 0) contents.push({ role: 'model', parts });
    } else {
      const part: GeminiPart = {
        functionResponse: { name: message.name, response: { content: message.content } },
      };
      const last = contents[contents.length - 1];
      const lastIsToolResponses =
        last?.role === 'user' &&
        last.parts.length > 0 &&
        last.parts.every((item) => item.functionResponse !== undefined);
      if (lastIsToolResponses) {
        last.parts.push(part);
      } else {
        contents.push({ role: 'user', parts: [part] });
      }
    }
  }
  return contents;
}

interface GeminiResponseBody {
  candidates?: Array<{
    content?: {
      parts?: GeminiPart[];
    };
  }>;
}

/** Calls Google's Gemini generateContent endpoint with function declarations. */
export async function callGemini(
  apiKey: string,
  request: LlmChatRequest,
  signal: AbortSignal,
): Promise<LlmTurnResult> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`;
  const body: Record<string, unknown> = {
    systemInstruction: { parts: [{ text: request.system }] },
    contents: toGeminiContents(request),
    generationConfig: { temperature: 0.2 },
  };
  if (request.tools.length > 0) {
    body.tools = [
      {
        functionDeclarations: request.tools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          parameters: sanitizeSchemaForGemini(tool.inputSchema),
        })),
      },
    ];
    body.toolConfig = { functionCallingConfig: { mode: 'AUTO' } };
  }

  const response = await fetch(url, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const message = `Gemini request failed with status ${response.status}`;
    if (response.status === 429 || response.status >= 500) throw new TransientLlmError(message);
    throw new Error(message);
  }

  const parsed = (await response.json()) as GeminiResponseBody;
  const parts = parsed.candidates?.[0]?.content?.parts ?? [];
  const textParts: string[] = [];
  const toolCalls: LlmToolCall[] = [];
  let callIndex = 0;
  for (const part of parts) {
    // Gemini 2.5 thinking parts are internal reasoning — never shown or logged.
    if (part.thought === true) continue;
    if (typeof part.text === 'string' && part.text.length > 0) {
      textParts.push(part.text);
    }
    const functionCall = part.functionCall;
    if (functionCall?.name) {
      toolCalls.push({
        id: functionCall.id?.trim() || `gemini_call_${callIndex}`,
        name: functionCall.name,
        argumentsRaw: JSON.stringify(functionCall.args ?? {}),
      });
      callIndex += 1;
    }
  }
  const text = textParts.join('');
  if (toolCalls.length === 0 && !text.trim()) {
    throw new Error('Gemini response had no content parts');
  }
  return { text, toolCalls };
}
