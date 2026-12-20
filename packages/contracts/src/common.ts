import { z } from 'zod';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from './constants';

/** Shared API transport constants and DTO primitives for FinMate. */

export const DEFAULT_PAGE = 1;

/** Query-string page/pageSize shared by every paginated endpoint. */
export const paginationQueryShape = {
  page: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.coerce.number().int().min(1).default(DEFAULT_PAGE),
  ),
  pageSize: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
  ),
};

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResponse<T, TSummary = undefined> {
  data: T[];
  meta: PaginationMeta;
  summary?: TSummary;
}

export interface ErrorIssue {
  path: string;
  message: string;
  code: string;
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
    requestId: string;
  };
}

/**
 * Documented error codes (docs/API_SPECIFICATION.md §1.4). Kept as a plain
 * const map so API services can throw consistent codes.
 */
export const API_ERROR_CODES = {
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  TOKEN_EXPIRED: 'TOKEN_EXPIRED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  REFRESH_TOKEN_INVALID: 'REFRESH_TOKEN_INVALID',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  EMAIL_TAKEN: 'EMAIL_TAKEN',
  ACCOUNT_HAS_ACTIVITY: 'ACCOUNT_HAS_ACTIVITY',
  ACCOUNT_IN_USE: 'ACCOUNT_IN_USE',
  CATEGORY_IN_USE: 'CATEGORY_IN_USE',
  CATEGORY_NAME_TAKEN: 'CATEGORY_NAME_TAKEN',
  EXPENSE_HAS_REFUNDS: 'EXPENSE_HAS_REFUNDS',
  TRANSACTION_LINKED: 'TRANSACTION_LINKED',
  TRANSACTION_LINKED_TO_SHOPPING_ITEM: 'TRANSACTION_LINKED_TO_SHOPPING_ITEM',
  EVENT_EXPENSE_LINKED: 'EVENT_EXPENSE_LINKED',
  TRANSACTION_ALREADY_LINKED: 'TRANSACTION_ALREADY_LINKED',
  SHOPPING_ITEM_ALREADY_PURCHASED: 'SHOPPING_ITEM_ALREADY_PURCHASED',
  SHOPPING_ITEM_NOT_PLANNED: 'SHOPPING_ITEM_NOT_PLANNED',
  SHOPPING_ITEM_NOT_PURCHASED: 'SHOPPING_ITEM_NOT_PURCHASED',
  SHOPPING_ITEM_HAS_REFUNDS: 'SHOPPING_ITEM_HAS_REFUNDS',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNSUPPORTED_CURRENCY: 'UNSUPPORTED_CURRENCY',
  CATEGORY_KIND_MISMATCH: 'CATEGORY_KIND_MISMATCH',
  CATEGORY_SYSTEM_PROTECTED: 'CATEGORY_SYSTEM_PROTECTED',
  REFUND_ORIGINAL_INVALID: 'REFUND_ORIGINAL_INVALID',
  REFUND_EXCEEDS_ORIGINAL: 'REFUND_EXCEEDS_ORIGINAL',
  ACCOUNT_ARCHIVED: 'ACCOUNT_ARCHIVED',
  EVENT_LINK_INVALID: 'EVENT_LINK_INVALID',
  EVENT_TIME_INVALID: 'EVENT_TIME_INVALID',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[keyof typeof API_ERROR_CODES];
