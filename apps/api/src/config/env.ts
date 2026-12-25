import { z } from 'zod';
import { LLM_PROVIDER_NAMES } from '../modules/ai/llm/types';

const booleanString = (defaultValue: boolean) =>
  z
    .enum(['true', 'false'])
    .default(defaultValue ? 'true' : 'false')
    .transform((value) => value === 'true');

const optionalString = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().min(1).optional(),
);

const stringWithDefault = (defaultValue: string) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().min(1).default(defaultValue),
  );

const postgresUrl = z
  .string()
  .min(1, 'DATABASE_URL is required')
  .refine(
    (value) => value.startsWith('postgresql://') || value.startsWith('postgres://'),
    'DATABASE_URL must be a PostgreSQL connection string',
  );

const httpOrigin = z
  .string()
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'WEB_ORIGIN must be a valid http(s) URL')
  .transform((value) => new URL(value).origin);

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: postgresUrl,
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  ACCESS_TOKEN_TTL: z
    .string()
    .regex(/^\d+[smhd]$/, 'ACCESS_TOKEN_TTL must be a duration such as 15m')
    .default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  REFRESH_COOKIE_NAME: z.string().min(1).max(64).default('finmate_rt'),
  COOKIE_SECURE: booleanString(false),
  WEB_ORIGIN: httpOrigin,
  UPLOAD_DIR: z.string().min(1).default('./uploads'),
  MAX_UPLOAD_BYTES: z.coerce.number().int().positive().max(52_428_800).default(5_242_880),
  SEED_DEMO_DATA: booleanString(false),

  // --- FinMate Assistant (expense-capture agent) ---
  AGENT_PROVIDER: z.enum(['rules', 'openai', 'gemini', 'ollama']).default('rules'),
  AGENT_FALLBACK_PROVIDER: z.enum(['rules', 'none']).default('rules'),
  AGENT_TIMEOUT_MS: z.coerce.number().int().min(500).max(60_000).default(15_000),
  AGENT_MAX_DRAFTS_PER_CAPTURE: z.coerce.number().int().min(1).max(50).default(20),
  AGENT_DRAFT_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),
  TRANSCRIPTION_PROVIDER: z.enum(['none', 'openai', 'gemini', 'local']).default('none'),

  // --- Milo AI agent LLM gateway (optional; falls back to the rules parser when absent) ---
  GROQ_CLOUD_API_KEY: z.string().min(1).optional(),
  GEMINI_API_KEY: z.string().min(1).optional(),
  OPENROUTER_API_KEY: z.string().min(1).optional(),
  // Legacy local .env alias used before the key was standardized as OPENROUTER_API_KEY.
  OPEN_ROUTER: z.string().min(1).optional(),
  // Groq's free/developer tier model lineup changes over time (e.g. llama-3.3-70b-versatile
  // was removed in favor of the gpt-oss line); keep the model configurable instead of hardcoded.
  GROQ_MODEL: z.string().min(1).default('openai/gpt-oss-120b'),
  // OpenRouter model slug; `openrouter/free` picks a free model automatically.
  OPENROUTER_MODEL: z.string().min(1).default('openrouter/free'),
  // Google retires Gemini models for new keys (gemini-2.5-flash now answers 404 "no longer
  // available to new users"); unset means GEMINI_DEFAULT_MODEL in gemini.provider.ts.
  GEMINI_MODEL: z.string().min(1).optional(),
  // Cloudflare Workers AI: chat needs both the token ("Workers AI" permission) and the account id.
  CLOUDFLARE_API_TOKEN: optionalString,
  CLOUDFLARE_ACCOUNT_ID: optionalString,
  CLOUDFLARE_CHAT_MODEL: stringWithDefault('@cf/zai-org/glm-4.7-flash'),
  // Not used by Milo's chat yet: the `cloudflare-reasoning` lane of `pnpm eval:llm`.
  CLOUDFLARE_REASONING_MODEL: stringWithDefault('@cf/openai/gpt-oss-120b'),
  CLOUDFLARE_EMBEDDING_MODEL: stringWithDefault('@cf/baai/bge-m3'),
  // Mistral chat only, never its OCR API. Turn off "Anonymous improvement data" first.
  MISTRAL_API_KEY: optionalString,
  MISTRAL_MODEL: stringWithDefault('mistral-small-latest'),
  // Tried first for conversation titles. Not in the chat cascade by default: 30-day retention.
  REQUESTY_API_KEY: optionalString,
  REQUESTY_MODEL: stringWithDefault('google/gemma-4-31b-it'),
  // Order of the "auto" cascade; a provider without a key is skipped, `rules` always ends it.
  LLM_FALLBACK_ORDER: stringWithDefault('groq,cloudflare,mistral,gemini,openrouter,rules')
    .transform((value) => [...new Set(value.split(',').map((name) => name.trim().toLowerCase()))])
    .pipe(z.array(z.enum(LLM_PROVIDER_NAMES))),
  // "auto" follows LLM_FALLBACK_ORDER; force a single step for cost control, demos, or when a
  // provider's quota is temporarily exhausted. "rules" makes no AI network call at all.
  MILO_LLM_PROVIDER: z.enum(['auto', ...LLM_PROVIDER_NAMES]).default('auto'),
  MILO_LLM_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(60_000).default(12_000),
  // Whole Milo chat turn, every LLM and tool step included; then it answers with what it has.
  AI_TURN_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(30_000).default(25_000),
  // Free-tier protection, per user: one budget shared by every AI endpoint.
  AI_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(10_000).default(30),
  AI_RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().min(1).max(1_440).default(15),
  // Notification + Email Digest scheduler tick in minutes (unset: 5 and 15). Dividing 60 keeps the
  // hourly recurring job and 6-hourly attachment clean-up on the same database wake-ups.
  SCHEDULER_INTERVAL_MINUTES: z.coerce
    .number()
    .int()
    .min(1)
    .max(60)
    .refine((minutes) => 60 % minutes === 0, 'SCHEDULER_INTERVAL_MINUTES must divide 60')
    .optional(),

  // --- D21 external notifications (all disabled by default; in-app is always on) ---
  NOTIFY_WEB_PUSH_ENABLED: booleanString(false),
  VAPID_PUBLIC_KEY: optionalString,
  VAPID_PRIVATE_KEY: optionalString,
  VAPID_SUBJECT: optionalString,
  NOTIFY_EMAIL_ENABLED: booleanString(false),
  EMAIL_PROVIDER: z.enum(['none', 'smtp', 'resend']).default('none'),
  EMAIL_FROM: optionalString,
  SMTP_URL: optionalString,
  RESEND_API_KEY: optionalString,
  NOTIFY_ZALO_ENABLED: booleanString(false),
  ZALO_APP_ID: optionalString,
  ZALO_APP_SECRET: optionalString,
  ZALO_OA_ID: optionalString,
  ZALO_ZNS_TEMPLATE_ID: optionalString,
  ZALO_OA_LINK_URL: optionalString,
});

export type AppEnv = z.infer<typeof envSchema>;

/**
 * Validates the merged environment (process.env + env files) and fails fast with a
 * readable message that lists keys and problems only — never values or secrets.
 */
export function validateEnv(config: Record<string, unknown>): AppEnv {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return result.data;
}
