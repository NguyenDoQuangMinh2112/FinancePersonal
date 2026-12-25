import { z } from 'zod';
import { MiloMoodSchema, type MiloMood } from '@finmate/contracts';

export const LLM_PROVIDER_NAMES = [
  'groq',
  'cloudflare',
  'mistral',
  'gemini',
  'openrouter',
  'requesty',
  'rules',
] as const;
export type LlmProviderName = (typeof LLM_PROVIDER_NAMES)[number];
export type LlmChatProviderName = Exclude<LlmProviderName, 'rules'>;

/** Normalized tool definition advertised to Groq (OpenAI-style) and Gemini (sanitized). */
export interface LlmToolSpec {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

/** Normalized function/tool call requested by a provider. */
export interface LlmToolCall {
  id: string;
  name: string;
  /** Raw JSON string as produced by the model (may be invalid JSON — the loop feeds that error back). */
  argumentsRaw: string;
  /** Gemini 3 opaque signature: it must go back with the call, or the next Gemini request is a 400. */
  thoughtSignature?: string;
}

/** Provider-agnostic chat history turn (system prompt is passed separately). */
export type LlmMessage =
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string; toolCalls?: LlmToolCall[] }
  | { role: 'tool'; toolCallId: string; name: string; content: string };

/** What a gateway call is for; logged so tokens can be added up per feature. */
export type LlmFeature =
  | 'milo_chat'
  | 'intent_classify'
  | 'conversation_title'
  | 'report_insights'
  | 'budget_suggest'
  | 'shopping_evaluate'
  | 'holiday_plan'
  | 'eval';

export interface LlmChatRequest {
  feature: LlmFeature;
  system: string;
  messages: LlmMessage[];
  tools: LlmToolSpec[];
  /** Length of the visible answer, for calls that need far less than a chat turn. */
  maxTokens?: number;
}

/** Tokens one provider call used, as the provider reported them (reasoning counts as output). */
export interface LlmUsage {
  promptTokens: number;
  completionTokens: number;
}

/** One model turn: either tool calls to execute, or a final text answer (`toolCalls` empty). */
export interface LlmTurnResult {
  text: string;
  toolCalls: LlmToolCall[];
  /** Absent when the provider reported no usage. */
  usage?: LlmUsage;
  /** Tokens left in the provider's current rate-limit window (Groq only). */
  remainingTokens?: number;
}

/** `{ usage }` to spread into a turn result, or nothing when the provider sent no counts. */
export function usageField(
  promptTokens: number | undefined,
  completionTokens: number | undefined,
): { usage?: LlmUsage } {
  if (typeof promptTokens !== 'number' && typeof completionTokens !== 'number') return {};
  return { usage: { promptTokens: promptTokens ?? 0, completionTokens: completionTokens ?? 0 } };
}

/** How the gateway got to a provider. Names and reason codes only, safe to log. */
export interface LlmRouting {
  /** Providers called, in order; the last one answered (`rules` when none did). */
  fallbackChain: LlmProviderName[];
  /** Providers not called because they were cooling down. */
  skippedProviders: LlmChatProviderName[];
  /** `cooldown` for a skipped provider, else why its call failed; null when the first answered. */
  fallbackReason: string | null;
}

/** Gateway result: `rules` / `turn: null` means every LLM failed and the caller must run the rules fallback. */
export interface LlmGenerateOutcome {
  provider: LlmProviderName;
  model: string | null;
  turn: LlmTurnResult | null;
  routing?: LlmRouting;
  /** Cloudflare only: estimated from the price list, not billed usage. */
  estimatedNeurons?: number;
}

export const llmFinalJsonSchema = z.object({
  replyVi: z.string().trim().min(1).max(1000),
  miloMood: MiloMoodSchema.optional(),
});

/**
 * Final answers are normally plain text. If a provider still wraps the reply in
 * JSON (`{ "replyVi": "...", "miloMood": "..." }`, optionally fenced), extract
 * the text and optional mood; otherwise return the text as-is.
 */
export function normalizeFinalAnswer(raw: string): { text: string; mood?: MiloMood } {
  const trimmed = raw.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (unfenced.startsWith('{') && unfenced.endsWith('}')) {
    try {
      const parsed = llmFinalJsonSchema.safeParse(JSON.parse(unfenced));
      if (parsed.success) {
        return {
          text: parsed.data.replyVi,
          ...(parsed.data.miloMood ? { mood: parsed.data.miloMood } : {}),
        };
      }
    } catch {
      // Not JSON — fall through to plain text.
    }
  }
  return { text: trimmed };
}
