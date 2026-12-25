import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProviderCircuitBreaker } from './circuit-breaker';
import { LlmHttpError } from './llm-errors';

const MODEL = 'm';

/** Seconds until the breaker lets the provider through again. */
function cooldownSeconds(breaker: ProviderCircuitBreaker): number {
  const start = Date.now();
  let seconds = 0;
  while (breaker.isOpen('p', MODEL)) {
    seconds += 1;
    vi.setSystemTime(start + seconds * 1000);
  }
  vi.setSystemTime(start);
  return seconds;
}

describe('ProviderCircuitBreaker', () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-24T23:50:00Z') }));
  afterEach(() => vi.useRealTimers());

  it.each([
    ['429 with retry-after', new LlmHttpError('x', 429, 12_000), 12],
    ['429 without retry-after', new LlmHttpError('x', 429), 60],
    ['daily quota: until 00:00 UTC', new LlmHttpError('x', 429, undefined, true), 600],
    ['rejected key', new LlmHttpError('x', 401), 300],
    ['payment required', new LlmHttpError('x', 402), 300],
    ['bad request', new LlmHttpError('x', 400), 0],
    ['invalid key named in a 400 body', new LlmHttpError('x', 400, undefined, false, true), 300],
  ])('%s', (_name, error, seconds) => {
    const breaker = new ProviderCircuitBreaker();
    breaker.recordFailure('p', MODEL, error);
    expect(cooldownSeconds(breaker)).toBe(seconds);
    expect(breaker.isOpen('p', 'another model')).toBe(false);
  });

  it('opens on the second consecutive 5xx or timeout, doubling up to 5 minutes', () => {
    const breaker = new ProviderCircuitBreaker();
    const timeout = new DOMException('aborted', 'AbortError');
    const seconds = [new LlmHttpError('x', 503), timeout, timeout, timeout, timeout].map(
      (error) => {
        breaker.recordFailure('p', MODEL, error);
        return cooldownSeconds(breaker);
      },
    );
    expect(seconds).toEqual([0, 60, 120, 240, 300]);

    breaker.recordSuccess('p', MODEL);
    breaker.recordFailure('p', MODEL, timeout);
    expect(breaker.isOpen('p', MODEL)).toBe(false);
  });
});
