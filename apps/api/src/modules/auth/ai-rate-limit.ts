import type { ConfigService } from '@nestjs/config';
import type { AppEnv } from '../../config/env';
import type { RateLimitRule } from './rate-limit.service';

/** Friendly Vietnamese copy shown by the UI when the AI free-tier limit is hit. */
export const AI_RATE_LIMIT_MESSAGE =
  'Bạn nhắn Milo hơi nhanh rồi. Nghỉ vài phút rồi thử lại nhé — Milo luôn ở đây!';

const MINUTE_MS = 60_000;

/**
 * Per-user AI rate-limit rules, driven by `AI_RATE_LIMIT_MAX` /
 * `AI_RATE_LIMIT_WINDOW_MINUTES` (default 30 requests / 15 minutes). Shared by
 * `POST /ai/chat/stream` and `POST /events/ai-plan-holiday` so one free-tier
 * budget covers every LLM-backed endpoint.
 */
export function aiRateLimitRules(
  config: Pick<ConfigService<AppEnv, true>, 'get'>,
  bucket: string,
): RateLimitRule[] {
  const limit = config.get('AI_RATE_LIMIT_MAX', { infer: true });
  const windowMinutes = config.get('AI_RATE_LIMIT_WINDOW_MINUTES', { infer: true });
  return [
    {
      bucket,
      limit,
      windowMs: windowMinutes * MINUTE_MS,
      message: AI_RATE_LIMIT_MESSAGE,
    },
  ];
}
