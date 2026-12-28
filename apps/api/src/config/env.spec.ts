import { describe, expect, it } from 'vitest';
import { envSchema, validateEnv } from './env';

const baseEnv = {
  DATABASE_URL: 'postgresql://finmate:secret@localhost:5432/finmate?schema=public',
  JWT_ACCESS_SECRET: '0123456789abcdef0123456789abcdef',
  WEB_ORIGIN: 'http://localhost:8080',
};

describe('envSchema / validateEnv', () => {
  it('applies safe defaults when only required variables are present', () => {
    const env = validateEnv(baseEnv);

    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
    expect(env.LOG_LEVEL).toBe('info');
    expect(env.ACCESS_TOKEN_TTL).toBe('15m');
    expect(env.REFRESH_TOKEN_TTL_DAYS).toBe(30);
    expect(env.REFRESH_COOKIE_NAME).toBe('finmate_rt');
    expect(env.COOKIE_SECURE).toBe(false);
    expect(env.UPLOAD_DIR).toBe('./uploads');
    expect(env.MAX_UPLOAD_BYTES).toBe(5_242_880);
    expect(env.SEED_DEMO_DATA).toBe(false);
    expect(env.AGENT_PROVIDER).toBe('rules');
    expect(env.AGENT_FALLBACK_PROVIDER).toBe('rules');
    expect(env.AGENT_TIMEOUT_MS).toBe(15_000);
    expect(env.AGENT_MAX_DRAFTS_PER_CAPTURE).toBe(20);
    expect(env.AGENT_DRAFT_TTL_HOURS).toBe(24);
    expect(env.TRANSCRIPTION_PROVIDER).toBe('none');
    expect(env.OPENROUTER_MODEL).toBe('openrouter/free');
    expect(env.SCHEDULER_INTERVAL_MINUTES).toBeUndefined();
    expect(env.AI_TURN_TIMEOUT_MS).toBe(25_000);
  });

  it('treats blank LLM keys and models copied from .env.example as unset', () => {
    const env = validateEnv({
      ...baseEnv,
      GROQ_CLOUD_API_KEY: '',
      GEMINI_API_KEY: '',
      OPENROUTER_API_KEY: '',
      OPEN_ROUTER: '',
      GEMINI_MODEL: '',
      GROQ_MODEL: '',
      OPENROUTER_MODEL: '',
    });

    expect(env.GROQ_CLOUD_API_KEY).toBeUndefined();
    expect(env.GEMINI_API_KEY).toBeUndefined();
    expect(env.OPENROUTER_API_KEY).toBeUndefined();
    expect(env.GROQ_MODEL).toBe('openai/gpt-oss-120b');
    expect(env.OPENROUTER_MODEL).toBe('openrouter/free');
  });

  it('caps a whole Milo turn at 30 seconds', () => {
    expect(validateEnv({ ...baseEnv, AI_TURN_TIMEOUT_MS: '30000' }).AI_TURN_TIMEOUT_MS).toBe(
      30_000,
    );
    expect(() => validateEnv({ ...baseEnv, AI_TURN_TIMEOUT_MS: '30001' })).toThrow();
  });

  it('strips unknown variables such as Compose-only POSTGRES_* keys', () => {
    const parsed = envSchema.parse({ ...baseEnv, POSTGRES_PASSWORD: 'not-for-the-api' });
    expect(Object.keys(parsed)).not.toContain('POSTGRES_PASSWORD');
  });

  it('parses typed values from strings', () => {
    const env = validateEnv({
      ...baseEnv,
      NODE_ENV: 'production',
      PORT: '8080',
      LOG_LEVEL: 'warn',
      COOKIE_SECURE: 'true',
      SEED_DEMO_DATA: 'true',
      MAX_UPLOAD_BYTES: '1024',
      REFRESH_TOKEN_TTL_DAYS: '7',
      AGENT_PROVIDER: 'openai',
      AGENT_FALLBACK_PROVIDER: 'none',
      AGENT_TIMEOUT_MS: '8000',
      AGENT_MAX_DRAFTS_PER_CAPTURE: '10',
      AGENT_DRAFT_TTL_HOURS: '12',
      TRANSCRIPTION_PROVIDER: 'openai',
      SCHEDULER_INTERVAL_MINUTES: '20',
    });

    expect(env.NODE_ENV).toBe('production');
    expect(env.PORT).toBe(8080);
    expect(env.LOG_LEVEL).toBe('warn');
    expect(env.COOKIE_SECURE).toBe(true);
    expect(env.SEED_DEMO_DATA).toBe(true);
    expect(env.MAX_UPLOAD_BYTES).toBe(1024);
    expect(env.REFRESH_TOKEN_TTL_DAYS).toBe(7);
    expect(env.AGENT_PROVIDER).toBe('openai');
    expect(env.AGENT_FALLBACK_PROVIDER).toBe('none');
    expect(env.AGENT_TIMEOUT_MS).toBe(8000);
    expect(env.AGENT_MAX_DRAFTS_PER_CAPTURE).toBe(10);
    expect(env.AGENT_DRAFT_TTL_HOURS).toBe(12);
    expect(env.TRANSCRIPTION_PROVIDER).toBe('openai');
    expect(env.SCHEDULER_INTERVAL_MINUTES).toBe(20);
  });

  it('normalizes WEB_ORIGIN to its origin', () => {
    expect(
      envSchema.parse({ ...baseEnv, WEB_ORIGIN: 'https://finmate.example/app/' }).WEB_ORIGIN,
    ).toBe('https://finmate.example');
  });

  it('reports all missing required variables without leaking values', () => {
    expect(() => validateEnv({})).toThrow('Invalid environment configuration');
    try {
      validateEnv({});
    } catch (error) {
      const message = (error as Error).message;
      expect(message).toContain('DATABASE_URL');
      expect(message).toContain('JWT_ACCESS_SECRET');
      expect(message).toContain('WEB_ORIGIN');
    }
  });

  it('never includes submitted secret values in the error message', () => {
    const weakSecret = 'too-short-secret-value';
    let message = '';
    try {
      validateEnv({ ...baseEnv, JWT_ACCESS_SECRET: weakSecret });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('JWT_ACCESS_SECRET');
    expect(message).not.toContain(weakSecret);
  });

  it('rejects a JWT secret shorter than 32 characters', () => {
    expect(envSchema.safeParse({ ...baseEnv, JWT_ACCESS_SECRET: 'a'.repeat(31) }).success).toBe(
      false,
    );
    expect(envSchema.safeParse({ ...baseEnv, JWT_ACCESS_SECRET: 'a'.repeat(32) }).success).toBe(
      true,
    );
  });

  it('rejects non-PostgreSQL database URLs', () => {
    expect(
      envSchema.safeParse({ ...baseEnv, DATABASE_URL: 'mysql://user:pass@localhost:3306/db' })
        .success,
    ).toBe(false);
    expect(
      envSchema.safeParse({ ...baseEnv, DATABASE_URL: 'postgres://user:pass@localhost:5432/db' })
        .success,
    ).toBe(true);
  });

  it.each(['not-a-url', 'ftp://finmate.example', 'javascript:alert(1)', ''])(
    'rejects invalid WEB_ORIGIN %j',
    (webOrigin) => {
      expect(envSchema.safeParse({ ...baseEnv, WEB_ORIGIN: webOrigin }).success).toBe(false);
    },
  );

  it.each([
    { PORT: '0' },
    { PORT: '70000' },
    { PORT: 'abc' },
    { COOKIE_SECURE: 'yes' },
    { SEED_DEMO_DATA: '1' },
    { LOG_LEVEL: 'verbose' },
    { ACCESS_TOKEN_TTL: '900' },
    { REFRESH_TOKEN_TTL_DAYS: '0' },
    { MAX_UPLOAD_BYTES: '-1' },
    { NODE_ENV: 'staging' },
    { UPLOAD_DIR: '' },
    { AGENT_PROVIDER: 'claude' },
    { AGENT_FALLBACK_PROVIDER: 'openai' },
    { AGENT_TIMEOUT_MS: '100' },
    { AGENT_MAX_DRAFTS_PER_CAPTURE: '0' },
    { AGENT_DRAFT_TTL_HOURS: '0' },
    { TRANSCRIPTION_PROVIDER: 'whisper' },
    { SCHEDULER_INTERVAL_MINUTES: '0' },
    { SCHEDULER_INTERVAL_MINUTES: '25' },
    { SCHEDULER_INTERVAL_MINUTES: '120' },
  ])('rejects invalid override %j', (override) => {
    expect(envSchema.safeParse({ ...baseEnv, ...override }).success).toBe(false);
  });

  it('parses LLM_FALLBACK_ORDER, treating blank .env lines as unset', () => {
    const blank = validateEnv({
      ...baseEnv,
      CLOUDFLARE_API_TOKEN: '',
      CLOUDFLARE_CHAT_MODEL: '',
      MISTRAL_API_KEY: ' ',
      LLM_FALLBACK_ORDER: '',
    });
    expect(blank.CLOUDFLARE_API_TOKEN).toBeUndefined();
    expect(blank.MISTRAL_API_KEY).toBeUndefined();
    expect(blank.CLOUDFLARE_CHAT_MODEL).toBe('@cf/zai-org/glm-4.7-flash');
    expect(blank.LLM_FALLBACK_ORDER).toEqual([
      'groq',
      'cloudflare',
      'mistral',
      'gemini',
      'openrouter',
      'rules',
    ]);
    expect(
      validateEnv({ ...baseEnv, LLM_FALLBACK_ORDER: ' Mistral, groq,mistral' }).LLM_FALLBACK_ORDER,
    ).toEqual(['mistral', 'groq']);
    expect(() => validateEnv({ ...baseEnv, LLM_FALLBACK_ORDER: 'groq,openai' })).toThrow();
  });
});
