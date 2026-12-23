import { describe, expect, it } from 'vitest';
import { RateLimitService } from './rate-limit.service';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const T0 = 1_000_000;

function rejection(consume: () => void): unknown {
  try {
    consume();
  } catch (error) {
    return error;
  }
  return null;
}

describe('RateLimitService buckets', () => {
  it('allows `limit` hits per window per user and bucket, then 429 with Retry-After', () => {
    const limiter = new RateLimitService();
    for (let hit = 0; hit < 5; hit += 1) {
      limiter.consumeBucket('notifications:test', 'user-1', 5, MINUTE, undefined, T0 + hit * 1000);
    }
    expect(
      rejection(() =>
        limiter.consumeBucket('notifications:test', 'user-1', 5, MINUTE, undefined, T0 + 10_000),
      ),
    ).toMatchObject({ status: 429, code: 'RATE_LIMITED', headers: { 'Retry-After': '50' } });

    // Other users and other buckets keep their own counters.
    limiter.consumeBucket('notifications:test', 'user-2', 5, MINUTE, undefined, T0 + 10_000);
    limiter.consumeBucket('notifications:zalo-link', 'user-1', 5, MINUTE, undefined, T0 + 10_000);
    // The oldest hit slides out of the window after a minute.
    limiter.consumeBucket('notifications:test', 'user-1', 5, MINUTE, undefined, T0 + MINUTE);
  });

  it('checks every rule before recording any, so a request rejected by one rule costs nothing', () => {
    const limiter = new RateLimitService();
    const rules = [
      { bucket: 'ai:minute', limit: 10, windowMs: MINUTE },
      { bucket: 'ai:day', limit: 2, windowMs: DAY },
    ];
    limiter.consumeRules('user-1', rules, T0);
    limiter.consumeRules('user-1', rules, T0 + 1);
    expect(rejection(() => limiter.consumeRules('user-1', rules, T0 + 2))).toMatchObject({
      status: 429,
    });

    // Only the two accepted requests count against the per-minute rule: 8 more fit, the 11th does not.
    for (let hit = 0; hit < 8; hit += 1) {
      limiter.consumeBucket('ai:minute', 'user-1', 10, MINUTE, undefined, T0 + 3 + hit);
    }
    expect(
      rejection(() => limiter.consumeBucket('ai:minute', 'user-1', 10, MINUTE, undefined, T0 + 20)),
    ).toMatchObject({ status: 429 });
  });

  it('reset() clears every bucket', () => {
    const limiter = new RateLimitService();
    limiter.consumeBucket('notifications:test', 'user-1', 1, MINUTE, undefined, T0);
    limiter.reset();
    expect(
      rejection(() =>
        limiter.consumeBucket('notifications:test', 'user-1', 1, MINUTE, undefined, T0 + 1),
      ),
    ).toBeNull();
  });
});
