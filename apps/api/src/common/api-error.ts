import { API_ERROR_CODES, type ApiErrorCode } from '@finmate/contracts';

/** Application error carrying the documented HTTP status and error code. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;
  readonly headers?: Record<string, string>;

  constructor(
    status: number,
    code: ApiErrorCode | string,
    message: string,
    details?: Record<string, unknown>,
    headers?: Record<string, string>,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.headers = headers;
  }
}

export function notFound(message = 'Resource not found.'): ApiError {
  return new ApiError(404, API_ERROR_CODES.NOT_FOUND, message);
}

export function unauthenticated(
  code: ApiErrorCode = API_ERROR_CODES.UNAUTHENTICATED,
  message = 'Authentication required.',
): ApiError {
  return new ApiError(401, code, message);
}

export function conflict(
  code: ApiErrorCode,
  message: string,
  details?: Record<string, unknown>,
): ApiError {
  return new ApiError(409, code, message, details);
}

export function unprocessable(
  code: ApiErrorCode,
  message: string,
  details?: Record<string, unknown>,
): ApiError {
  return new ApiError(422, code, message, details);
}

export function validationError(path: string, message: string, code = 'custom'): ApiError {
  return new ApiError(422, API_ERROR_CODES.VALIDATION_ERROR, 'Request validation failed.', {
    issues: [{ path, message, code }],
  });
}

export function validationErrors(
  issues: Array<{ path: string; message: string; code?: string }>,
): ApiError {
  return new ApiError(422, API_ERROR_CODES.VALIDATION_ERROR, 'Request validation failed.', {
    issues: issues.map((issue) => ({
      path: issue.path,
      message: issue.message,
      code: issue.code ?? 'custom',
    })),
  });
}
