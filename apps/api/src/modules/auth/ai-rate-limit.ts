import type { ConfigService } from '@nestjs/config';
import type { AppEnv } from '../../config/env';
import type { RateLimitRule } from './rate-limit.service';

/** Friendly Vietnamese copy shown by the UI when the AI free-tier limit is hit. */
export const AI_RATE_LIMIT_MESSAGE =
  'Bạn nhắn Milo hơi nhanh rồi. Nghỉ vài phút rồi thử lại nhé — Milo luôn ở đây!';

const MINUTE_MS = 60_000;

/**
 * Per-user AI rate limit, driven by `AI_RATE_LIMIT_MAX` / `AI_RATE_LIMIT_WINDOW_MINUTES` (default
 * 30 requests / 15 minutes). One bucket for chat, report insights, budget suggestions, shopping
 * verdicts and the holiday planner: they all spend the same free-tier quota.
 */
export function aiRateLimitRules(
  config: Pick<ConfigService<AppEnv, true>, 'get'>,
): RateLimitRule[] {
  const limit = config.get('AI_RATE_LIMIT_MAX', { infer: true });
  const windowMinutes = config.get('AI_RATE_LIMIT_WINDOW_MINUTES', { infer: true });
  return [
    {
      bucket: 'ai:user',
      limit,
      windowMs: windowMinutes * MINUTE_MS,
      message: AI_RATE_LIMIT_MESSAGE,
    },
  ];
}
