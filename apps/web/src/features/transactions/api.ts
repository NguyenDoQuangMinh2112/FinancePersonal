import { useQuery, type QueryClient } from '@tanstack/react-query';
import type {
  AccountListResponse,
  CategoryDto,
  PaginationMeta,
  TransactionDetailDto,
  TransactionListItemDto,
  TransactionSort,
  TransactionType,
} from '@finmate/contracts';
import { ApiError, apiRequest } from '@/lib/api-client';

/** List response shape returned by `GET /transactions` (contracts only exports the item DTO). */
export interface TransactionListResponse {
  data: TransactionListItemDto[];
  meta: PaginationMeta;
}

export interface CategoryListResponse {
  data: CategoryDto[];
}

/** API query accepted by `GET /transactions`; empty fields are omitted by apiRequest. */
export type TransactionListParams = {
  page: number;
  pageSize: number;
  sort?: TransactionSort;
  search?: string;
  from?: string;
  to?: string;
  type?: TransactionType;
  categoryId?: string;
  accountId?: string;
  minAmount?: string;
  maxAmount?: string;
};

export const TRANSACTIONS_PAGE_SIZE = 20;

/**
 * Query prefixes whose cached data can change when a transaction is created,
 * updated, refunded or deleted.
 */
export const TRANSACTION_INVALIDATION_PREFIXES: ReadonlyArray<readonly string[]> = [
  ['transactions'],
  ['dashboard'],
  ['accounts'],
  ['budgets'],
  ['reports'],
  ['annual-goals'],
  ['savings-goals'],
  // Event cost actuals and shopping actual prices are derived from linked transactions.
  ['calendar'],
  ['shopping'],
];

export const transactionKeys = {
  all: ['transactions'] as const,
  list: (params: TransactionListParams) => ['transactions', 'list', params] as const,
  detail: (id: string) => ['transactions', 'detail', id] as const,
  categories: ['categories', { includeArchived: false }] as const,
  accounts: ['accounts', { includeArchived: true }] as const,
};

export function fetchTransactionList(
  params: TransactionListParams,
): Promise<TransactionListResponse> {
  return apiRequest<TransactionListResponse>('/transactions', { query: params });
}

export function fetchTransactionDetail(id: string): Promise<TransactionDetailDto> {
  return apiRequest<TransactionDetailDto>(`/transactions/${id}`);
}

export function fetchTransactionCategories(): Promise<CategoryListResponse> {
  return apiRequest<CategoryListResponse>('/categories', { query: { includeArchived: 'false' } });
}

export function fetchTransactionAccounts(): Promise<AccountListResponse> {
  return apiRequest<AccountListResponse>('/accounts', { query: { includeArchived: 'true' } });
}

/**
 * Invalidates every finance query prefix affected by a transaction mutation.
 * Pass `refetchType: 'none'` when navigating away (e.g. after delete) so the
 * page being left does not refetch a record that no longer exists.
 */
export async function invalidateTransactionQueries(
  queryClient: QueryClient,
  refetchType: 'active' | 'none' = 'active',
): Promise<void> {
  await Promise.all(
    TRANSACTION_INVALIDATION_PREFIXES.map((queryKey) =>
      queryClient.invalidateQueries({ queryKey: [...queryKey], refetchType }),
    ),
  );
}

/** Active categories + all accounts (archived included for filters/history) for transaction forms. */
export function useTransactionLookups() {
  const categoriesQuery = useQuery({
    queryKey: transactionKeys.categories,
    queryFn: fetchTransactionCategories,
  });
  const accountsQuery = useQuery({
    queryKey: transactionKeys.accounts,
    queryFn: fetchTransactionAccounts,
  });
  return {
    categories: categoriesQuery.data?.data ?? [],
    accounts: accountsQuery.data?.data ?? [],
    isLoading: categoriesQuery.isLoading || accountsQuery.isLoading,
    isError: categoriesQuery.isError || accountsQuery.isError,
    retry: () => {
      if (categoriesQuery.isError) void categoriesQuery.refetch();
      if (accountsQuery.isError) void accountsQuery.refetch();
    },
  };
}

/** Retries transient failures once, but never retries 4xx responses (404, 422, 409…). */
export function shouldRetryTransactionQuery(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
  return failureCount < 1;
}

/** True when the thrown API error represents a missing transaction. */
export function isNotFoundError(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.code === 'NOT_FOUND');
}
