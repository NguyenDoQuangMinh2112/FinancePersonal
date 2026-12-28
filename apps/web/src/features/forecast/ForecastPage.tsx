import { tr } from '@/lib/i18n';
import { useEffect, useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Flag, LoaderCircle, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Link } from 'react-router';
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
import { FieldMessage, FormField } from '@/components/ui/form-field';
import { InfoTooltip } from '@/components/ui/info-tooltip';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { PageGuide } from '@/components/ui/page-guide';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/auth-context';
import { shellData } from '@/features/dashboard/shell-data';
import { MiloInsightCard } from '@/features/reports/MiloInsightCard';
import { ReportCard, SummaryPanel } from '@/features/reports/report-components';
import { signedMoneyTone } from '@/features/reports/report-format';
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
import { describeAdjustment, describeCustomBaseline } from './forecast-preview';

const LazyForecastChart = createLazyComponent<ForecastChartViewProps>(
  () => import('./ForecastChartView').then((module) => ({ default: module.ForecastChartView })),
  {
    fallback: <Skeleton className="h-[240px] w-full sm:h-[280px]" />,
    displayName: 'LazyForecastChart',
  },
);

const DEFAULT_INPUT: ForecastSimulateInput = forecastSimulateSchema.parse({});

const WARNING_COPY: Record<ForecastWarningDto['code'], string> = {
  NEGATIVE_CASH_FLOW: tr('chi tiêu dự kiến vượt thu nhập.'),
  NEGATIVE_BALANCE: tr('số dư khả dụng dự kiến bị âm.'),
  BUFFER_BREACH: tr('số dư dự kiến thấp hơn mức an toàn.'),
};

const BASELINE_OPTIONS: ReadonlyArray<{ value: ForecastBaselineMode; label: string }> = [
  { value: 'TRAILING_3_MONTHS', label: tr('3 tháng gần nhất') },
  { value: 'CUSTOM', label: tr('Tùy chỉnh') },
];

// Row keys only need to be unique within this page.
let rowKeySequence = 0;
const nextRowKey = () => ++rowKeySequence;

const simulateForecast = async (input: ForecastSimulateInput) => {
  const data = await apiRequest<ForecastResponseDto | undefined>('/forecast/simulate', {
    method: 'POST',
    body: input,
  });
  // An empty body (e.g. from a proxy) must surface as the error state, not a render crash.
  if (!data) throw new Error('Empty forecast response');
  return data;
};

const isNegative = (money: string) => (parseMoneyToCents(money) ?? 0n) < 0n;
/** Whole-VND digits for prefilling a MoneyInput (zero stays "0" so the field counts as filled). */
const wholeDigits = (money: string) => money.replace('-', '').split('.')[0] ?? '';

interface ToastState {
  id: number;
  message: string;
}

/**
 * `/forecast`: what-if cash-flow simulation (DESIGN_SYSTEM §9.13). Every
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
    document.title = tr('Dự báo tài chính · FinMate');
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
      ? getApiErrorMessage(error, tr('Không thể chạy dự báo. Vui lòng thử lại.'))
      : null;
  const stale =
    result !== null &&
    (!parsed.ok || JSON.stringify(parsed.input) !== JSON.stringify(result.input));
  const data = result?.data;
  const trailing = data?.assumptions.baselineMode === 'TRAILING_3_MONTHS' ? data.assumptions : null;
  // Only known when the last run derived the opening balance from the accounts.
  const currentBalance =
    data?.assumptions.openingLiquidBalanceSource === 'DERIVED_CURRENT'
      ? data.assumptions.openingLiquidBalance
      : null;
  const baselinePreview =
    form.baselineMode === 'CUSTOM'
      ? describeCustomBaseline(
          form.customIncomeDigits,
          form.customExpensesDigits,
          form.horizonMonths,
        )
      : null;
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
      <div className="space-y-5">
        <section aria-labelledby="forecast-page-heading" className="ledger-rule">
          <h1
            id="forecast-page-heading"
            className="font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[28px]"
          >
            {tr('Dự báo tài chính')}
          </h1>
          <p className="mt-1 text-sm leading-5 text-text-secondary">
            {tr(
              '{0} – {1}. Chỉ là ước tính, dự báo không bao giờ thay đổi giao dịch, ngân sách hay mục tiêu của bạn.',
              formatMonthLabel(firstMonth),
              formatMonthLabel(lastMonth),
            )}
          </p>
        </section>

        <PageGuide
          id="forecast"
          summary={tr(
            'Lập kế hoạch cho các tháng tới: dự báo lấy thu nhập trừ chi tiêu dự kiến của từng tháng để cho bạn biết số dư còn lại và số tiền có thể để dành.',
          )}
          steps={[
            tr(
              'Dự báo bắt đầu từ tháng sau. Mức cơ sở mặc định là trung bình thu nhập và chi tiêu ròng của 3 tháng gần nhất đã kết thúc; chọn “Tùy chỉnh” để tự nhập.',
            ),
            <>
              {tr('Khoản chi dự kiến được cộng vào đúng tháng: món cần mua có ngày dự kiến ở ')}
              <Link to="/shopping" className="font-semibold underline">
                {tr('Mua sắm')}
              </Link>
              {tr(' và chi phí dự kiến của sự kiện ở ')}
              <Link to="/calendar" className="font-semibold underline">
                {tr('Lịch & Sự kiện')}
              </Link>
              {tr('. Khoản khác thì thêm ở “Điều chỉnh”.')}
            </>,
            tr(
              'Mỗi tháng: số dư cuối kỳ = số dư đầu kỳ + thu nhập − chi tiêu. Tháng đầu tiên bắt đầu từ số dư hiện tại của các tài khoản, không tính tài khoản tiết kiệm.',
            ),
            <>
              {tr(
                'Phần “Năm …” so sánh số tiền dự kiến để dành được với mục tiêu tiết kiệm năm, lấy từ ',
              )}
              <Link to="/goals" className="font-semibold underline">
                {tr('Mục tiêu năm')}
              </Link>
              {tr('. Nếu còn thiếu, thử giảm chi hoặc thêm điều chỉnh rồi chạy lại.')}
            </>,
            tr(
              'Đổi khoảng dự báo, mức cơ sở hoặc ô “Bao gồm…” sẽ chạy lại ngay; các thay đổi khác cần bấm “Chạy dự báo”.',
            ),
          ]}
        />

        {/* xl, not lg: at 1024px beside the sidebar the month table has no room for the form. */}
        <div className="grid items-start gap-5 xl:grid-cols-12">
          <section aria-label={tr('Kết quả dự báo')} className="min-w-0 space-y-4 xl:col-span-8">
            {hasFieldErrors ? (
              <AlertBanner tone="danger" title={tr('Dữ liệu chưa hợp lệ')}>
                {tr('Sửa dữ liệu để cập nhật kết quả dự báo.')}
              </AlertBanner>
            ) : null}
            {requestError && data ? <AlertBanner tone="danger">{requestError}</AlertBanner> : null}

            {!data ? (
              <DataLoadState
                loading={isPending || (!requestError && !hasFieldErrors)}
                error={requestError}
                onRetry={() => run(form)}
                label={tr('Đang chạy dự báo…')}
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

          {/* Not sticky: the form is taller than a laptop screen, which would hide its submit button. */}
          <form
            id="forecast-assumptions"
            aria-labelledby="forecast-assumptions-heading"
            noValidate
            onSubmit={handleSubmit}
            className="scroll-mt-4 space-y-4 rounded-card border border-border bg-card p-4 sm:p-5 xl:col-span-4"
          >
            <h2
              id="forecast-assumptions-heading"
              className="font-display text-[17px] font-bold leading-6 text-navy-950"
            >
              {tr('Giả định')}
            </h2>

            <FormField
              id="forecast-horizon"
              label={tr('Khoảng dự báo')}
              hint={tr(
                'Bắt đầu từ {0}. Đổi lựa chọn là dự báo chạy lại ngay.',
                formatMonthLabel(firstMonth),
              )}
            >
              {(field) => (
                <Select
                  {...field}
                  value={form.horizonMonths}
                  onChange={(event) => changeHorizon(Number(event.target.value))}
                >
                  {HORIZON_OPTIONS.map((value) => (
                    <option key={value} value={value}>
                      {tr('{0} tháng', value)}
                    </option>
                  ))}
                </Select>
              )}
            </FormField>

            <div>
              <div className="flex items-center gap-1">
                <p className="text-sm font-medium text-text-primary">{tr('Mức cơ sở')}</p>
                <InfoTooltip label={tr('Giải thích: Mức cơ sở')}>
                  {tr(
                    'Thu nhập và chi tiêu dự kiến cho mỗi tháng. “3 tháng gần nhất” lấy trung bình của 3 tháng đã kết thúc gần nhất (chi tiêu đã trừ tiền được hoàn lại); “Tùy chỉnh” để bạn tự nhập.',
                  )}
                </InfoTooltip>
              </div>
              <div role="group" aria-label={tr('Mức cơ sở')} className="mt-1.5 flex gap-2">
                {BASELINE_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={form.baselineMode === option.value}
                    onClick={() => changeBaseline(option.value)}
                    className={cn(
                      'h-11 flex-1 rounded-control border px-3 text-[12.5px] font-semibold transition-colors lg:h-10',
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
                    <span className="text-text-secondary">{tr('Thu nhập hằng tháng')}</span>
                    <span className="font-semibold tabular-nums">
                      {formatVndMoney(trailing?.monthlyIncome)}
                    </span>
                  </p>
                  <p className="flex justify-between gap-2">
                    <span className="text-text-secondary">{tr('Chi tiêu hằng tháng')}</span>
                    <span className="font-semibold tabular-nums">
                      {formatVndMoney(trailing?.monthlyExpenses)}
                    </span>
                  </p>
                  {trailing ? (
                    <p className="mt-1 text-[11.5px] text-text-secondary">
                      {trailing.trailingMonths.length > 0
                        ? tr(
                            'Trung bình {0}',
                            trailing.trailingMonths.map(formatMonthLabel).join(', '),
                          )
                        : tr(
                            'Chưa có tháng nào hoàn chỉnh, mức cơ sở là 0. Chọn “Tùy chỉnh” để tự nhập.',
                          )}
                    </p>
                  ) : null}
                </div>
              ) : (
                <div className="mt-2 space-y-3">
                  <FormField
                    id="forecast-custom-income"
                    label={tr('Thu nhập hằng tháng')}
                    required
                    hint={tr(
                      'Số tiền bạn dự kiến nhận mỗi tháng (lương, thưởng…); nhập 0 nếu không có.',
                    )}
                    error={fieldErrors.customMonthlyIncome}
                  >
                    {(field) => (
                      <MoneyInput
                        {...field}
                        value={form.customIncomeDigits}
                        placeholder="15.000.000"
                        onValueChange={(customIncomeDigits) => update({ customIncomeDigits })}
                      />
                    )}
                  </FormField>
                  <FormField
                    id="forecast-custom-expenses"
                    label={tr('Chi tiêu hằng tháng')}
                    required
                    hint={tr(
                      'Chi tiêu thường ngày mỗi tháng, chưa gồm mua sắm, sự kiện và điều chỉnh bên dưới.',
                    )}
                    error={fieldErrors.customMonthlyExpenses}
                  >
                    {(field) => (
                      <MoneyInput
                        {...field}
                        value={form.customExpensesDigits}
                        placeholder="12.000.000"
                        onValueChange={(customExpensesDigits) => update({ customExpensesDigits })}
                      />
                    )}
                  </FormField>
                  {baselinePreview ? (
                    <AlertBanner tone="info" title={tr('Xem trước')}>
                      {baselinePreview}
                    </AlertBanner>
                  ) : null}
                </div>
              )}
            </div>

            <div className="space-y-1">
              <FormField
                id="forecast-opening"
                label={tr('Số dư khả dụng đầu kỳ')}
                info={tr(
                  'Tiền bạn có thể chi ngay: tiền mặt, ngân hàng, ví điện tử (không tính tài khoản tiết kiệm). Dự báo bắt đầu từ số này rồi cộng dòng tiền của từng tháng.',
                )}
                hint={
                  form.openingDigits
                    ? tr('Đang dùng số bạn nhập thay cho số dư hiện tại.')
                    : tr(
                        'Để trống để dùng số dư hiện tại của các tài khoản{0}.',
                        currentBalance ? ` (${formatVndMoney(currentBalance)})` : '',
                      )
                }
                error={fieldErrors.openingLiquidBalance}
              >
                {(field) => (
                  <MoneyInput
                    {...field}
                    value={form.openingDigits}
                    placeholder={tr('Số dư hiện tại')}
                    onValueChange={(openingDigits) => update({ openingDigits })}
                  />
                )}
              </FormField>
              {form.openingDigits ? (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="px-0 text-[12px]"
                  onClick={() => update({ openingDigits: '' })}
                >
                  {tr('Dùng số dư hiện tại')}
                </Button>
              ) : null}
            </div>

            <FormField
              id="forecast-buffer"
              label={tr('Mức an toàn (tùy chọn)')}
              hint={tr(
                'Số dư tối thiểu bạn muốn luôn giữ, ví dụ 5.000.000đ. Tháng nào dự kiến thấp hơn sẽ có cảnh báo.',
              )}
              error={fieldErrors.safetyBuffer}
            >
              {(field) => (
                <MoneyInput
                  {...field}
                  value={form.bufferDigits}
                  placeholder="0"
                  onValueChange={(bufferDigits) => update({ bufferDigits })}
                />
              )}
            </FormField>

            <div className="space-y-2 text-sm">
              <div>
                <label className="flex min-h-11 items-center gap-2 lg:min-h-10">
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--info)]"
                    aria-describedby="forecast-shopping-hint"
                    checked={form.includePlannedShopping}
                    onChange={(event) =>
                      updateAndRun({ includePlannedShopping: event.target.checked })
                    }
                  />
                  {tr('Bao gồm mua sắm dự kiến')}
                </label>
                <p
                  id="forecast-shopping-hint"
                  className="ml-6 text-xs leading-[18px] text-text-secondary"
                >
                  {tr('Cộng giá dự kiến của món đang chờ mua vào tháng có ngày dự kiến mua.')}
                </p>
              </div>
              <div>
                <label className="flex min-h-11 items-center gap-2 lg:min-h-10">
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--info)]"
                    aria-describedby="forecast-events-hint"
                    checked={form.includePlannedEvents}
                    onChange={(event) =>
                      updateAndRun({ includePlannedEvents: event.target.checked })
                    }
                  />
                  {tr('Bao gồm sự kiện dự kiến')}
                </label>
                <p
                  id="forecast-events-hint"
                  className="ml-6 text-xs leading-[18px] text-text-secondary"
                >
                  {tr('Cộng chi phí dự kiến chưa thanh toán của sự kiện vào tháng diễn ra.')}
                </p>
              </div>
              {data && (parseMoneyToCents(data.unscheduledShoppingTotal) ?? 0n) > 0n ? (
                <p className="text-[12px] leading-[18px] text-text-secondary">
                  {tr(
                    'Mua sắm chưa có ngày (không được dự báo): {0}. ',
                    formatVndMoney(data.unscheduledShoppingTotal),
                  )}
                  <Link to="/shopping" className="font-semibold text-primary underline">
                    {tr('Đặt ngày dự kiến mua')}
                  </Link>
                  {tr(' để tính vào dự báo.')}
                </p>
              ) : null}
            </div>

            <fieldset className="space-y-3" aria-describedby="forecast-adjustments-hint">
              <legend className="text-sm font-medium text-text-primary">
                {tr('Điều chỉnh ({0}/{1})', form.adjustments.length, MAX_ADJUSTMENTS)}
              </legend>
              <p
                id="forecast-adjustments-hint"
                className="-mt-1.5 text-xs leading-[18px] text-text-secondary"
              >
                {tr(
                  'Khoản thu hoặc chi giả định để thử, ví dụ mua laptop hay tăng lương. Tiền để dành thêm cũng chọn loại “Chi tiêu” vì nó rời khỏi số dư khả dụng.',
                )}
              </p>
              {prunedCount > 0 ? (
                <p className="text-[12px] text-warning-text">
                  {tr('Đã bỏ {0} điều chỉnh nằm ngoài khoảng dự báo mới.', prunedCount)}
                </p>
              ) : null}
              {form.adjustments.map((row, index) => {
                const n = index + 1;
                const path = (field: string) => `adjustments.${index}.${field}`;
                const preview = describeAdjustment(row);
                return (
                  <div
                    key={row.key}
                    className="space-y-2 rounded-inner border border-border p-3"
                    aria-label={tr('Điều chỉnh {0}', n)}
                    role="group"
                  >
                    <div className="flex items-end gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <Label
                          htmlFor={`forecast-adj-label-${row.key}`}
                          className="text-xs text-text-secondary"
                        >
                          {tr('Tên điều chỉnh')}
                          <span className="sr-only"> {n}</span>
                        </Label>
                        <Input
                          id={`forecast-adj-label-${row.key}`}
                          value={row.label}
                          maxLength={80}
                          placeholder={tr('Ví dụ: Mua laptop')}
                          onChange={(event) => updateRow(row.key, { label: event.target.value })}
                          {...errorProps(path('label'))}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={tr('Xoá điều chỉnh {0}', n)}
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
                      <div className="space-y-1">
                        <Label
                          htmlFor={`forecast-adj-direction-${row.key}`}
                          className="text-xs text-text-secondary"
                        >
                          {tr('Loại')}
                          <span className="sr-only">{tr(' điều chỉnh {0}', n)}</span>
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
                          <option value="EXPENSE">{tr('Chi tiêu')}</option>
                          <option value="INCOME">{tr('Thu nhập')}</option>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label
                          htmlFor={`forecast-adj-amount-${row.key}`}
                          className="text-xs text-text-secondary"
                        >
                          {tr('Số tiền')}
                          <span className="sr-only">{tr(' điều chỉnh {0}', n)}</span>
                        </Label>
                        <MoneyInput
                          id={`forecast-adj-amount-${row.key}`}
                          value={row.amountDigits}
                          placeholder="20.000.000"
                          onValueChange={(amountDigits) => updateRow(row.key, { amountDigits })}
                          {...errorProps(path('amount'))}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label
                          htmlFor={`forecast-adj-start-${row.key}`}
                          className="text-xs text-text-secondary"
                        >
                          {tr('Tháng bắt đầu')}
                          <span className="sr-only"> {n}</span>
                        </Label>
                        <Select
                          id={`forecast-adj-start-${row.key}`}
                          value={row.startMonth}
                          onChange={(event) =>
                            updateRow(row.key, { startMonth: event.target.value })
                          }
                          {...errorProps(path('startMonth'))}
                        >
                          {months.map((month) => (
                            <option key={month} value={month}>
                              {formatMonthLabel(month)}
                            </option>
                          ))}
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label
                          htmlFor={`forecast-adj-end-${row.key}`}
                          className="text-xs text-text-secondary"
                        >
                          {tr('Tháng kết thúc')}
                          <span className="sr-only"> {n}</span>
                        </Label>
                        <Select
                          id={`forecast-adj-end-${row.key}`}
                          value={row.endMonth}
                          onChange={(event) => updateRow(row.key, { endMonth: event.target.value })}
                          {...errorProps(path('endMonth'))}
                        >
                          <option value="">{tr('Một lần')}</option>
                          {months.map((month) => (
                            <option key={month} value={month}>
                              {tr('Đến {0}', formatMonthLabel(month))}
                            </option>
                          ))}
                        </Select>
                      </div>
                    </div>
                    {['label', 'amount', 'startMonth', 'endMonth'].map((field) => (
                      <FieldMessage
                        key={field}
                        id={`forecast-error-${path(field)}`}
                        message={fieldErrors[path(field)]}
                      />
                    ))}
                    {preview ? (
                      <p className="text-xs leading-[18px] text-text-secondary">{preview}</p>
                    ) : null}
                  </div>
                );
              })}
              {form.adjustments.length < MAX_ADJUSTMENTS ? (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => addAdjustment()}>
                    <Plus className="size-4" aria-hidden="true" />
                    {tr('Thêm điều chỉnh')}
                  </Button>
                  {ADJUSTMENT_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => addAdjustment(preset)}
                      className="h-11 rounded-control border border-border bg-card px-3 text-[12px] font-medium text-text-secondary transition-colors hover:bg-surface-hover lg:h-10"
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
                {tr('Đặt lại')}
              </Button>
              <Button type="submit" className="flex-1" disabled={isPending}>
                {isPending ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : null}
                {isPending ? tr('Đang chạy…') : tr('Chạy dự báo')}
              </Button>
            </div>
          </form>
        </div>

        <MiloInsightCard
          month={todayDateKey().slice(0, 7)}
          label={tr('Milo phân tích tháng này')}
        />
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
        <span className="rounded-control bg-info-bg px-2.5 py-1 text-[12px] font-semibold text-info-text">
          {tr('Ước tính, không phải số liệu thực tế')}
        </span>
        {stale ? (
          <span
            role="status"
            className="rounded-control bg-warning-bg px-2.5 py-1 text-[12px] font-semibold text-warning-text"
          >
            {tr('Kết quả cũ, chạy lại để cập nhật')}
          </span>
        ) : null}
        {/* Below `xl` the form sits under every result, so it needs a way down to it. */}
        <a
          href="#forecast-assumptions"
          className="ml-auto inline-flex min-h-11 items-center text-[12.5px] font-semibold text-primary hover:underline xl:hidden"
        >
          {tr('Sửa giả định')}
        </a>
      </div>

      <div className={cn('space-y-4 transition-opacity', stale && 'opacity-60')}>
        <SummaryPanel
          narrow
          label={tr('Tổng quan dự báo')}
          lead={{
            label: tr('Số dư khả dụng cuối kỳ'),
            value: formatVndMoney(totals.endingLiquidBalance),
            tone: isNegative(totals.endingLiquidBalance) ? 'text-danger-text' : undefined,
            info: tr(
              'Số dư dự kiến vào cuối tháng cuối cùng: số dư đầu kỳ cộng dòng tiền ròng của cả khoảng dự báo.',
            ),
          }}
          figures={[
            {
              label: tr('Dòng tiền ròng'),
              value: formatVndMoney(totals.netCashFlow),
              tone: signedMoneyTone(totals.netCashFlow),
              hint: `Thu ${formatVndMoney(totals.income)} · Chi ${formatVndMoney(totals.expenses)}`,
              info: tr(
                'Tổng thu nhập − tổng chi tiêu dự kiến của cả khoảng dự báo. Số dương là phần dự kiến để dành được.',
              ),
            },
            {
              label: tr('Số dư thấp nhất'),
              value: formatVndMoney(totals.minimumLiquidBalance),
              tone: isNegative(totals.minimumLiquidBalance) ? 'text-danger-text' : undefined,
              hint: lowestMonth ? formatMonthLabel(lowestMonth.month) : undefined,
              info: tr('Số dư cuối tháng thấp nhất trong khoảng dự báo: tháng bạn cần để ý nhất.'),
            },
            {
              label: tr('Số tháng dòng tiền âm'),
              value: String(totals.negativeCashFlowMonths.length),
              info: tr('Số tháng dự kiến chi nhiều hơn thu.'),
              hint:
                totals.negativeCashFlowMonths.length > 0
                  ? totals.negativeCashFlowMonths.map(formatMonthLabel).join(', ')
                  : tr('Không có tháng nào.'),
            },
          ]}
        />

        {data.warnings.length > 0 ? (
          <AlertBanner tone="warning">
            <ul className="space-y-1">
              {warnings.map((warning) => (
                <li key={`${warning.code}-${warning.month}`}>
                  {formatMonthLabel(warning.month)}: {WARNING_COPY[warning.code]}
                </li>
              ))}
            </ul>
            {!showAllWarnings && data.warnings.length > 3 ? (
              <button
                type="button"
                className="min-h-11 font-semibold underline lg:min-h-10"
                onClick={onShowAllWarnings}
              >
                {tr('Xem thêm {0} cảnh báo', data.warnings.length - 3)}
              </button>
            ) : null}
          </AlertBanner>
        ) : null}

        {data.annualAssessment.length > 0 ? (
          <div className="divide-y divide-border rounded-card border border-border bg-card px-4 sm:px-5">
            {data.annualAssessment.map((year) => {
              const noTarget = (parseMoneyToCents(year.annualSavingsTarget) ?? 0n) === 0n;
              const pct = Math.min(100, Math.max(0, Number(year.attainmentPercent ?? 0)));
              const shortfall = isNegative(year.variance);
              return (
                <article
                  key={year.year}
                  aria-label={tr('Đánh giá năm {0}', year.year)}
                  className="py-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <h2 className="font-display text-[15px] font-bold text-navy-950">
                        {tr('Năm {0}', year.year)}
                      </h2>
                      <InfoTooltip label={tr('Giải thích: Đánh giá năm {0}', year.year)}>
                        {tr(
                          'Tiết kiệm dự kiến = dòng tiền ròng dự báo của các tháng thuộc năm này, cộng phần đã để dành từ đầu năm nếu là năm nay. Mục tiêu năm là tổng các mục tiêu năm theo số tiền. “Một phần”: khoảng dự báo chưa phủ hết năm đó.',
                        )}
                      </InfoTooltip>
                    </div>
                    <span className="rounded-control bg-surface-subtle px-2 py-0.5 text-[11.5px] font-semibold text-text-secondary">
                      {year.complete ? tr('Hoàn chỉnh') : tr('Một phần')}
                    </span>
                  </div>
                  <p className="mt-1 text-[12.5px] text-text-secondary">
                    {tr('Tiết kiệm dự kiến ')}
                    <span className="font-semibold text-navy-950 tabular-nums">
                      {formatVndMoney(year.projectedAnnualSavings)}
                    </span>
                    {noTarget
                      ? tr(' · Chưa có mục tiêu năm')
                      : tr(' / mục tiêu năm {0}', formatVndMoney(year.annualSavingsTarget))}
                  </p>
                  {noTarget ? null : (
                    <>
                      <div
                        role="progressbar"
                        aria-label={tr('Mức đạt mục tiêu năm {0}', year.year)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={pct}
                        className="mt-2 h-2 w-full overflow-hidden rounded-full bg-surface-track"
                      >
                        <div
                          className="h-full rounded-full bg-success"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <p
                        className={cn(
                          'mt-1.5 text-[12px] font-medium',
                          shortfall ? 'text-danger-text' : 'text-success-text',
                        )}
                      >
                        {shortfall
                          ? tr('Còn thiếu {0}', formatVndMoney(year.variance.replace('-', '')))
                          : /[1-9]/.test(year.variance)
                            ? tr('Vượt mục tiêu {0}', formatVndMoney(year.variance))
                            : tr('Đạt đúng mục tiêu')}
                      </p>
                    </>
                  )}
                </article>
              );
            })}
          </div>
        ) : null}

        <ReportCard
          title={tr('Biểu đồ số dư khả dụng')}
          titleId="forecast-chart-heading"
          info={tr(
            'Trục ngang là các tháng dự báo, trục dọc là số dư khả dụng cuối mỗi tháng (tr = triệu đồng). Đường ngang liền là mức 0đ; nếu bạn đặt mức an toàn, nó hiện thành đường nét đứt.',
          )}
        >
          <LazyForecastChart
            // Chart points are display-only numbers; amounts stay decimal strings everywhere else.
            points={data.months.map((month) => ({
              label: tr('T{0}/{1}', Number(month.month.slice(5)), month.month.slice(0, 4)),
              balance: Number(month.closingLiquidBalance),
            }))}
            buffer={Number(data.assumptions.safetyBuffer)}
          />
        </ReportCard>

        <ReportCard
          title={tr('Bảng dự báo theo tháng')}
          titleId="forecast-table-heading"
          info={
            <>
              {tr(
                'Chi tiêu = mức cơ sở + mua sắm + sự kiện + điều chỉnh (cả kỳ: mua sắm {0}, sự kiện {1}, điều chỉnh {2}). Số dư cuối kỳ = số dư đầu kỳ + thu nhập − chi tiêu. Biểu tượng cờ đánh dấu tháng có dòng tiền âm hoặc số dư âm.',
                formatVndMoney(totals.plannedShopping),
                formatVndMoney(totals.plannedEvents),
                formatVndMoney(totals.adjustmentExpenses),
              )}
            </>
          }
        >
          <div className="overflow-x-auto">
            {/* Phones: month, net and closing balance; the other columns fold under those two. */}
            <table className="w-full text-right text-[12.5px] tabular-nums sm:min-w-[580px]">
              <thead className="text-[11.5px] text-text-secondary">
                <tr>
                  <th scope="col" className="px-1 py-2 sm:px-1.5 text-left font-semibold">
                    {tr('Tháng')}
                  </th>
                  <th scope="col" className="hidden px-1.5 py-2 font-semibold sm:table-cell">
                    {tr('Số dư đầu kỳ')}
                  </th>
                  <th scope="col" className="hidden px-1.5 py-2 font-semibold sm:table-cell">
                    {tr('Thu nhập')}
                  </th>
                  <th scope="col" className="hidden px-1.5 py-2 font-semibold sm:table-cell">
                    {tr('Chi tiêu')}
                  </th>
                  <th scope="col" className="px-1 py-2 sm:px-1.5 font-semibold">
                    {tr('Dòng tiền ròng')}
                  </th>
                  <th scope="col" className="px-1 py-2 sm:px-1.5 font-semibold">
                    {tr('Số dư cuối kỳ')}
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
                      <th
                        scope="row"
                        className="px-1 py-2 sm:px-1.5 text-left font-medium text-navy-950 max-sm:align-top"
                      >
                        <span className="inline-flex flex-wrap items-center gap-x-1.5">
                          {formatMonthLabel(month.month)}
                          {flagged ? (
                            <Flag
                              className="size-3.5 text-danger-text"
                              aria-label={tr('Cần chú ý')}
                            />
                          ) : null}
                        </span>
                      </th>
                      <td className="hidden px-1.5 py-2 sm:table-cell">
                        {formatVndMoney(month.openingLiquidBalance)}
                      </td>
                      <td className="hidden px-1.5 py-2 sm:table-cell">
                        {formatVndMoney(month.totalIncome)}
                      </td>
                      <td
                        className="hidden px-1.5 py-2 sm:table-cell"
                        title={tr(
                          'Cơ sở {0} · Mua sắm {1} · Sự kiện {2} · Điều chỉnh {3}',
                          formatVndMoney(month.baselineExpenses),
                          formatVndMoney(month.plannedShopping),
                          formatVndMoney(month.plannedEvents),
                          formatVndMoney(month.adjustmentExpenses),
                        )}
                      >
                        {formatVndMoney(month.totalExpenses)}
                      </td>
                      <td
                        className={cn(
                          'px-1 py-2 sm:px-1.5 font-semibold max-sm:align-top',
                          isNegative(month.netCashFlow) ? 'text-danger-text' : 'text-success-text',
                        )}
                      >
                        {formatVndMoney(month.netCashFlow)}
                        <span className="mt-0.5 block text-[11.5px] font-normal leading-[18px] whitespace-nowrap text-text-secondary sm:hidden">
                          {tr('Thu {0}', formatVndMoney(month.totalIncome))}
                          <br />
                          {tr('Chi {0}', formatVndMoney(month.totalExpenses))}
                        </span>
                      </td>
                      <td className="px-1 py-2 sm:px-1.5 font-semibold text-navy-950 max-sm:align-top">
                        {formatVndMoney(month.closingLiquidBalance)}
                        <span className="mt-0.5 block text-[11.5px] font-normal leading-[18px] whitespace-nowrap text-text-secondary sm:hidden">
                          {tr('Đầu kỳ {0}', formatVndMoney(month.openingLiquidBalance))}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </ReportCard>
      </div>
    </div>
  );
}
