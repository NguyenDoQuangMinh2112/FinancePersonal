import { useQuery } from '@tanstack/react-query';
import type { AccountListResponse, CategoryDto, TransactionCreateType } from '@finmate/contracts';
import { apiRequest } from '@/lib/api-client';

export interface ProposalOption {
  value: string;
  label: string;
}

/**
 * Account + category choices for editing a Milo proposal before approving.
 * Only fetched once the user opens the edit form (`enabled`), so the normal
 * one-click approve/reject path never pays for this request.
 */
export function useProposalEditOptions(kind: TransactionCreateType, enabled: boolean) {
  const accountsQuery = useQuery({
    queryKey: ['accounts'],
    queryFn: () => apiRequest<AccountListResponse>('/accounts'),
    enabled,
    staleTime: 30_000,
  });
  const categoriesQuery = useQuery({
    queryKey: ['categories', kind],
    queryFn: () => apiRequest<{ data: CategoryDto[] }>('/categories', { query: { kind } }),
    enabled,
    staleTime: 30_000,
  });

  const accounts: ProposalOption[] = (accountsQuery.data?.data ?? [])
    .filter((account) => !account.isArchived)
    .map((account) => ({ value: account.id, label: account.name }));
  const categories: ProposalOption[] = (categoriesQuery.data?.data ?? [])
    .filter((category) => !category.isArchived)
    .map((category) => ({ value: category.id, label: category.name }));

  return {
    accounts,
    categories,
    isLoading: accountsQuery.isLoading || categoriesQuery.isLoading,
  };
}
