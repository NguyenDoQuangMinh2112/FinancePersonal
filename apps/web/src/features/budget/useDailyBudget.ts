import { tr } from '@/lib/i18n';
import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CategoryDto,
  DailyBudgetConfigDto,
  PaginatedResponse,
  TransactionListItemDto,
} from '@finmate/contracts';
import { MAX_PAGE_SIZE } from '@finmate/contracts';
import { apiRequest, getApiErrorMessage } from '@/lib/api-client';
import { useAuth } from '@/features/auth/auth-context';
import { addDaysKey, calculateDailyBudget, toLocalDateKey } from './daily-budget';
import { DEFAULT_BUDGET_AMOUNT, DEFAULT_BUDGET_DAYS } from './types';
import type { BudgetCategoryOption, DailyBudgetConfig, DailyBudgetPlan } from './types';

interface DailyBudgetState {
  config: DailyBudgetConfig;
  plan: DailyBudgetPlan;
  todayKey: string;
  categories: BudgetCategoryOption[];
  isLoading: boolean;
  loadError: string | null;
  retry: () => void;
  saveConfig: (next: DailyBudgetConfig) => Promise<void>;
}

function toConfig(dto: DailyBudgetConfigDto): DailyBudgetConfig {
  return {
    enabled: dto.enabled,
    totalAmount: Number(dto.totalAmount),
    startDate: dto.startDate,
    days: dto.days,
    includedCategoryIds: dto.includedCategoryIds,
    updatedAt: dto.updatedAt,
  };
}

function defaultConfig(todayKey: string, includedCategoryIds: string[]): DailyBudgetConfig {
  return {
    enabled: false,
    totalAmount: DEFAULT_BUDGET_AMOUNT,
    startDate: todayKey,
    days: DEFAULT_BUDGET_DAYS,
    includedCategoryIds,
    updatedAt: new Date(0).toISOString(),
  };
}

interface PeriodExpense {
  type: string;
  amount: number;
  transactionDate: string;
  categoryId: string;
}

/** Fetches every EXPENSE transaction in [from, to] (a period can exceed one page). */
async function fetchPeriodExpenses(from: string, to: string): Promise<PeriodExpense[]> {
  const transactions: PeriodExpense[] = [];
  let page = 1;
  for (;;) {
    const response = await apiRequest<PaginatedResponse<TransactionListItemDto>>('/transactions', {
      query: { type: 'EXPENSE', from, to, page, pageSize: MAX_PAGE_SIZE, sort: 'date_asc' },
    });
    for (const item of response.data) {
      transactions.push({
        type: item.type,
        amount: Number(item.amount),
        transactionDate: item.transactionDate,
        categoryId: item.category.id,
      });
    }
    if (response.data.length === 0 || page >= response.meta.totalPages) break;
    page += 1;
  }
  return transactions;
}

/**
 * Loads the signed-in user's daily-budget settings (`/daily-budget-config`)
 * and the real expense transactions in the configured period, then derives
 * the day-by-day allowance plan with the pure `calculateDailyBudget`.
 */
export function useDailyBudget(): DailyBudgetState {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const todayKey = toLocalDateKey();
  const enabled = Boolean(user);

  const categoriesQuery = useQuery({
    queryKey: ['categories', 'EXPENSE'],
    queryFn: () =>
      apiRequest<{ data: CategoryDto[] }>('/categories', { query: { kind: 'EXPENSE' } }),
    enabled,
    staleTime: 30_000,
  });
  const categories: BudgetCategoryOption[] = (categoriesQuery.data?.data ?? [])
    .filter((category) => !category.isArchived)
    .map((category) => ({ id: category.id, name: category.name }));

  const configQuery = useQuery({
    queryKey: ['daily-budget-config'],
    // A query function must never resolve to `undefined` (TanStack Query rejects it);
    // the API sends an empty body for "no config yet", which api-client turns into
    // `undefined`, so it is coalesced to `null` here.
    queryFn: () =>
      apiRequest<DailyBudgetConfigDto | undefined>('/daily-budget-config').then(
        (dto) => dto ?? null,
      ),
    enabled,
    staleTime: 10_000,
  });

  const config = configQuery.data
    ? toConfig(configQuery.data)
    : defaultConfig(
        todayKey,
        categories.map((category) => category.id),
      );

  const periodEnd = addDaysKey(config.startDate, Math.max(0, config.days - 1));

  const transactionsQuery = useQuery({
    queryKey: ['transactions', 'daily-budget', config.startDate, periodEnd],
    queryFn: () => fetchPeriodExpenses(config.startDate, periodEnd),
    enabled: enabled && config.enabled,
  });

  const plan = useMemo(
    () => calculateDailyBudget(config, transactionsQuery.data ?? [], todayKey),
    [config, transactionsQuery.data, todayKey],
  );

  const saveConfig = useCallback(
    async (next: DailyBudgetConfig) => {
      const dto = await apiRequest<DailyBudgetConfigDto>('/daily-budget-config', {
        method: 'PATCH',
        body: {
          enabled: next.enabled,
          totalAmount: String(Math.round(next.totalAmount)),
          startDate: next.startDate,
          days: next.days,
          includedCategoryIds: next.includedCategoryIds,
        },
      });
      queryClient.setQueryData(['daily-budget-config'], dto);
      void queryClient.invalidateQueries({ queryKey: ['transactions', 'daily-budget'] });
    },
    [queryClient],
  );

  const isLoading =
    categoriesQuery.isLoading || configQuery.isLoading || transactionsQuery.isLoading;
  const loadError = configQuery.isError
    ? getApiErrorMessage(configQuery.error, tr('Không thể tải thiết lập hạn mức chi tiêu.'))
    : categoriesQuery.isError
      ? getApiErrorMessage(categoriesQuery.error, tr('Không thể tải danh mục chi.'))
      : transactionsQuery.isError
        ? getApiErrorMessage(transactionsQuery.error, tr('Không thể tải giao dịch chi tiêu.'))
        : null;

  const retry = () => {
    if (configQuery.isError) void configQuery.refetch();
    if (categoriesQuery.isError) void categoriesQuery.refetch();
    if (transactionsQuery.isError) void transactionsQuery.refetch();
  };

  return {
    config,
    plan,
    todayKey,
    categories,
    isLoading,
    loadError,
    retry,
    saveConfig,
  };
}
