import { tr } from '@/lib/i18n';
import { useQuery } from '@tanstack/react-query';
import type { AccountListResponse, CategoryDto } from '@finmate/contracts';
import { apiRequest, getApiErrorMessage } from '@/lib/api-client';
import { USE_PREVIEW_STORES } from '@/lib/runtime-mode';
import { PREVIEW_EXPENSE_CATEGORIES, PREVIEW_FUNDING_ACCOUNTS } from './purchase-options';

export interface PurchaseOption {
  value: string;
  label: string;
  /** Accounts only, API mode: current balance as the API's decimal string. */
  balance?: string;
}

export interface PurchaseOptionsState {
  accounts: PurchaseOption[];
  categories: PurchaseOption[];
  isLoading: boolean;
  error: string | null;
}

/**
 * Funding account + expense category choices for the mark-purchased dialog.
 * In the API app these come from `/accounts` and `/categories?kind=EXPENSE`;
 * unit tests keep the deterministic preview option lists.
 */
export function usePurchaseOptions(): PurchaseOptionsState {
  const accountsQuery = useQuery({
    queryKey: ['accounts'],
    queryFn: () => apiRequest<AccountListResponse>('/accounts'),
    enabled: !USE_PREVIEW_STORES,
    staleTime: 30_000,
  });
  const categoriesQuery = useQuery({
    queryKey: ['categories', 'EXPENSE'],
    queryFn: () =>
      apiRequest<{ data: CategoryDto[] }>('/categories', { query: { kind: 'EXPENSE' } }),
    enabled: !USE_PREVIEW_STORES,
    staleTime: 30_000,
  });

  if (USE_PREVIEW_STORES) {
    return {
      accounts: [...PREVIEW_FUNDING_ACCOUNTS],
      categories: [...PREVIEW_EXPENSE_CATEGORIES],
      isLoading: false,
      error: null,
    };
  }

  const accounts = (accountsQuery.data?.data ?? [])
    .filter((account) => !account.isArchived)
    .map((account) => ({ value: account.id, label: account.name, balance: account.balance }));
  const categories = (categoriesQuery.data?.data ?? [])
    .filter((category) => !category.isArchived)
    .map((category) => ({ value: category.id, label: category.name }));

  const isLoading = accountsQuery.isLoading || categoriesQuery.isLoading;
  const error = accountsQuery.isError
    ? getApiErrorMessage(accountsQuery.error, tr('Không thể tải danh sách tài khoản.'))
    : categoriesQuery.isError
      ? getApiErrorMessage(categoriesQuery.error, tr('Không thể tải danh mục chi.'))
      : null;

  return { accounts, categories, isLoading, error };
}
