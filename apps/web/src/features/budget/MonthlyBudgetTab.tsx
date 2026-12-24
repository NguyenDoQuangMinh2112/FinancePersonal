import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import {
  LoaderCircle,
  Pencil,
  PiggyBank,
  Plus,
  Sparkles,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import type { BudgetDto, BudgetStatus } from '@finmate/contracts';
import { DataLoadState } from '@/components/layout/DataLoadState';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { InfoTooltip } from '@/components/ui/info-tooltip';
import { Modal } from '@/features/goals/components/Modal';
import { SummaryTile } from '@/features/goals/components/SummaryTile';
import { ApiError, apiRequest, getApiErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { BudgetAiSuggestModal } from './BudgetAiSuggestModal';
import {
  BudgetFormModal,
  type BudgetFormInitialItem,
  type BudgetFormPayload,
} from './BudgetFormModal';
import { BudgetPeriodPicker } from './BudgetPeriodPicker';
import {
  BUDGET_STATUS_LABELS,
  clampPercent,
  formatMoneyDisplay,
  formatPercentDisplay,
  moneyStringToDigits,
  parseBudgetPeriodFromParams,
  previousBudgetPeriod,
} from './monthly-budget-format';
import { fetchMonthlyBudget, useMonthlyBudget } from './useMonthlyBudget';

const STATUS_STYLES: Record<BudgetStatus, { badge: string; bar: string }> = {
  OK: { badge: 'bg-success-bg text-success-text', bar: 'bg-success' },
  WARNING: { badge: 'bg-warning-bg text-warning-text', bar: 'bg-warning' },
  OVER: { badge: 'bg-danger-bg text-danger-text', bar: 'bg-danger' },
};

/** Queries whose numbers depend on the monthly budget. */
const BUDGET_CONSUMER_KEYS = ['budgets', 'dashboard', 'reports'] as const;

interface FormState {
  budgetId: string | null;
  year: number;
  month: number;
  notes: string | null;
  items: BudgetFormInitialItem[];
}

function toFormItems(budget: BudgetDto): BudgetFormInitialItem[] {
  return budget.items.map((item) => ({
    categoryId: item.category.id,
    amountDigits: moneyStringToDigits(item.plannedAmount),
  }));
}

/** API `remaining` is planned − actual; a leading minus means overspent (string check, no float math). */
function isOverspent(remaining: string): boolean {
  return remaining.trim().startsWith('-');
}

function remainingLabel(remaining: string): string {
  const value = remaining.trim();
  return isOverspent(value)
    ? `Vượt ${formatMoneyDisplay(value.slice(1))}`
    : `Còn ${formatMoneyDisplay(value)}`;
}

function StatusBadge({ status }: { status: BudgetStatus }) {
  return (
    <span
      className={cn(
        'shrink-0 rounded-pill px-2 py-0.5 text-[11px] font-semibold',
        STATUS_STYLES[status].badge,
      )}
    >
      {BUDGET_STATUS_LABELS[status]}
    </span>
  );
}

function UsageBar({
  percent,
  status,
  label,
}: {
  percent: string | null;
  status: BudgetStatus;
  label: string;
}) {
  const value = clampPercent(percent);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      aria-valuetext={formatPercentDisplay(percent)}
      className="mt-2 h-2 w-full overflow-hidden rounded-pill bg-surface-track"
    >
      <div
        className={cn('h-full rounded-pill', STATUS_STYLES[status].bar)}
        style={{ width: `${value}%` }}
      />
    </div>
  );
}

/**
 * `/budgets?tab=monthly` — one category budget per month (docs/DESIGN_SYSTEM.md §9.6).
 * Every amount, percentage and status comes from `GET /budgets`; the browser never
 * computes money. The period lives in `?year=&month=`.
 */
export function MonthlyBudgetTab({ notify }: { notify: (message: string) => void }) {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { year, month } = parseBudgetPeriodFromParams(searchParams);
  const { budget, summary, categories, isLoading, loadError, retry } = useMonthlyBudget(
    year,
    month,
  );
  const [form, setForm] = useState<FormState | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [aiSuggestOpen, setAiSuggestOpen] = useState(false);

  const invalidateBudgetConsumers = () =>
    Promise.all(
      BUDGET_CONSUMER_KEYS.map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
    );

  const saveMutation = useMutation({
    mutationFn: ({ target, payload }: { target: FormState; payload: BudgetFormPayload }) =>
      target.budgetId
        ? apiRequest<BudgetDto>(`/budgets/${target.budgetId}`, { method: 'PATCH', body: payload })
        : apiRequest<BudgetDto>('/budgets', {
            method: 'POST',
            body: { year: target.year, month: target.month, ...payload },
          }),
    onSuccess: async (_budget, { target }) => {
      await invalidateBudgetConsumers();
      setForm(null);
      notify(target.budgetId ? 'Đã cập nhật ngân sách tháng.' : 'Đã tạo ngân sách tháng.');
    },
    onError: (error, { target }) => {
      // Another tab created this month's budget: refresh so closing the dialog reveals it.
      if (error instanceof ApiError && error.code === 'BUDGET_EXISTS') {
        void queryClient.invalidateQueries({ queryKey: ['budgets', target.year, target.month] });
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (budgetId: string) =>
      apiRequest<void>(`/budgets/${budgetId}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await invalidateBudgetConsumers();
      setConfirmingDelete(false);
      notify('Đã xóa ngân sách tháng.');
    },
  });

  const changePeriod = (nextYear: number, nextMonth: number) => {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set('year', String(nextYear));
        next.set('month', String(nextMonth));
        return next;
      },
      { replace: true },
    );
  };

  const openForm = (next: FormState) => {
    saveMutation.reset();
    setForm(next);
  };

  const copyPreviousMonth = async (): Promise<BudgetFormInitialItem[]> => {
    const previous = previousBudgetPeriod({ year, month });
    if (!previous) return [];
    const response = await queryClient.fetchQuery({
      queryKey: ['budgets', previous.year, previous.month],
      queryFn: () => fetchMonthlyBudget(previous.year, previous.month),
    });
    const previousBudget = response.data[0];
    return previousBudget ? toFormItems(previousBudget) : [];
  };

  const closeDelete = () => {
    if (deleteMutation.isPending) return;
    deleteMutation.reset();
    setConfirmingDelete(false);
  };

  const periodLabel = `${month}/${year}`;
  const hasUnbudgeted =
    summary !== null &&
    !summary.unbudgetedNetExpenses.startsWith('-') &&
    /[1-9]/.test(summary.unbudgetedNetExpenses);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <BudgetPeriodPicker year={year} month={month} onChange={changePeriod} />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setAiSuggestOpen(true)}
          className="gap-1.5"
        >
          <Sparkles className="size-4" aria-hidden="true" />
          Milo gợi ý ngân sách
        </Button>
      </div>

      {isLoading || loadError ? (
        <DataLoadState
          loading={isLoading}
          error={loadError}
          onRetry={retry}
          label="Đang tải ngân sách tháng…"
        />
      ) : !budget ? (
        <section
          aria-labelledby="monthly-budget-empty-heading"
          className="rounded-card border border-border bg-card px-5 py-8 text-center shadow-card sm:px-8"
        >
          <span
            aria-hidden="true"
            className="mx-auto flex size-12 items-center justify-center rounded-inner bg-info-bg text-primary"
          >
            <PiggyBank className="size-6" strokeWidth={2} />
          </span>
          <h2
            id="monthly-budget-empty-heading"
            className="mt-3 font-display text-[19px] font-bold leading-7 tracking-[-0.015em] text-navy-950"
          >
            Chưa có ngân sách tháng {periodLabel}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-[13px] leading-5 text-text-secondary">
            Ngân sách là kế hoạch. Nó không làm thay đổi số dư.
          </p>
          <p className="mx-auto mt-1 max-w-md text-[12.5px] leading-5 text-text-secondary">
            Đặt số tiền dự kiến cho từng danh mục chi tiêu để so sánh thực tế với kế hoạch.
          </p>
          <Button
            type="button"
            className="mt-5"
            onClick={() => openForm({ budgetId: null, year, month, notes: null, items: [] })}
          >
            <Plus className="size-4" aria-hidden="true" />
            Tạo ngân sách
          </Button>
        </section>
      ) : (
        <>
          {summary ? (
            <section aria-label={`Tổng quan ngân sách tháng ${periodLabel}`} className="space-y-2">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <SummaryTile label="Đã lên kế hoạch" value={formatMoneyDisplay(summary.planned)} />
                <SummaryTile
                  label="Thực tế"
                  value={formatMoneyDisplay(summary.actual)}
                  hint="Đã trừ hoàn tiền"
                  info="Tổng khoản chi trong tháng ở các danh mục có trong ngân sách, đã trừ tiền được hoàn lại."
                />
                <SummaryTile
                  label="Còn lại"
                  value={formatMoneyDisplay(summary.remaining)}
                  info="Đã lên kế hoạch − Thực tế. Số âm nghĩa là bạn đã chi vượt kế hoạch."
                />
                <SummaryTile
                  label="Tỷ lệ sử dụng"
                  value={formatPercentDisplay(summary.utilizationPercent)}
                  hint={`Trạng thái: ${BUDGET_STATUS_LABELS[summary.status]}`}
                  info="Thực tế ÷ Đã lên kế hoạch × 100. Dưới 80%: Ổn · từ 80% đến 100%: Gần giới hạn · trên 100%: Vượt."
                  progress={{
                    pct: clampPercent(summary.utilizationPercent),
                    label: 'Tỷ lệ sử dụng ngân sách tháng',
                  }}
                />
              </div>
              <p className="flex flex-wrap items-center gap-x-1 text-[12.5px] leading-5 text-text-secondary">
                {hasUnbudgeted ? (
                  <>
                    <span>
                      Chi tiêu chưa có trong ngân sách tháng này:{' '}
                      <span className="font-semibold tabular-nums text-navy-950">
                        {formatMoneyDisplay(summary.unbudgetedNetExpenses)}
                      </span>
                    </span>
                    <InfoTooltip label="Giải thích: Chi tiêu chưa có trong ngân sách">
                      Tiền đã chi trong tháng ở những danh mục chưa có trong ngân sách này (đã trừ
                      hoàn tiền). Thêm danh mục đó vào ngân sách nếu muốn theo dõi.
                    </InfoTooltip>
                  </>
                ) : (
                  'Tất cả chi tiêu đã được lập ngân sách.'
                )}
              </p>
            </section>
          ) : null}

          <section
            aria-labelledby="monthly-budget-heading"
            className="rounded-card border border-border bg-card p-4 shadow-card sm:p-6"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <h2
                  id="monthly-budget-heading"
                  className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
                >
                  Ngân sách tháng {periodLabel}
                </h2>
                <p className="mt-0.5 text-[12.5px] leading-5 text-text-secondary tabular-nums">
                  Thực tế {formatMoneyDisplay(budget.totals.actual)} /{' '}
                  {formatMoneyDisplay(budget.totals.planned)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={budget.totals.status} />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    openForm({
                      budgetId: budget.id,
                      year,
                      month,
                      notes: budget.notes,
                      items: toFormItems(budget),
                    })
                  }
                >
                  <Pencil className="size-4" aria-hidden="true" />
                  Sửa
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-danger-text hover:bg-danger-bg"
                  onClick={() => {
                    deleteMutation.reset();
                    setConfirmingDelete(true);
                  }}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  Xóa
                </Button>
              </div>
            </div>

            <UsageBar
              percent={budget.totals.utilizationPercent}
              status={budget.totals.status}
              label={`Tỷ lệ sử dụng ngân sách tháng ${periodLabel}`}
            />

            {budget.notes ? (
              <p className="mt-3 whitespace-pre-line text-[12.5px] leading-5 text-text-secondary">
                {budget.notes}
              </p>
            ) : null}

            <ul className="mt-4 divide-y divide-border">
              {budget.items.map((item) => (
                <li key={item.id} className="py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 text-sm font-semibold text-navy-950">
                        <span
                          aria-hidden="true"
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: item.category.color ?? 'var(--blue-500)' }}
                        />
                        <span className="truncate">{item.category.name}</span>
                        {item.status !== 'OK' ? (
                          <TriangleAlert
                            className={cn(
                              'size-4 shrink-0',
                              item.status === 'OVER' ? 'text-danger-text' : 'text-warning-text',
                            )}
                            aria-hidden="true"
                          />
                        ) : null}
                      </p>
                      <p
                        className={cn(
                          'mt-0.5 text-[12px] leading-4 tabular-nums',
                          isOverspent(item.remaining)
                            ? 'font-semibold text-danger-text'
                            : 'text-text-secondary',
                        )}
                      >
                        {remainingLabel(item.remaining)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <p className="text-sm font-semibold tabular-nums text-navy-950">
                        {formatMoneyDisplay(item.actualAmount)} /{' '}
                        {formatMoneyDisplay(item.plannedAmount)}
                      </p>
                      <StatusBadge status={item.status} />
                    </div>
                  </div>
                  <UsageBar
                    percent={item.utilizationPercent}
                    status={item.status}
                    label={`Tỷ lệ sử dụng ${item.category.name}`}
                  />
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      {aiSuggestOpen ? (
        <BudgetAiSuggestModal
          open
          year={year}
          month={month}
          onClose={() => setAiSuggestOpen(false)}
          onApply={(items) => {
            setAiSuggestOpen(false);
            openForm({
              budgetId: budget?.id ?? null,
              year,
              month,
              notes: budget?.notes ?? null,
              items,
            });
          }}
        />
      ) : null}

      {form ? (
        <BudgetFormModal
          mode={form.budgetId ? 'edit' : 'create'}
          year={form.year}
          month={form.month}
          categories={categories}
          initialNotes={form.notes}
          initialItems={form.items}
          submitting={saveMutation.isPending}
          serverError={
            saveMutation.error
              ? getApiErrorMessage(saveMutation.error, 'Không thể lưu ngân sách. Vui lòng thử lại.')
              : null
          }
          onClose={() => {
            if (!saveMutation.isPending) setForm(null);
          }}
          onSubmit={(payload) => saveMutation.mutate({ target: form, payload })}
          onCopyPrevious={form.budgetId ? undefined : copyPreviousMonth}
        />
      ) : null}

      {confirmingDelete && budget ? (
        <Modal title={`Xóa ngân sách tháng ${periodLabel}?`} onClose={closeDelete}>
          <p className="text-sm leading-6 text-text-secondary">
            Chỉ kế hoạch ngân sách của tháng này bị xóa. Các giao dịch thực tế và số dư tài khoản
            không bị ảnh hưởng.
          </p>
          {deleteMutation.error ? (
            <div className="mt-3">
              <AlertBanner tone="danger" role="alert">
                {getApiErrorMessage(
                  deleteMutation.error,
                  'Không thể xóa ngân sách. Vui lòng thử lại.',
                )}
              </AlertBanner>
            </div>
          ) : null}
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="secondary"
              onClick={closeDelete}
              disabled={deleteMutation.isPending}
            >
              Giữ lại
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => deleteMutation.mutate(budget.id)}
            >
              {deleteMutation.isPending ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 className="size-4" aria-hidden="true" />
              )}
              Xóa ngân sách
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
