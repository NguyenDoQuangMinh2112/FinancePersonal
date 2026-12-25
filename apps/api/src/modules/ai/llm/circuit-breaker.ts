import { failureReason, LlmHttpError, type LlmFailureReason } from './llm-errors';

const BASE_COOLDOWN_MS = 60_000;
const MAX_BACKOFF_MS = 5 * 60_000;
const FAILURES_TO_OPEN = 2;

interface CircuitState {
  cooldownUntil: number;
  consecutiveFailures: number;
  lastErrorReason: LlmFailureReason;
}

function nextUtcMidnight(now: number): number {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1);
}

/**
 * Per-(provider, model) cooldown, so a rate-limited or failing provider is skipped at once
 * instead of costing every turn a timeout.
 * shortcut: in-memory, so each API instance learns on its own; share it once there are several.
 */
export class ProviderCircuitBreaker {
  private readonly states = new Map<string, CircuitState>();

  isOpen(provider: string, model: string): boolean {
    const state = this.states.get(`${provider}:${model}`);
    return state !== undefined && state.cooldownUntil > Date.now();
  }

  recordSuccess(provider: string, model: string): void {
    this.states.delete(`${provider}:${model}`);
  }

  recordFailure(provider: string, model: string, error: unknown): LlmFailureReason {
    const key = `${provider}:${model}`;
    const now = Date.now();
    const previous = this.states.get(key);
    const reason = failureReason(error);
    let consecutiveFailures = previous?.consecutiveFailures ?? 0;
    let cooldownUntil = previous?.cooldownUntil ?? 0;
    if (reason === 'daily_quota') {
      cooldownUntil = nextUtcMidnight(now);
    } else if (reason === 'rate_limited') {
      cooldownUntil = now + ((error as LlmHttpError).retryAfterMs ?? BASE_COOLDOWN_MS);
    } else if (reason === 'key_rejected') {
      cooldownUntil = now + MAX_BACKOFF_MS;
    } else if (reason === 'server_error' || reason === 'timeout') {
      consecutiveFailures += 1;
      if (consecutiveFailures >= FAILURES_TO_OPEN) {
        const backoff = BASE_COOLDOWN_MS * 2 ** (consecutiveFailures - FAILURES_TO_OPEN);
        cooldownUntil = now + Math.min(backoff, MAX_BACKOFF_MS);
      }
    }
    this.states.set(key, { cooldownUntil, consecutiveFailures, lastErrorReason: reason });
    return reason;
  }
}
