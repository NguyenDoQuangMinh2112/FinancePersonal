import { z } from 'zod';
import { dateOnlySchema } from './dates';
import { positiveMoneySchema } from './money';

/** FinMate Assistant (expense-capture agent) shared contracts and limits. */

export const AGENT_INPUT_TYPES = ['TEXT', 'VOICE'] as const;
export type AgentInputType = (typeof AGENT_INPUT_TYPES)[number];
export const agentInputTypeSchema = z.enum(AGENT_INPUT_TYPES);

export const AGENT_CAPTURE_STATUSES = ['PENDING', 'CONFIRMED', 'DISCARDED', 'EXPIRED'] as const;
export type AgentCaptureStatus = (typeof AGENT_CAPTURE_STATUSES)[number];
export const agentCaptureStatusSchema = z.enum(AGENT_CAPTURE_STATUSES);

export const AGENT_DRAFT_TYPES = ['INCOME', 'EXPENSE'] as const;
export type AgentDraftType = (typeof AGENT_DRAFT_TYPES)[number];
export const agentDraftTypeSchema = z.enum(AGENT_DRAFT_TYPES);

export const AGENT_PROVIDERS = ['rules', 'openai', 'gemini', 'ollama'] as const;
export type AgentProviderName = (typeof AGENT_PROVIDERS)[number];
export const agentProviderSchema = z.enum(AGENT_PROVIDERS);

export const AGENT_MAX_INPUT_CHARS = 2000;
export const AGENT_MAX_DRAFTS_PER_CAPTURE = 20;
export const AGENT_DRAFT_TTL_HOURS = 24;
export const AGENT_DEFAULT_TIMEOUT_MS = 15000;
export const AGENT_MAX_DESCRIPTION_CHARS = 200;
export const AGENT_DEFAULT_LOCALE = 'vi-VN';

/** Body for `POST /api/v1/assistant/captures`. */
export const agentCaptureInputSchema = z.object({
  text: z.string().trim().min(1).max(AGENT_MAX_INPUT_CHARS),
  inputType: agentInputTypeSchema.default('TEXT'),
});

export type AgentCaptureInput = z.infer<typeof agentCaptureInputSchema>;

/** Editable draft-item fields while a capture is PENDING. */
export const agentDraftItemUpdateSchema = z
  .object({
    type: agentDraftTypeSchema.optional(),
    amount: positiveMoneySchema.optional(),
    transactionDate: dateOnlySchema.optional(),
    description: z.string().trim().min(1).max(AGENT_MAX_DESCRIPTION_CHARS).optional(),
    categoryId: z.uuid().nullable().optional(),
    accountId: z.uuid().nullable().optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: 'At least one editable field is required',
  });

export type AgentDraftItemUpdate = z.infer<typeof agentDraftItemUpdateSchema>;

/**
 * Structured output every ExpenseParserProvider must return (validated before use).
 * Money is always a canonical 2-decimal string; confidence is 0..1.
 */
export const agentDraftSuggestionSchema = z.object({
  type: agentDraftTypeSchema,
  amount: positiveMoneySchema,
  transactionDate: dateOnlySchema,
  description: z.string().trim().min(1).max(AGENT_MAX_DESCRIPTION_CHARS).nullable(),
  categoryNameSuggestion: z.string().trim().min(1).max(60).nullable(),
  accountNameSuggestion: z.string().trim().min(1).max(80).nullable(),
  confidence: z.number().min(0).max(1),
  needsReview: z.boolean(),
  warnings: z.array(z.string().trim().min(1).max(200)).max(5),
});

export type AgentDraftSuggestion = z.infer<typeof agentDraftSuggestionSchema>;

export const agentParseResultSchema = z.object({
  drafts: z.array(agentDraftSuggestionSchema).max(AGENT_MAX_DRAFTS_PER_CAPTURE),
  message: z.string().trim().min(1).max(500).nullable(),
});

export type AgentParseResult = z.infer<typeof agentParseResultSchema>;
