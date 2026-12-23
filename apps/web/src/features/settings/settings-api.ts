import type { QueryClient } from '@tanstack/react-query';
import type {
  AccountListResponse,
  CategoryDto,
  CreateCategoryInput,
  CreateRecurringInput,
  RecurringOccurrenceListResponse,
  RecurringRuleDetailDto,
  RecurringRuleDto,
  RecurringRuleListResponse,
  UpdateCategoryInput,
  UpdateRecurringInput,
} from '@finmate/contracts';
import { apiRequest } from '@/lib/api-client';

/** Categories API — includes archived rows so settings can restore them. */
export function fetchCategories(): Promise<{ data: CategoryDto[] }> {
  return apiRequest<{ data: CategoryDto[] }>('/categories', {
    query: { includeArchived: true },
  });
}

export function createCategory(input: CreateCategoryInput): Promise<CategoryDto> {
  return apiRequest<CategoryDto>('/categories', { method: 'POST', body: input });
}

export function updateCategory(id: string, input: UpdateCategoryInput): Promise<CategoryDto> {
  return apiRequest<CategoryDto>(`/categories/${id}`, { method: 'PATCH', body: input });
}

export function deleteCategory(id: string): Promise<void> {
  return apiRequest<void>(`/categories/${id}`, { method: 'DELETE' });
}

/** Accounts API — includes archived rows so edit forms can keep the current account. */
export function fetchAccounts(): Promise<AccountListResponse> {
  return apiRequest<AccountListResponse>('/accounts', {
    query: { includeArchived: true },
  });
}

export function fetchRecurringRules(): Promise<RecurringRuleListResponse> {
  return apiRequest<RecurringRuleListResponse>('/recurring-transactions', {
    query: { includeInactive: true },
  });
}

export function fetchRecurringRule(id: string): Promise<RecurringRuleDetailDto> {
  return apiRequest<RecurringRuleDetailDto>(`/recurring-transactions/${id}`);
}

export function createRecurringRule(input: CreateRecurringInput): Promise<RecurringRuleDto> {
  return apiRequest<RecurringRuleDto>('/recurring-transactions', { method: 'POST', body: input });
}

export function updateRecurringRule(
  id: string,
  input: UpdateRecurringInput,
): Promise<RecurringRuleDto> {
  return apiRequest<RecurringRuleDto>(`/recurring-transactions/${id}`, {
    method: 'PATCH',
    body: input,
  });
}

export function deleteRecurringRule(id: string): Promise<void> {
  return apiRequest<void>(`/recurring-transactions/${id}`, { method: 'DELETE' });
}

export function pauseRecurringRule(id: string): Promise<RecurringRuleDto> {
  return apiRequest<RecurringRuleDto>(`/recurring-transactions/${id}/pause`, { method: 'POST' });
}

export function resumeRecurringRule(id: string): Promise<RecurringRuleDto> {
  return apiRequest<RecurringRuleDto>(`/recurring-transactions/${id}/resume`, { method: 'POST' });
}

export function fetchRecurringOccurrences(
  ruleId: string,
  page: number,
  pageSize = 10,
): Promise<RecurringOccurrenceListResponse> {
  return apiRequest<RecurringOccurrenceListResponse>(
    `/recurring-transactions/${ruleId}/occurrences`,
    { query: { page, pageSize } },
  );
}

const CATEGORY_CONSUMER_KEYS: ReadonlyArray<readonly string[]> = [
  ['categories'],
  ['budgets'],
  ['transactions'],
  ['recurring-transactions'],
  ['dashboard'],
  ['reports'],
  ['savings-goals'],
];

/** Category changes affect budgets, transactions, daily budget and dashboard summaries. */
export function invalidateCategoryConsumers(queryClient: QueryClient): void {
  for (const queryKey of CATEGORY_CONSUMER_KEYS) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

const RECURRING_CONSUMER_KEYS: ReadonlyArray<readonly string[]> = [
  ['recurring-transactions'],
  ['transactions'],
  ['dashboard'],
  ['reports'],
  ['accounts'],
];

/** Recurring rule changes affect generated transactions and account balances. */
export function invalidateRecurringConsumers(queryClient: QueryClient): void {
  for (const queryKey of RECURRING_CONSUMER_KEYS) {
    void queryClient.invalidateQueries({ queryKey });
  }
}
