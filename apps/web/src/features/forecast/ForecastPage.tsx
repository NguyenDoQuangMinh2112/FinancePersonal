import { useEffect, useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Flag, LoaderCircle, Plus, RotateCcw, Trash2, TrendingUp } from 'lucide-react';
import {
  forecastSimulateSchema,
  type ForecastBaselineMode,
  type ForecastResponseDto,
  type ForecastSimulateInput,
  type ForecastWarningDto,
} from '@finmate/contracts';
import { AppShell } from '@/components/layout/AppShell';
import { DataLoadState } from '@/components/layout/DataLoadState';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/auth-context';
import { shellData } from '@/features/dashboard/shell-data';
import { SummaryTile } from '@/features/goals/components/SummaryTile';
import { Toast } from '@/features/goals/components/Toast';
import { formatVndMoney, parseMoneyToCents, todayDateKey } from '@/features/transactions/format';
import { ApiError, apiRequest, getApiErrorMessage } from '@/lib/api-client';
import { createLazyComponent } from '@/lib/lazy-component';
import { cn } from '@/lib/utils';
import type { ForecastChartViewProps } from './ForecastChartView';
import {
  ADJUSTMENT_PRESETS,
  DEFAULT_FORM,
  HORIZON_OPTIONS,
  MAX_ADJUSTMENTS,
  addMonths,
  formatMonthLabel,
  horizonMonthKeys,
  issuesToFieldErrors,
  toSimulateInput,
  type AdjustmentRow,
  type ForecastForm,
} from './forecast-form';

const LazyForecastChart = createLazyComponent<ForecastChartViewProps>(
  () => import('./ForecastChartView').then((module) => ({ default: module.ForecastChartView })),
  {
    fallback: <Skeleton className="h-[240px] w-full sm:h-[280px]" />,
    displayName: 'LazyForecastChart',
  },
);

const DEFAULT_INPUT: ForecastSimulateInput = forecastSimulateSchema.parse({});

const WARNING_COPY: Record<ForecastWarningDto['code'], string> = {
  NEGATIVE_CASH_FLOW: 'chi tiêu dự kiến vượt thu nhập.',
  NEGATIVE_BALANCE: 'số dư khả dụng dự kiến bị âm.',
  BUFFER_BREACH: 'số dư dự kiến thấp hơn mức an toàn.',
};

const BASELINE_OPTIONS: ReadonlyArray<{ value: ForecastBaselineMode; label: string }> = [
  { value: 'TRAILING_3_MONTHS', label: '3 tháng gần nhất' },
  { value: 'CUSTOM', label: 'Tùy chỉnh' },
];

// Row keys only need to be unique within this page.
let rowKeySequence = 0;
const nextRowKey = () => ++rowKeySequence;

const simulateForecast = (input: ForecastSimulateInput) =>
  apiRequest<ForecastResponseDto>('/forecast/simulate', { method: 'POST', body: input });

const isNegative = (money: string) => (parseMoneyToCents(money) ?? 0n) < 0n;
/** Whole-VND digits for prefilling a MoneyInput (zero stays "0" so the field counts as filled). */
const wholeDigits = (money: string) => money.replace('-', '').split('.')[0] ?? '';

interface ToastState {
  id: number;
  message: string;
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1 text-[12px] leading-4 text-danger-text">
      {message}
    </p>
  );
}

/**
 * `/forecast` — what-if cash-flow simulation (DESIGN_SYSTEM §9.13). Every
 * figure comes from `POST /forecast/simulate`, which never writes data; the
 * page only renders the server's decimal strings.
 */
export function ForecastPage() {
  const { user } = useAuth();
  const [form, setForm] = useState<ForecastForm>(DEFAULT_FORM);
  const [result, setResult] = useState<{
    data: ForecastResponseDto;
    input: ForecastSimulateInput;
  } | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [prunedCount, setPrunedCount] = useState(0);
  const [showAllWarnings, setShowAllWarnings] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const { mutate, isPending, error } = useMutation({ mutationFn: simulateForecast });

  useEffect(() => {
    document.title = 'Dự báo tài chính · FinMate';
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Runs once with the defaults (keyed on sign-in, not the user object, so a session
  // refresh never overwrites the user's scenario); later runs come from user actions.
  const signedIn = Boolean(user);
  useEffect(() => {
    if (!signedIn) return;
    mutate(DEFAULT_INPUT, {
      onSuccess: (data) => setResult({ data, input: DEFAULT_INPUT }),
    });
  }, [signedIn, mutate]);

  const notify = (message: string) => {
    setToast((current) => ({ id: (current?.id ?? 0) + 1, message }));
  };

  // Callbacks passed to `mutate` only fire for the latest call, so a slow older run never wins.
  const run = (nextForm: ForecastForm) => {
    const parsed = toSimulateInput(nextForm);
    setShowErrors(!parsed.ok);
    if (!parsed.ok) return;
    mutate(parsed.input, {
      onSuccess: (data) => setResult({ data, input: parsed.input }),
    });
  };

  const update = (patch: Partial<ForecastForm>) => setForm({ ...form, ...patch });
  const updateAndRun = (patch: Partial<ForecastForm>) => {
    const next = { ...form, ...patch };
    setForm(next);
    run(next);
  };

  const startMonth = result?.data.horizon.startMonth ?? addMonths(todayDateKey().slice(0, 7), 1);
  const months = horizonMonthKeys(startMonth, form.horizonMonths);
  const firstMonth = months[0] ?? startMonth;
  const lastMonth = months[months.length - 1] ?? startMonth;

  const changeHorizon = (horizonMonths: number) => {
    const allowed = new Set(horizonMonthKeys(startMonth, horizonMonths));
    const kept = form.adjustments.filter(
      (row) => allowed.has(row.startMonth) && (!row.endMonth || allowed.has(row.endMonth)),
    );
    setPrunedCount(form.adjustments.length - kept.length);
    updateAndRun({ horizonMonths, adjustments: kept });
  };

  const changeBaseline = (baselineMode: ForecastBaselineMode) => {
    if (baselineMode === form.baselineMode) return;
    const assumptions = result?.data.assumptions;
    updateAndRun({
      baselineMode,
      // Custom fields start from the latest computed baseline, for reference.
      ...(baselineMode === 'CUSTOM' && assumptions
        ? {
            customIncomeDigits: form.customIncomeDigits || wholeDigits(assumptions.monthlyIncome),
            customExpensesDigits:
              form.customExpensesDigits || wholeDigits(assumptions.monthlyExpenses),
          }
        : {}),
    });
  };

  const addAdjustment = (preset?: (typeof ADJUSTMENT_PRESETS)[number]) => {
    if (form.adjustments.length >= MAX_ADJUSTMENTS) return;
    const row: AdjustmentRow = {
      key: nextRowKey(),
      label: preset?.label ?? '',
      direction: preset?.direction ?? 'EXPENSE',
      amountDigits: '',
      startMonth: firstMonth,
      endMonth: preset?.monthly ? lastMonth : '',
    };
    update({ adjustments: [...form.adjustments, row] });
  };

  const updateRow = (key: number, patch: Partial<AdjustmentRow>) =>
    update({
      adjustments: form.adjustments.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    });

  const reset = () => {
    setPrunedCount(0);
    setForm(DEFAULT_FORM);
    run(DEFAULT_FORM);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    run(form);
  };

  const parsed = toSimulateInput(form);
  const serverIssues = error instanceof ApiError && error.status === 422 ? error.issues : [];
  const fieldErrors = {
    ...issuesToFieldErrors(serverIssues),
    ...(showErrors && !parsed.ok ? parsed.errors : {}),
  };
  const hasFieldErrors = Object.keys(fieldErrors).length > 0;
  const requestError =
    error && serverIssues.length === 0
      ? getApiErrorMessage(error, 'Không thể chạy dự báo. Vui lòng thử lại.')
      : null;
  const stale =
    result !== null &&
    (!parsed.ok || JSON.stringify(parsed.input) !== JSON.stringify(result.input));
  const data = result?.data;
  const trailing = data?.assumptions.baselineMode === 'TRAILING_3_MONTHS' ? data.assumptions : null;
  const errorProps = (path: string) => ({
    'aria-invalid': fieldErrors[path] ? true : undefined,
    'aria-describedby': fieldErrors[path] ? `forecast-error-${path}` : undefined,
  });

  return (
    <AppShell
      profile={{ displayName: user?.displayName ?? shellData.fallbackName }}
      asOfDate={shellData.asOfDate}
      notifications={shellData.notifications}
      notify={notify}
    >
      <div className="mx-auto max-w-6xl space-y-5">
        <section
          aria-labelledby="forecast-page-heading"
          className="relative overflow-hidden rounded-card border border-[#c9d6fb] p-5 shadow-card sm:p-6"
          style={{
            backgroundImage:
              'radial-gradient(360px 200px at 92% 0%, rgba(79, 125, 243, 0.22), transparent 70%), radial-gradient(320px 180px at 0% 100%, rgba(53, 185, 151, 0.12), transparent 72%), linear-gradient(120deg, #e6edff 0%, #f3f6ff 52%, #eefaf5 100%)',
          }}
        >
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="flex size-12 shrink-0 items-center justify-center rounded-inner bg-[linear-gradient(140deg,#4f7df3_0%,#3e6be0_100%)] text-white shadow-[0_10px_22px_rgba(62,107,224,0.28)]"
            >
              <TrendingUp className="size-6" strokeWidth={2} />
            </span>
            <div>
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-info-text">
                Giả lập
              </p>
              <h1
                id="forecast-page-heading"
                className="mt-0.5 font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[28px]"
              >
                Dự báo tài chính
              </h1>
              <p className="mt-0.5 text-sm leading-5 text-text-secondary">
                {formatMonthLabel(firstMonth)} – {formatMonthLabel(lastMonth)}
              </p>
            </div>
          </div>
        </section>

        <AlertBanner tone="info">
          Chỉ là ước tính — dự báo không bao giờ thay đổi giao dịch, ngân sách hay mục tiêu của bạn.
        </AlertBanner>

        <div className="grid items-start gap-5 lg:grid-cols-12">
          <form
            aria-labelledby="forecast-assumptions-heading"
            noValidate
            onSubmit={handleSubmit}
            className="space-y-4 rounded-card border border-border bg-card p-4 shadow-card sm:p-5 lg:sticky lg:top-4 lg:col-span-4"
          >
            <h2
              id="forecast-assumptions-heading"
              className="font-display text-[17px] font-bold leading-6 text-navy-950"
            >
              Giả định
            </h2>

            <div>
              <Label htmlFor="forecast-horizon">Khoảng dự báo</Label>
              <Select
                id="forecast-horizon"
                value={form.horizonMonths}
                onChange={(event) => changeHorizon(Number(event.target.value))}
              >
                {HORIZON_OPTIONS.map((value) => (
                  <option key={value} value={value}>
                    {value} tháng
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <p className="text-sm font-medium text-text-primary">Mức cơ sở</p>
              <div role="group" aria-label="Mức cơ sở" className="mt-1.5 flex gap-2">
                {BASELINE_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={form.baselineMode === option.value}
                    onClick={() => changeBaseline(option.value)}
                    className={cn(
                      'h-9 flex-1 rounded-pill border px-3 text-[12.5px] font-semibold transition-colors',
                      form.baselineMode === option.value
                        ? 'border-primary bg-info-bg text-info-text'
                        : 'border-border bg-card text-text-secondary hover:bg-surface-hover',
                    )}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              {form.baselineMode === 'TRAILING_3_MONTHS' ? (
                <div className="mt-2 rounded-inner bg-surface-subtle p-3 text-[12.5px] leading-5">
                  <p className="flex justify-between gap-2">
                    <span className="text-text-secondary">Thu nhập hằng tháng</span>
                    <span className="font-semibold tabular-nums">
                      {formatVndMoney(trailing?.monthlyIncome)}
                    </span>
                  </p>
                  <p className="flex justify-between gap-2">
                    <span className="text-text-secondary">Chi tiêu hằng tháng</span>
                    <span className="font-semibold tabular-nums">
                      {formatVndMoney(trailing?.monthlyExpenses)}
                    </span>
                  </p>
                  {trailing ? (
                    <p className="mt-1 text-[11.5px] text-text-tertiary">
                      {trailing.trailingMonths.length > 0
                        ? `Trung bình ${trailing.trailingMonths.map(formatMonthLabel).join(', ')}`
                        : 'Chưa có tháng nào hoàn chỉnh — mức cơ sở là 0.'}
                    </p>
                  ) : null}
                </div>
              ) : (
                <div className="mt-2 space-y-3">
                  <div>
                    <Label htmlFor="forecast-custom-income">Thu nhập hằng tháng</Label>
                    <MoneyInput
                      id="forecast-custom-income"
                      value={form.customIncomeDigits}
                      onValueChange={(customIncomeDigits) => update({ customIncomeDigits })}
                      {...errorProps('customMonthlyIncome')}
                    />
                    <FieldError
                      id="forecast-error-customMonthlyIncome"
                      message={fieldErrors.customMonthlyIncome}
                    />
                  </div>
                  <div>
                    <Label htmlFor="forecast-custom-expenses">Chi tiêu hằng tháng</Label>
                    <MoneyInput
                      id="forecast-custom-expenses"
                      value={form.customExpensesDigits}
                      onValueChange={(customExpensesDigits) => update({ customExpensesDigits })}
                      {...errorProps('customMonthlyExpenses')}
                    />
                    <FieldError
                      id="forecast-error-customMonthlyExpenses"
                      message={fieldErrors.customMonthlyExpenses}
                    />
                  </div>
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="forecast-opening">Số dư khả dụng đầu kỳ</Label>
                {form.openingDigits ? (
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    className="h-auto px-0 text-[12px]"
                    onClick={() => update({ openingDigits: '' })}
                  >
                    Dùng số dư hiện tại
                  </Button>
                ) : null}
              </div>
              <MoneyInput
                id="forecast-opening"
                value={form.openingDigits}
                placeholder="Số dư hiện tại"
                onValueChange={(openingDigits) => update({ openingDigits })}
                {...errorProps('openingLiquidBalance')}
              />
              <FieldError
                id="forecast-error-openingLiquidBalance"
                message={fieldErrors.openingLiquidBalance}
              />
            </div>

            <div>
              <Label htmlFor="forecast-buffer">Mức an toàn (tùy chọn)</Label>
              <MoneyInput
                id="forecast-buffer"
                value={form.bufferDigits}
                placeholder="0"
                onValueChange={(bufferDigits) => update({ bufferDigits })}
                {...errorProps('safetyBuffer')}
              />
              <FieldError id="forecast-error-safetyBuffer" message={fieldErrors.safetyBuffer} />
            </div>

            <div className="space-y-2 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--info)]"
                  checked={form.includePlannedShopping}
                  onChange={(event) =>
                    updateAndRun({ includePlannedShopping: event.target.checked })
                  }
                />
                Bao gồm mua sắm dự kiến
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--info)]"
                  checked={form.includePlannedEvents}
                  onChange={(event) => updateAndRun({ includePlannedEvents: event.target.checked })}
                />
                Bao gồm sự kiện dự kiến
              </label>
              {data && (parseMoneyToCents(data.unscheduledShoppingTotal) ?? 0n) > 0n ? (
                <p className="text-[12px] text-text-tertiary">
                  Mua sắm chưa có ngày (không được dự báo):{' '}
                  {formatVndMoney(data.unscheduledShoppingTotal)}
                </p>
              ) : null}
            </div>

            <fieldset className="space-y-3">
              <legend className="text-sm font-medium text-text-primary">
                Điều chỉnh ({form.adjustments.length}/{MAX_ADJUSTMENTS})
              </legend>
              {prunedCount > 0 ? (
                <p className="text-[12px] text-warning-text">
                  Đã bỏ {prunedCount} điều chỉnh nằm ngoài khoảng dự báo mới.
                </p>
              ) : null}
              {form.adjustments.map((row, index) => {
                const n = index + 1;
                const path = (field: string) => `adjustments.${index}.${field}`;
                return (
                  <div
                    key={row.key}
                    className="space-y-2 rounded-inner border border-border p-3"
                    aria-label={`Điều chỉnh ${n}`}
                    role="group"
                  >
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <Label htmlFor={`forecast-adj-label-${row.key}`} className="sr-only">
                          Tên điều chỉnh {n}
                        </Label>
                        <Input
                          id={`forecast-adj-label-${row.key}`}
                          value={row.label}
                          maxLength={80}
                          placeholder="Tên điều chỉnh"
                          onChange={(event) => updateRow(row.key, { label: event.target.value })}
                          aria-invalid={fieldErrors[path('label')] ? true : undefined}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Xoá điều chỉnh ${n}`}
                        onClick={() =>
                          update({
                            adjustments: form.adjustments.filter((item) => item.key !== row.key),
                          })
                        }
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label htmlFor={`forecast-adj-direction-${row.key}`} className="sr-only">
                          Loại điều chỉnh {n}
                        </Label>
                        <Select
                          id={`forecast-adj-direction-${row.key}`}
                          value={row.direction}
                          onChange={(event) =>
                            updateRow(row.key, {
                              direction: event.target.value === 'INCOME' ? 'INCOME' : 'EXPENSE',
                            })
                          }
                        >
                          <option value="EXPENSE">Chi tiêu</option>
                          <option value="INCOME">Thu nhập</option>
                        </Select>
                      </div>
                      <div>
                        <Label htmlFor={`forecast-adj-amount-${row.key}`} className="sr-only">
                          Số tiền điều chỉnh {n}
                        </Label>
                        <MoneyInput
                          id={`forecast-adj-amount-${row.key}`}
                          value={row.amountDigits}
                          placeholder="Số tiền"
                          onValueChange={(amountDigits) => updateRow(row.key, { amountDigits })}
                          aria-invalid={fieldErrors[path('amount')] ? true : undefined}
                        />
                      </div>
                      <div>
                        <Label htmlFor={`forecast-adj-start-${row.key}`} className="sr-only">
                          Tháng bắt đầu {n}
                        </Label>
                        <Select
                          id={`forecast-adj-start-${row.key}`}
                          value={row.startMonth}
                          onChange={(event) =>
                            updateRow(row.key, { startMonth: event.target.value })
                          }
                        >
                          {months.map((month) => (
                            <option key={month} value={month}>
                              {formatMonthLabel(month)}
                            </option>
                          ))}
                        </Select>
                      </div>
                      <div>
                        <Label htmlFor={`forecast-adj-end-${row.key}`} className="sr-only">
                          Tháng kết thúc {n}
                        </Label>
                        <Select
                          id={`forecast-adj-end-${row.key}`}
                          value={row.endMonth}
                          onChange={(event) => updateRow(row.key, { endMonth: event.target.value })}
                          aria-invalid={fieldErrors[path('endMonth')] ? true : undefined}
                        >
                          <option value="">Một lần</option>
                          {months.map((month) => (
                            <option key={month} value={month}>
                              Đến {formatMonthLabel(month)}
                            </option>
                          ))}
                        </Select>
                      </div>
                    </div>
                    {['label', 'amount', 'startMonth', 'endMonth'].map((field) => (
                      <FieldError
                        key={field}
                        id={`forecast-error-${path(field)}`}
                        message={fieldErrors[path(field)]}
                      />
                    ))}
                  </div>
                );
              })}
              {form.adjustments.length < MAX_ADJUSTMENTS ? (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => addAdjustment()}>
                    <Plus className="size-4" aria-hidden="true" />
                    Thêm điều chỉnh
                  </Button>
                  {ADJUSTMENT_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => addAdjustment(preset)}
                      className="h-9 rounded-pill border border-border bg-card px-3 text-[12px] font-medium text-text-secondary hover:bg-surface-hover"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </fieldset>

            <div className="flex gap-2 border-t border-border pt-4">
              <Button type="button" variant="ghost" onClick={reset} disabled={isPending}>
                <RotateCcw className="size-4" aria-hidden="true" />
                Đặt lại
              </Button>
              <Button type="submit" className="flex-1" disabled={isPending}>
                {isPending ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : null}
                {isPending ? 'Đang chạy…' : 'Chạy dự báo'}
              </Button>
            </div>
          </form>

          <section aria-label="Kết quả dự báo" className="space-y-4 lg:col-span-8">
            {hasFieldErrors ? (
              <AlertBanner tone="danger" title="Dữ liệu chưa hợp lệ">
                Sửa dữ liệu để cập nhật kết quả dự báo.
              </AlertBanner>
            ) : null}
            {requestError && data ? <AlertBanner tone="danger">{requestError}</AlertBanner> : null}

            {!data ? (
              <DataLoadState
                loading={isPending || (!requestError && !hasFieldErrors)}
                error={requestError}
                onRetry={() => run(form)}
                label="Đang chạy dự báo…"
              />
            ) : (
              <ForecastResults
                data={data}
                stale={stale}
                showAllWarnings={showAllWarnings}
                onShowAllWarnings={() => setShowAllWarnings(true)}
              />
            )}
          </section>
        </div>
      </div>
      <Toast message={toast?.message ?? null} />
    </AppShell>
  );
}

interface ForecastResultsProps {
  data: ForecastResponseDto;
  stale: boolean;
  showAllWarnings: boolean;
  onShowAllWarnings: () => void;
}

function ForecastResults({
  data,
  stale,
  showAllWarnings,
  onShowAllWarnings,
}: ForecastResultsProps) {
  const { totals } = data;
  const lowestMonth = data.months.find(
    (month) => month.closingLiquidBalance === totals.minimumLiquidBalance,
  );
  const warnings = showAllWarnings ? data.warnings : data.warnings.slice(0, 3);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-pill bg-info-bg px-3 py-1 text-[12px] font-semibold text-info-text">
          Ước tính — không phải số liệu thực tế
        </span>
        {stale ? (
          <span
            role="status"
            className="rounded-pill bg-warning-bg px-3 py-1 text-[12px] font-semibold text-warning-text"
          >
            Kết quả cũ — chạy lại để cập nhật
          </span>
        ) : null}
      </div>

      <div className={cn('space-y-4 transition-opacity', stale && 'opacity-60')}>
        <div className="grid gap-4 sm:grid-cols-2">
          <SummaryTile
            label="Dòng tiền ròng"
            value={formatVndMoney(totals.netCashFlow)}
            hint={`Thu ${formatVndMoney(totals.income)} · Chi ${formatVndMoney(totals.expenses)}`}
          />
          <SummaryTile
            label="Số dư khả dụng cuối kỳ"
            value={formatVndMoney(totals.endingLiquidBalance)}
          />
          <SummaryTile
            label="Số dư thấp nhất"
            value={formatVndMoney(totals.minimumLiquidBalance)}
            hint={lowestMonth ? formatMonthLabel(lowestMonth.month) : undefined}
          />
          <SummaryTile
            label="Số tháng dòng tiền âm"
            value={String(totals.negativeCashFlowMonths.length)}
            hint={
              totals.negativeCashFlowMonths.length > 0
                ? totals.negativeCashFlowMonths.map(formatMonthLabel).join(', ')
                : 'Không có tháng nào.'
            }
          />
        </div>

        {data.annualAssessment.map((year) => {
          const noTarget = (parseMoneyToCents(year.annualSavingsTarget) ?? 0n) === 0n;
          const pct = year.attainmentPercent === null ? 0 : Number(year.attainmentPercent);
          const shortfall = isNegative(year.variance);
          return (
            <article
              key={year.year}
              aria-label={`Đánh giá năm ${year.year}`}
              className="rounded-card border border-border bg-card p-4 shadow-card"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-[15px] font-bold text-navy-950">
                  Năm {year.year}
                </h3>
                <span className="rounded-pill bg-surface-subtle px-2.5 py-0.5 text-[11.5px] font-semibold text-text-secondary">
                  {year.complete ? 'Hoàn chỉnh' : 'Một phần'}
                </span>
              </div>
              <p className="mt-1 text-[12.5px] text-text-secondary">
                Tiết kiệm dự kiến{' '}
                <span className="font-semibold text-navy-950 tabular-nums">
                  {formatVndMoney(year.projectedAnnualSavings)}
                </span>
                {noTarget
                  ? ' · Chưa có mục tiêu năm'
                  : ` / mục tiêu năm ${formatVndMoney(year.annualSavingsTarget)}`}
              </p>
              {noTarget ? null : (
                <>
                  <div
                    role="progressbar"
                    aria-label={`Mức đạt mục tiêu năm ${year.year}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.min(100, Math.max(0, pct))}
                    className="mt-2 h-2 w-full overflow-hidden rounded-pill bg-surface-track"
                  >
                    <div
                      className="h-full rounded-pill bg-success"
                      style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                    />
                  </div>
                  <p
                    className={cn(
                      'mt-1.5 text-[12px] font-medium',
                      shortfall ? 'text-danger-text' : 'text-success-text',
                    )}
                  >
                    {shortfall
                      ? `Còn thiếu ${formatVndMoney(year.variance.replace('-', ''))}`
                      : /[1-9]/.test(year.variance)
                        ? `Vượt mục tiêu ${formatVndMoney(year.variance)}`
                        : 'Đạt đúng mục tiêu'}
                  </p>
                </>
              )}
            </article>
          );
        })}

        <section
          aria-labelledby="forecast-chart-heading"
          className="rounded-card border border-border bg-card p-4 shadow-card"
        >
          <h3
            id="forecast-chart-heading"
            className="mb-2 font-display text-[15px] font-bold text-navy-950"
          >
            Biểu đồ số dư khả dụng
          </h3>
          <LazyForecastChart
            // Chart points are display-only numbers; amounts stay decimal strings everywhere else.
            points={data.months.map((month) => ({
              label: formatMonthLabel(month.month).replace('Tháng ', 'T'),
              balance: Number(month.closingLiquidBalance),
            }))}
            buffer={Number(data.assumptions.safetyBuffer)}
          />
        </section>

        {data.warnings.length > 0 ? (
          <div className="space-y-2">
            {warnings.map((warning) => (
              <AlertBanner key={`${warning.code}-${warning.month}`} tone="warning">
                {formatMonthLabel(warning.month)}: {WARNING_COPY[warning.code]}
              </AlertBanner>
            ))}
            {!showAllWarnings && data.warnings.length > 3 ? (
              <Button type="button" variant="link" size="sm" onClick={onShowAllWarnings}>
                Xem thêm {data.warnings.length - 3} cảnh báo
              </Button>
            ) : null}
          </div>
        ) : null}

        <section
          aria-labelledby="forecast-table-heading"
          className="rounded-card border border-border bg-card shadow-card"
        >
          <h3
            id="forecast-table-heading"
            className="px-4 pt-4 font-display text-[15px] font-bold text-navy-950"
          >
            Bảng dự báo theo tháng
          </h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[640px] text-right text-[12.5px] tabular-nums">
              <thead className="sticky top-0 bg-card text-[11px] uppercase tracking-[0.04em] text-text-tertiary">
                <tr>
                  <th scope="col" className="px-4 py-2 text-left font-semibold">
                    Tháng
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Số dư đầu kỳ
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Thu nhập
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Chi tiêu
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Dòng tiền ròng
                  </th>
                  <th scope="col" className="px-4 py-2 font-semibold">
                    Số dư cuối kỳ
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.months.map((month) => {
                  const flagged = month.negativeCashFlow || isNegative(month.closingLiquidBalance);
                  return (
                    <tr
                      key={month.month}
                      className={cn('border-t border-border', flagged && 'bg-danger-bg')}
                    >
                      <th scope="row" className="px-4 py-2 text-left font-medium text-navy-950">
                        <span className="inline-flex items-center gap-1.5">
                          {formatMonthLabel(month.month)}
                          {flagged ? (
                            <Flag className="size-3.5 text-danger-text" aria-label="Cần chú ý" />
                          ) : null}
                        </span>
                      </th>
                      <td className="px-3 py-2">{formatVndMoney(month.openingLiquidBalance)}</td>
                      <td className="px-3 py-2">{formatVndMoney(month.totalIncome)}</td>
                      <td
                        className="px-3 py-2"
                        title={`Cơ sở ${formatVndMoney(month.baselineExpenses)} · Mua sắm ${formatVndMoney(month.plannedShopping)} · Sự kiện ${formatVndMoney(month.plannedEvents)} · Điều chỉnh ${formatVndMoney(month.adjustmentExpenses)}`}
                      >
                        {formatVndMoney(month.totalExpenses)}
                      </td>
                      <td
                        className={cn(
                          'px-3 py-2 font-semibold',
                          isNegative(month.netCashFlow) ? 'text-danger-text' : 'text-success-text',
                        )}
                      >
                        {formatVndMoney(month.netCashFlow)}
                      </td>
                      <td className="px-4 py-2 font-semibold text-navy-950">
                        {formatVndMoney(month.closingLiquidBalance)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
