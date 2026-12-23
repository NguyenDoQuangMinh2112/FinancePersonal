import { API_ERROR_CODES } from '@finmate/contracts';
import { z } from 'zod';
import { ApiError, validationError } from './api-error';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Validates a path/query identifier as a UUID before hitting the database. */
export function parseUuid(value: string | undefined, field = 'id'): string {
  if (!value || !UUID_PATTERN.test(value)) {
    throw validationError(field, 'Expected a UUID');
  }
  return value;
}

/** Parses untrusted input with a Zod schema and maps issues to the API envelope. */
export function parseInput<T extends z.ZodType>(
  schema: T,
  input: unknown,
  options?: { rejectForeignCurrency?: boolean },
): z.infer<T> {
  if (
    options?.rejectForeignCurrency !== false &&
    input &&
    typeof input === 'object' &&
    !Array.isArray(input)
  ) {
    const currency = (input as Record<string, unknown>).currency;
    if (currency !== undefined && currency !== 'VND') {
      throw new ApiError(
        422,
        API_ERROR_CODES.UNSUPPORTED_CURRENCY,
        'Only VND currency is supported in v1.',
      );
    }
  }

  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ApiError(422, API_ERROR_CODES.VALIDATION_ERROR, 'Request validation failed.', {
      issues: result.error.issues.map((issue) => ({
        path: issue.path.map(String).join('.'),
        message: issue.message,
        code: issue.code,
      })),
    });
  }
  return result.data;
}
