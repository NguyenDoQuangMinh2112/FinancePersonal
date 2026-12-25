/**
 * Builds the single structured, PII-free log record used when a Milo tool throws.
 * Never include args, raw messages, amounts, descriptions or record data here.
 */
export interface ToolExecutionErrorLog {
  event: 'tool_execution_error';
  toolName: string;
  errorName: string;
  errorCode: string | null;
  requestId: string | null;
}

function errorCodeOf(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null;
  const code = (error as { code?: unknown }).code;
  if (typeof code !== 'string') return null;
  // Prisma known-request code (P####) or Postgres SQLSTATE; classification only.
  return /^(?:P\d{4}|[0-9A-Z]{5})$/.test(code) ? code : null;
}

/** A turn that failed outright. The message and stack stay out: Prisma quotes the query's values. */
export function turnErrorLog(error: unknown, requestId: string) {
  return {
    event: 'milo_turn_error',
    errorName: error instanceof Error && error.name ? error.name : 'UnknownError',
    errorCode: errorCodeOf(error),
    requestId,
  };
}

export function toolExecutionErrorLog(
  toolName: string,
  error: unknown,
  requestId?: string,
): ToolExecutionErrorLog {
  return {
    event: 'tool_execution_error',
    toolName,
    errorName: error instanceof Error && error.name ? error.name : 'UnknownError',
    errorCode: errorCodeOf(error),
    requestId: requestId ?? null,
  };
}
