/** Thrown for a provider failure worth one retry (HTTP 429/5xx) before falling back. */
export class TransientLlmError extends Error {}
