import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { API_ERROR_CODES, type ApiErrorEnvelope } from '@finmate/contracts';
import { ApiError } from './api-error';
import { ZodError } from 'zod';

export function requestIdFor(req: Request): string {
  const header = req.headers['x-request-id'];
  if (typeof header === 'string' && header.trim().length > 0) {
    return header.trim().slice(0, 120);
  }
  return `req_${randomUUID()}`;
}

function defaultCodeForStatus(status: number): string {
  switch (status) {
    case 400:
      return API_ERROR_CODES.VALIDATION_ERROR;
    case 401:
      return API_ERROR_CODES.UNAUTHENTICATED;
    case 403:
      return API_ERROR_CODES.FORBIDDEN;
    case 404:
      return API_ERROR_CODES.NOT_FOUND;
    case 409:
      return 'CONFLICT';
    case 422:
      return API_ERROR_CODES.VALIDATION_ERROR;
    case 429:
      return API_ERROR_CODES.RATE_LIMITED;
    default:
      return status >= 500 ? API_ERROR_CODES.INTERNAL_ERROR : API_ERROR_CODES.VALIDATION_ERROR;
  }
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const requestId = requestIdFor(request);

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code: string = API_ERROR_CODES.INTERNAL_ERROR;
    let message = 'Unexpected server error.';
    let details: Record<string, unknown> | undefined;
    let headers: Record<string, string> | undefined;

    if (exception instanceof ApiError) {
      status = exception.status;
      code = exception.code;
      message = exception.message;
      details = exception.details;
      headers = exception.headers;
    } else if (exception instanceof ZodError) {
      status = 422;
      code = API_ERROR_CODES.VALIDATION_ERROR;
      message = 'Request validation failed.';
      details = {
        issues: exception.issues.map((issue) => ({
          path: issue.path.map(String).join('.'),
          message: issue.message,
          code: issue.code,
        })),
      };
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2025') {
        status = 404;
        code = API_ERROR_CODES.NOT_FOUND;
        message = 'Resource not found.';
      } else if (exception.code === 'P2002') {
        status = 409;
        code = 'CONFLICT';
        message = 'A record with the same unique values already exists.';
      } else {
        this.logger.error(`Prisma error ${exception.code}: ${exception.message}`);
      }
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = defaultCodeForStatus(status);
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (body && typeof body === 'object') {
        const record = body as Record<string, unknown>;
        if (typeof record.message === 'string') message = record.message;
        else if (Array.isArray(record.message)) message = record.message.map(String).join('; ');
        else message = exception.message;
      }
    } else {
      this.logger.error(
        `Unhandled error: ${exception instanceof Error ? (exception.stack ?? exception.message) : String(exception)}`,
      );
    }

    if (status === 429 && !headers) {
      headers = { 'Retry-After': '60' };
    }
    if (headers) {
      for (const [key, value] of Object.entries(headers)) {
        response.setHeader(key, value);
      }
    }

    const envelope: ApiErrorEnvelope = {
      error: {
        code,
        message,
        ...(details ? { details } : {}),
        requestId,
      },
    };
    response.status(status).json(envelope);
  }
}
