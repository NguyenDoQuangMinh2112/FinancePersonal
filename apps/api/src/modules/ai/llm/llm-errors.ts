/** Why a provider call failed; the only failure text that reaches logs (never a body or prompt). */
export type LlmFailureReason =
  | 'daily_quota'
  | 'rate_limited'
  | 'server_error'
  | 'timeout'
  | 'key_rejected'
  | 'http_error'
  | 'bad_response'
  /** The caller stopped waiting (user left, turn out of time): says nothing about the provider. */
  | 'aborted';

/** A provider answered with a non-2xx status. */
export class LlmHttpError extends Error {
  constructor(
    label: string,
    readonly status: number,
    /** From `retry-after`, when the provider sent one. */
    readonly retryAfterMs?: number,
    /** The provider's free allocation for the day is used up (Cloudflare: until 00:00 UTC). */
    readonly dailyQuota = false,
    /** The provider's error body names the API key as invalid (Gemini returns HTTP 400 for this). */
    readonly keyRejected = false,
  ) {
    super(`${label} request failed with status ${status}`);
  }
}

/** `retry-after` is either seconds or an HTTP date. */
export function parseRetryAfterMs(value: string | null, now = Date.now()): number | undefined {
  if (!value?.trim()) return undefined;
  const seconds = Number(value);
  const ms = Number.isFinite(seconds) ? seconds * 1_000 : Date.parse(value) - now;
  return Number.isFinite(ms) && ms > 0 ? ms : undefined;
}

export function httpErrorFrom(
  label: string,
  response: Response,
  dailyQuota = false,
  keyRejected = false,
): LlmHttpError {
  return new LlmHttpError(
    label,
    response.status,
    parseRetryAfterMs(response.headers.get('retry-after')),
    dailyQuota,
    keyRejected,
  );
}

export function failureReason(error: unknown): LlmFailureReason {
  if (error instanceof LlmHttpError) {
    if (error.dailyQuota) return 'daily_quota';
    if (error.keyRejected) return 'key_rejected';
    if (error.status === 429) return 'rate_limited';
    if (error.status >= 500) return 'server_error';
    // 402: Mistral keys without a paid plan or credits (code 2314).
    return [401, 402, 403].includes(error.status) ? 'key_rejected' : 'http_error';
  }
  // `AbortController.abort()` and `AbortSignal.timeout()` name their errors differently.
  return ['AbortError', 'TimeoutError'].includes((error as Error)?.name)
    ? 'timeout'
    : 'bad_response';
}
