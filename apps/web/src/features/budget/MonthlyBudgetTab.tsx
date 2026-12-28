import { tr } from '@/lib/i18n';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { LoaderCircle, MessageCircle, Pencil, Plus, Trash2, TriangleAlert } from 'lucide-react';
import type { BudgetDto, BudgetStatus } from '@finmate/contracts';
import { DataLoadState } from '@/components/layout/DataLoadState';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { InfoTooltip } from '@/components/ui/info-tooltip';
import { Modal } from '@/features/goals/components/Modal';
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
    ? tr('Vượt {0}', formatMoneyDisplay(value.slice(1)))
    : tr('Còn {0}', formatMoneyDisplay(value));
}

function StatusBadge({ status }: { status: BudgetStatus }) {
  return (
    <span
      className={cn(
        'shrink-0 rounded-control px-2 py-0.5 text-[11px] font-semibold',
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
      className="mt-2 h-2 w-full overflow-hidden rounded-full bg-surface-track"
    >
      <div
        className={cn('h-full rounded-full', STATUS_STYLES[status].bar)}
        style={{ width: `${value}%` }}
      />
    </div>
  );
}

/** Figure label, with how the figure is computed behind an (i) button when given. */
function FigureLabel({ label, info }: { label: string; info?: string }) {
  return (
    <p className="flex items-center gap-1 text-[12px] font-semibold text-text-secondary">
      {label}
      {/* -my-1: the 24px button must not make this label taller than its neighbours. */}
      {info ? (
        <InfoTooltip label={tr('Giải thích: {0}', label)} className="-my-1">
          {info}
        </InfoTooltip>
      ) : null}
    </p>
  );
}

/**
 * `/budgets?tab=monthly`: one category budget per month (docs/DESIGN_SYSTEM.md §9.6).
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
      notify(target.budgetId ? tr('Đã cập nhật ngân sách tháng.') : tr('Đã tạo ngân sách tháng.'));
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
      notify(tr('Đã xóa ngân sách tháng.'));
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BudgetPeriodPicker year={year} month={month} onChange={changePeriod} />
        <Button type="button" variant="outline" onClick={() => setAiSuggestOpen(true)}>
          <MessageCircle className="size-4" aria-hidden="true" />
          {tr('Milo gợi ý ngân sách')}
        </Button>
      </div>

      {isLoading || loadError ? (
        <DataLoadState
          loading={isLoading}
          error={loadError}
          onRetry={retry}
          label={tr('Đang tải ngân sách tháng…')}
        />
      ) : !budget ? (
        <section
          aria-labelledby="monthly-budget-empty-heading"
          className="rounded-card border border-border bg-card px-5 py-8 text-center sm:px-8"
        >
          <h2
            id="monthly-budget-empty-heading"
            className="font-display text-[19px] font-bold leading-7 tracking-[-0.015em] text-navy-950"
          >
            {tr('Chưa có ngân sách tháng {0}', periodLabel)}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-[13px] leading-5 text-text-secondary">
            {tr('Ngân sách là kế hoạch. Nó không làm thay đổi số dư.')}
          </p>
          <p className="mx-auto mt-1 max-w-md text-[12.5px] leading-5 text-text-secondary">
            {tr('Đặt số tiền dự kiến cho từng danh mục chi tiêu để so sánh thực tế với kế hoạch.')}
          </p>
          <Button
            type="button"
            className="mt-5"
            onClick={() => openForm({ budgetId: null, year, month, notes: null, items: [] })}
          >
            <Plus className="size-4" aria-hidden="true" />
            {tr('Tạo ngân sách')}
          </Button>
        </section>
      ) : (
        <>
          {summary ? (
            <section
              aria-label={tr('Tổng quan ngân sách tháng {0}', periodLabel)}
              className="rounded-card border border-border bg-card"
            >
              <div className="grid md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:divide-x md:divide-border">
                <div className="p-4 sm:px-5 xl:grid xl:grid-cols-2 xl:items-center xl:gap-8">
                  <div>
                    <div className="flex items-center justify-between gap-3 xl:justify-start">
                      <FigureLabel
                        label={tr('Còn lại')}
                        info={tr(
                          'Đã lên kế hoạch − Thực tế. Số âm nghĩa là bạn đã chi vượt kế hoạch.',
                        )}
                      />
                      <StatusBadge status={summary.status} />
                    </div>
                    <p
                      className={cn(
                        'mt-1 font-display text-[28px] font-extrabold leading-9 tracking-[-0.02em] tabular-nums sm:text-[32px] sm:leading-10',
                        isOverspent(summary.remaining) ? 'text-danger-text' : 'text-navy-950',
                      )}
                    >
                      {formatMoneyDisplay(summary.remaining)}
                    </p>
                  </div>
                  <div className="mt-2 xl:mt-0">
                    <div className="flex items-center justify-between gap-3">
                      <FigureLabel
                        label={tr('Tỷ lệ sử dụng')}
                        info={tr(
                          'Thực tế ÷ Đã lên kế hoạch × 100. Dưới 80%: Ổn · từ 80% đến 100%: Gần giới hạn · trên 100%: Vượt.',
                        )}
                      />
                      <p className="text-[13px] font-semibold text-navy-950 tabular-nums">
                        {formatPercentDisplay(summary.utilizationPercent)}
                      </p>
                    </div>
                    <UsageBar
                      percent={summary.utilizationPercent}
                      status={summary.status}
                      label={tr('Tỷ lệ sử dụng ngân sách tháng')}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 divide-x divide-border border-t border-border md:border-t-0">
                  <div className="px-4 py-3 sm:px-5 md:py-4">
                    <FigureLabel label={tr('Đã lên kế hoạch')} />
                    <p className="mt-1 font-display text-[17px] font-bold leading-6 text-navy-950 tabular-nums">
                      {formatMoneyDisplay(summary.planned)}
                    </p>
                  </div>
                  <div className="px-4 py-3 sm:px-5 md:py-4">
                    <FigureLabel
                      label={tr('Thực tế')}
                      info={tr(
                        'Tổng khoản chi trong tháng ở các danh mục có trong ngân sách, đã trừ tiền được hoàn lại.',
                      )}
                    />
                    <p className="mt-1 font-display text-[17px] font-bold leading-6 text-navy-950 tabular-nums">
                      {formatMoneyDisplay(summary.actual)}
                    </p>
                    <p className="text-[11.5px] leading-4 text-text-secondary">
                      {tr('Đã trừ hoàn tiền')}
                    </p>
                  </div>
                </div>
              </div>
              <p className="flex items-center gap-x-1 border-t border-border px-4 py-2.5 text-[12.5px] leading-5 text-text-secondary sm:px-5">
                {hasUnbudgeted ? (
                  <>
                    <span>
                      {tr('Chi tiêu chưa có trong ngân sách tháng này: ')}
                      <span className="font-semibold tabular-nums text-navy-950">
                        {formatMoneyDisplay(summary.unbudgetedNetExpenses)}
                      </span>
                    </span>
                    <InfoTooltip label={tr('Giải thích: Chi tiêu chưa có trong ngân sách')}>
                      {tr(
                        'Tiền đã chi trong tháng ở những danh mục chưa có trong ngân sách này (đã trừ hoàn tiền). Thêm danh mục đó vào ngân sách nếu muốn theo dõi.',
                      )}
                    </InfoTooltip>
                  </>
                ) : (
                  tr('Tất cả chi tiêu đã được lập ngân sách.')
                )}
              </p>
            </section>
          ) : null}

          <section
            aria-labelledby="monthly-budget-heading"
            className="rounded-card border border-border bg-card p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id="monthly-budget-heading"
                className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
              >
                {tr('Ngân sách tháng {0}', periodLabel)}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-w-11"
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
                  <span className="max-sm:sr-only">{tr('Sửa')}</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="min-w-11 text-danger-text hover:bg-danger-bg"
                  onClick={() => {
                    deleteMutation.reset();
                    setConfirmingDelete(true);
                  }}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  <span className="max-sm:sr-only">{tr('Xóa')}</span>
                </Button>
              </div>
            </div>

            {budget.notes ? (
              <p className="mt-1 whitespace-pre-line text-[12.5px] leading-5 text-text-secondary">
                {budget.notes}
              </p>
            ) : null}

            <ul className="mt-3 grid xl:grid-cols-2 xl:gap-x-8">
              {budget.items.map((item) => (
                <li key={item.id} className="min-w-0 border-t border-border py-2.5">
                  <div className="flex items-center justify-between gap-3">
                    {/* The note drops under the name when they do not fit on one line. */}
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2.5">
                      <p className="flex min-w-0 items-center gap-2 text-sm font-semibold text-navy-950">
                        <span
                          aria-hidden="true"
                          className="size-2.5 shrink-0 rounded-full"
                          style={{
                            backgroundColor: item.category.color ?? 'var(--category-other)',
                          }}
                        />
                        <span className="truncate">{item.category.name}</span>
                        {item.status !== 'OK' ? (
                          <TriangleAlert
                            className={cn(
                              'hidden size-4 shrink-0 sm:block',
                              item.status === 'OVER' ? 'text-danger-text' : 'text-warning-text',
                            )}
                            aria-hidden="true"
                          />
                        ) : null}
                      </p>
                      <p
                        className={cn(
                          'text-[12px] leading-5 tabular-nums',
                          isOverspent(item.remaining)
                            ? 'font-semibold text-danger-text'
                            : 'text-text-secondary',
                        )}
                      >
                        {remainingLabel(item.remaining)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-x-2 gap-y-0.5 sm:flex-row sm:items-center">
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
                    label={tr('Tỷ lệ sử dụng {0}', item.category.name)}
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
              ? getApiErrorMessage(
                  saveMutation.error,
                  tr('Không thể lưu ngân sách. Vui lòng thử lại.'),
                )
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
        <Modal title={tr('Xóa ngân sách tháng {0}?', periodLabel)} onClose={closeDelete}>
          <p className="text-sm leading-6 text-text-secondary">
            {tr(
              'Chỉ kế hoạch ngân sách của tháng này bị xóa. Các giao dịch thực tế và số dư tài khoản không bị ảnh hưởng.',
            )}
          </p>
          {deleteMutation.error ? (
            <div className="mt-3">
              <AlertBanner tone="danger" role="alert">
                {getApiErrorMessage(
                  deleteMutation.error,
                  tr('Không thể xóa ngân sách. Vui lòng thử lại.'),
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
              {tr('Giữ lại')}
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
              {tr('Xóa ngân sách')}
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
