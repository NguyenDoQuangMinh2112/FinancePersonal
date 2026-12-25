import { sanitizeSchemaForGemini } from '../tool-schema';
import { httpErrorFrom, type LlmHttpError } from './llm-errors';
import { completionLimit } from './openai-compatible';
import { usageField, type LlmChatRequest, type LlmToolCall, type LlmTurnResult } from './types';

/** Google's suggested replacement once gemini-2.5-flash was closed to new keys; GEMINI_MODEL overrides. */
export const GEMINI_DEFAULT_MODEL = 'gemini-3.5-flash-lite';

/** Google's documented stand-in for a tool call another provider made, which has no signature. */
const FOREIGN_CALL_SIGNATURE = 'skip_thought_signature_validator';

interface GeminiPart {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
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
      const calls = message.toolCalls ?? [];
      // Gemini signs only the first of parallel calls, so a step with no signature at all is foreign.
      const foreign = !calls.some((call) => call.thoughtSignature);
      calls.forEach((call, index) => {
        const signature =
          call.thoughtSignature ?? (foreign && index === 0 ? FOREIGN_CALL_SIGNATURE : undefined);
        parts.push({
          functionCall: { name: call.name, args: parseArgumentsObject(call.argumentsRaw) },
          ...(signature ? { thoughtSignature: signature } : {}),
        });
      });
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
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
  };
}

const GEMINI_INVALID_KEY_PATTERN = /API_KEY_INVALID|API key not valid/i;

/** Gemini answers an invalid key with HTTP 400; only the body says so (never logged). */
export async function geminiError(label: string, response: Response): Promise<LlmHttpError> {
  const body = response.status === 400 ? await response.text().catch(() => '') : '';
  return httpErrorFrom(label, response, false, GEMINI_INVALID_KEY_PATTERN.test(body));
}

/** Calls Google's Gemini generateContent endpoint with function declarations. */
export async function callGemini(
  apiKey: string,
  model: string,
  request: LlmChatRequest,
  signal: AbortSignal,
): Promise<LlmTurnResult> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const body: Record<string, unknown> = {
    systemInstruction: { parts: [{ text: request.system }] },
    contents: toGeminiContents(request),
    generationConfig: {
      temperature: 0.2,
      ...(request.maxTokens !== undefined
        ? { maxOutputTokens: completionLimit(request, true) }
        : {}),
    },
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
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    throw await geminiError('Gemini', response);
  }

  const parsed = (await response.json()) as GeminiResponseBody;
  const parts = parsed.candidates?.[0]?.content?.parts ?? [];
  const textParts: string[] = [];
  const toolCalls: LlmToolCall[] = [];
  let callIndex = 0;
  for (const part of parts) {
    // Gemini thinking parts are internal reasoning — never shown or logged.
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
        ...(part.thoughtSignature ? { thoughtSignature: part.thoughtSignature } : {}),
      });
      callIndex += 1;
    }
  }
  const text = textParts.join('');
  if (toolCalls.length === 0 && !text.trim()) {
    throw new Error('Gemini response had no content parts');
  }
  const counts = parsed.usageMetadata;
  // Gemini bills its thinking tokens as output.
  const completionTokens =
    counts?.candidatesTokenCount === undefined && counts?.thoughtsTokenCount === undefined
      ? undefined
      : (counts?.candidatesTokenCount ?? 0) + (counts?.thoughtsTokenCount ?? 0);
  return { text, toolCalls, ...usageField(counts?.promptTokenCount, completionTokens) };
}
