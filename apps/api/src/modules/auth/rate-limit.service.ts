import { Injectable } from '@nestjs/common';
import { API_ERROR_CODES } from '@finmate/contracts';
import { ApiError } from '../../common/api-error';

interface WindowEntry {
  timestamps: number[];
}

const HOUR_MS = 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const REGISTER_LIMIT = 5;
const LOGIN_FAILURE_LIMIT = 10;

const DEFAULT_LIMIT_MESSAGE = 'Too many requests. Try again later.';

function rateLimited(entry: WindowEntry, windowMs: number, now: number, message: string): ApiError {
  const oldest = entry.timestamps[0] ?? now;
  const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
  return new ApiError(429, API_ERROR_CODES.RATE_LIMITED, message, undefined, {
    'Retry-After': String(retryAfterSeconds),
  });
}

export interface RateLimitRule {
  /** Bucket name; combined with the caller key so different endpoints never collide. */
  bucket: string;
  limit: number;
  windowMs: number;
  message?: string;
}

/**
 * In-memory sliding-window limiter for auth and next-phase endpoints. Sufficient
 * for a single-process API deployment; tests can reset it between scenarios.
 */
@Injectable()
export class RateLimitService {
  private readonly registrations = new Map<string, WindowEntry>();
  private readonly loginFailures = new Map<string, WindowEntry>();
  private readonly buckets = new Map<string, WindowEntry>();

  reset(): void {
    this.registrations.clear();
    this.loginFailures.clear();
    this.buckets.clear();
  }

  /** Generic per-user/bucket limiter (429 RATE_LIMITED with Retry-After). */
  consumeBucket(
    bucket: string,
    key: string,
    limit: number,
    windowMs: number,
    message = DEFAULT_LIMIT_MESSAGE,
    now = Date.now(),
  ): void {
    this.consumeRules(key, [{ bucket, limit, windowMs, message }], now);
  }

  /**
   * Applies several rules (e.g. per-minute and per-day) atomically: every rule is
   * checked before any is recorded, so a request rejected by one rule costs nothing.
   */
  consumeRules(key: string, rules: RateLimitRule[], now = Date.now()): void {
    const entries = rules.map((rule) => {
      const entry = this.prune(this.buckets, `${rule.bucket}:${key}`, rule.windowMs, now);
      if (entry.timestamps.length >= rule.limit) {
        throw rateLimited(entry, rule.windowMs, now, rule.message ?? DEFAULT_LIMIT_MESSAGE);
      }
      return entry;
    });
    for (const entry of entries) entry.timestamps.push(now);
  }

  consumeRegistration(ip: string, now = Date.now()): void {
    this.consume(
      this.registrations,
      ip,
      REGISTER_LIMIT,
      HOUR_MS,
      now,
      'Too many registration attempts.',
    );
  }

  assertLoginAllowed(email: string, now = Date.now()): void {
    const entry = this.prune(this.loginFailures, email, LOGIN_WINDOW_MS, now);
    if (entry.timestamps.length >= LOGIN_FAILURE_LIMIT) {
      const oldest = entry.timestamps[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + LOGIN_WINDOW_MS - now) / 1000));
      throw new ApiError(
        429,
        API_ERROR_CODES.RATE_LIMITED,
        'Too many failed login attempts. Try again later.',
        undefined,
        { 'Retry-After': String(retryAfterSeconds) },
      );
    }
  }

  recordLoginFailure(email: string, now = Date.now()): void {
    const entry = this.prune(this.loginFailures, email, LOGIN_WINDOW_MS, now);
    entry.timestamps.push(now);
  }

  clearLoginFailures(email: string): void {
    this.loginFailures.delete(email);
  }

  private consume(
    map: Map<string, WindowEntry>,
    key: string,
    limit: number,
    windowMs: number,
    now: number,
    message: string,
  ): void {
    const entry = this.prune(map, key, windowMs, now);
    if (entry.timestamps.length >= limit) throw rateLimited(entry, windowMs, now, message);
    entry.timestamps.push(now);
  }

  private prune(
    map: Map<string, WindowEntry>,
    key: string,
    windowMs: number,
    now: number,
  ): WindowEntry {
    const existing = map.get(key) ?? { timestamps: [] };
    existing.timestamps = existing.timestamps.filter((estamp) => now - estamp < windowMs);
    map.set(key, existing);
    return existing;
  }
}
