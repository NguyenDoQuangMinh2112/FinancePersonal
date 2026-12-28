import { tr } from '@/lib/i18n';
import { useQuery } from '@tanstack/react-query';
import type {
  BudgetDto,
  BudgetListResponse,
  BudgetMonthSummaryDto,
  CategoryDto,
} from '@finmate/contracts';
import { apiRequest, getApiErrorMessage } from '@/lib/api-client';
import { useAuth } from '@/features/auth/auth-context';

/** `GET /budgets?year=&month=`: at most one budget per month plus its month summary. */
export function fetchMonthlyBudget(year: number, month: number): Promise<BudgetListResponse> {
  return apiRequest<BudgetListResponse>('/budgets', { query: { year, month } });
}

export interface MonthlyBudgetState {
  budget: BudgetDto | null;
  summary: BudgetMonthSummaryDto | null;
  categories: CategoryDto[];
  isLoading: boolean;
  loadError: string | null;
  retry: () => void;
}

/**
 * Loads the monthly budget (with its month summary) for `year`/`month` and the
 * user's active EXPENSE categories. Query keys (`['budgets', year, month]` and
 * `['categories', 'EXPENSE']`) match the rest of the app so mutations can
 * invalidate across Dashboard/Reports.
 */
export function useMonthlyBudget(year: number, month: number): MonthlyBudgetState {
  const { user } = useAuth();
  const enabled = Boolean(user);

  const budgetsQuery = useQuery({
    queryKey: ['budgets', year, month],
    queryFn: () => fetchMonthlyBudget(year, month),
    enabled,
  });

  const categoriesQuery = useQuery({
    queryKey: ['categories', 'EXPENSE'],
    queryFn: () =>
      apiRequest<{ data: CategoryDto[] }>('/categories', {
        query: { kind: 'EXPENSE', includeArchived: 'false' },
      }),
    enabled,
    staleTime: 30_000,
  });

  const categories = (categoriesQuery.data?.data ?? []).filter(
    (category) => category.kind === 'EXPENSE' && !category.isArchived,
  );

  const budget = budgetsQuery.data?.data[0] ?? null;
  const summary = budgetsQuery.data?.summary ?? null;

  const isLoading = budgetsQuery.isLoading || categoriesQuery.isLoading;
  const loadError = budgetsQuery.isError
    ? getApiErrorMessage(budgetsQuery.error, tr('Không thể tải ngân sách tháng.'))
    : categoriesQuery.isError
      ? getApiErrorMessage(categoriesQuery.error, tr('Không thể tải danh mục chi tiêu.'))
      : null;

  const retry = () => {
    if (budgetsQuery.isError) void budgetsQuery.refetch();
    if (categoriesQuery.isError) void categoriesQuery.refetch();
  };

  return {
    budget,
    summary,
    categories,
    isLoading,
    loadError,
    retry,
  };
}
