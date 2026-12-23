import type { QueryClient } from '@tanstack/react-query';
import type {
  AccountActivityResponse,
  AccountDetailDto,
  AccountDto,
  AccountListResponse,
  CreateAccountInput,
  CreateTransferInput,
  TransferDto,
  UpdateAccountInput,
  UpdateTransferInput,
} from '@finmate/contracts';
import { ApiError, apiRequest } from '@/lib/api-client';

export const ACTIVITY_PAGE_SIZE = 25;

export interface ActivityParams {
  from?: string;
  to?: string;
  page: number;
}

export const accountKeys = {
  list: ['accounts', { includeArchived: true }] as const,
  detail: (id: string) => ['accounts', 'detail', id] as const,
  activity: (id: string, params: ActivityParams) => ['accounts', 'activity', id, params] as const,
};

/** Every account (archived included); the summary always covers active accounts only. */
export function fetchAccounts(): Promise<AccountListResponse> {
  return apiRequest<AccountListResponse>('/accounts', { query: { includeArchived: 'true' } });
}

export function fetchAccount(id: string): Promise<AccountDetailDto> {
  return apiRequest<AccountDetailDto>(`/accounts/${id}`);
}

export function fetchAccountActivity(
  id: string,
  params: ActivityParams,
): Promise<AccountActivityResponse> {
  return apiRequest<AccountActivityResponse>(`/accounts/${id}/activity`, {
    query: { ...params, pageSize: ACTIVITY_PAGE_SIZE },
  });
}

export function createAccount(input: CreateAccountInput): Promise<AccountDto> {
  return apiRequest<AccountDto>('/accounts', { method: 'POST', body: input });
}

export function updateAccount(id: string, input: UpdateAccountInput): Promise<AccountDto> {
  return apiRequest<AccountDto>(`/accounts/${id}`, { method: 'PATCH', body: input });
}

export function deleteAccount(id: string): Promise<void> {
  return apiRequest<void>(`/accounts/${id}`, { method: 'DELETE' });
}

export function createTransfer(input: CreateTransferInput): Promise<TransferDto> {
  return apiRequest<TransferDto>('/transfers', { method: 'POST', body: input });
}

export function updateTransfer(id: string, input: UpdateTransferInput): Promise<TransferDto> {
  return apiRequest<TransferDto>(`/transfers/${id}`, { method: 'PATCH', body: input });
}

export function deleteTransfer(id: string): Promise<void> {
  return apiRequest<void>(`/transfers/${id}`, { method: 'DELETE' });
}

/** Balances change on every account/transfer mutation, so every money view refetches. */
export function invalidateAccountQueries(queryClient: QueryClient): void {
  for (const queryKey of [
    ['accounts'],
    ['transactions'],
    ['dashboard'],
    ['reports'],
    ['savings-goals'],
    ['recurring-transactions'],
  ]) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

/** A malformed id (422) or a missing/foreign account (404) both mean "not found" here. */
export function isMissingAccountError(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 422);
}

/** Retry transient failures once; never retry client errors such as 404. */
export function retryUnlessClientError(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
  return failureCount < 1;
}
