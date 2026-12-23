import type { QueryClient } from '@tanstack/react-query';
import type {
  AccountListResponse,
  AnnualGoalDto,
  AnnualGoalListResponse,
  ContributionListResponse,
  ContributionMutationResponse,
  CreateAnnualGoalInput,
  CreateContributionInput,
  CreateSavingsGoalInput,
  SavingsGoalDetailDto,
  SavingsGoalDto,
  SavingsGoalListResponse,
  SavingsGoalStatus,
  TransactionWarningDto,
  UpdateAnnualGoalInput,
  UpdateContributionInput,
  UpdateSavingsGoalInput,
} from '@finmate/contracts';
import { apiRequest } from '@/lib/api-client';

/** POST /savings-goals/:id/contributions also returns overdraft warnings (not in the contract type). */
export type ContributionResult = ContributionMutationResponse & {
  warnings?: TransactionWarningDto[];
};

export const CONTRIBUTIONS_PAGE_SIZE = 10;

export const goalKeys = {
  annualList: (year?: number) => ['annual-goals', 'list', year ?? 'all'] as const,
  savingsList: (status?: SavingsGoalStatus) => ['savings-goals', 'list', status ?? 'all'] as const,
  savingsDetail: (id: string) => ['savings-goals', 'detail', id] as const,
  contributions: (id: string, page: number) =>
    ['savings-goals', 'contributions', id, page] as const,
  // Same key + payload as the shopping purchase options, so the cache entry is shared.
  accounts: ['accounts'] as const,
};

export const fetchAnnualGoals = (year?: number) =>
  apiRequest<AnnualGoalListResponse>('/annual-goals', { query: { year } });

export const fetchSavingsGoals = (status?: SavingsGoalStatus) =>
  apiRequest<SavingsGoalListResponse>('/savings-goals', { query: { status } });

export const fetchSavingsGoal = (id: string) =>
  apiRequest<SavingsGoalDetailDto>(`/savings-goals/${id}`);

export const fetchContributions = (id: string, page: number) =>
  apiRequest<ContributionListResponse>(`/savings-goals/${id}/contributions`, {
    query: { page, pageSize: CONTRIBUTIONS_PAGE_SIZE },
  });

export const fetchAccounts = () => apiRequest<AccountListResponse>('/accounts');

export const createAnnualGoal = (body: CreateAnnualGoalInput) =>
  apiRequest<AnnualGoalDto>('/annual-goals', { method: 'POST', body });

export const updateAnnualGoal = (id: string, body: UpdateAnnualGoalInput) =>
  apiRequest<AnnualGoalDto>(`/annual-goals/${id}`, { method: 'PATCH', body });

export const deleteAnnualGoal = (id: string) =>
  apiRequest<void>(`/annual-goals/${id}`, { method: 'DELETE' });

export const setGoalCount = (id: string, currentCount: number) =>
  apiRequest<AnnualGoalDto>(`/annual-goals/${id}/count-progress`, {
    method: 'POST',
    body: { currentCount },
  });

export const createSavingsGoal = (body: CreateSavingsGoalInput) =>
  apiRequest<SavingsGoalDto>('/savings-goals', { method: 'POST', body });

export const updateSavingsGoal = (id: string, body: UpdateSavingsGoalInput) =>
  apiRequest<SavingsGoalDto>(`/savings-goals/${id}`, { method: 'PATCH', body });

export const deleteSavingsGoal = (id: string) =>
  apiRequest<void>(`/savings-goals/${id}`, { method: 'DELETE' });

export const createContribution = (goalId: string, body: CreateContributionInput) =>
  apiRequest<ContributionResult>(`/savings-goals/${goalId}/contributions`, {
    method: 'POST',
    body,
  });

export const updateContribution = (id: string, body: UpdateContributionInput) =>
  apiRequest<ContributionResult>(`/savings-contributions/${id}`, { method: 'PATCH', body });

export const deleteContribution = (id: string) =>
  apiRequest<void>(`/savings-contributions/${id}`, { method: 'DELETE' });

/** Every cached view a goal, savings or contribution mutation can change. */
export async function invalidateGoalQueries(queryClient: QueryClient): Promise<void> {
  await Promise.all(
    [
      ['annual-goals'],
      ['savings-goals'],
      ['accounts'],
      ['dashboard'],
      ['reports'],
      ['transactions'],
    ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
  );
}
