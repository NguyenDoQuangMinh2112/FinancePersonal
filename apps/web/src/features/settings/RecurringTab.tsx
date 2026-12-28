import { tr } from '@/lib/i18n';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  RECURRING_FREQUENCIES,
  type CreateRecurringInput,
  type RecurringFrequency,
  type RecurringRuleDto,
  type RecurringType,
  type UpdateRecurringInput,
} from '@finmate/contracts';
import { History, LoaderCircle, Pause, Pencil, Play, Plus, Save, Trash2 } from 'lucide-react';
import { DataLoadState } from '@/components/layout/DataLoadState';
import { MiloEmptyState } from '@/components/milo/MiloEmptyState';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { InfoTooltip } from '@/components/ui/info-tooltip';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/features/auth/auth-context';
import { Modal } from '@/features/goals/components/Modal';
import {
  digitsToMoneyInput,
  formatSignedTransactionAmount,
  formatVndMoney,
  isPositiveMoney,
} from '@/features/transactions/format';
import { getApiErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import {
  RECURRING_FREQUENCY_LABELS,
  categoryKindLabel,
  formatDateOnlyVi,
  formatRecurringSchedule,
  todayDateOnly,
} from './format';
import {
  initialRecurringForm,
  toCreateRecurringInput,
  toUpdateRecurringInput,
  validateRecurringForm,
  type RecurringFormErrors,
  type RecurringFormValues,
} from './recurring-form';
import { upcomingOccurrences } from './recurring-schedule';
import {
  createRecurringRule,
  deleteRecurringRule,
  fetchAccounts,
  fetchCategories,
  fetchRecurringOccurrences,
  fetchRecurringRule,
  fetchRecurringRules,
  invalidateRecurringConsumers,
  pauseRecurringRule,
  resumeRecurringRule,
  updateRecurringRule,
} from './settings-api';

interface RecurringTabProps {
  onNotify: (message: string) => void;
}

const RULES_KEY = ['recurring-transactions'] as const;
const INTERVALS = Array.from({ length: 12 }, (_, index) => index + 1);

/** A paused rule whose next date is already past its end date has finished for good. */
function hasEnded(rule: RecurringRuleDto): boolean {
  return !rule.isActive && rule.endDate !== null && rule.nextOccurrenceDate > rule.endDate;
}

type SavePayload = { id: string; input: UpdateRecurringInput } | { input: CreateRecurringInput };

interface RecurringFormModalProps {
  rule: RecurringRuleDto | null;
  onClose: () => void;
  onNotify: (message: string) => void;
}

function RecurringFormModal({ rule, onClose, onNotify }: RecurringFormModalProps) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const today = todayDateOnly(user?.timezone);
  const [values, setValues] = useState<RecurringFormValues>(() =>
    initialRecurringForm(rule, today),
  );
  const [errors, setErrors] = useState<RecurringFormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  // Errors only change on submit: move focus to the first invalid field (DESIGN_SYSTEM §6.2).
  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: fetchCategories,
    staleTime: 30_000,
  });
  const accountsQuery = useQuery({
    queryKey: ['accounts', { includeArchived: true }],
    queryFn: fetchAccounts,
    staleTime: 30_000,
  });
  const detailQuery = useQuery({
    queryKey: [...RULES_KEY, rule?.id],
    queryFn: () => fetchRecurringRule(rule?.id ?? ''),
    enabled: rule !== null,
  });

  const saveMutation = useMutation({
    mutationFn: (payload: SavePayload) =>
      'id' in payload
        ? updateRecurringRule(payload.id, payload.input)
        : createRecurringRule(payload.input),
    onSuccess: (_data, payload) => {
      invalidateRecurringConsumers(queryClient);
      onNotify(
        'id' in payload ? tr('Đã cập nhật quy tắc định kỳ.') : tr('Đã tạo quy tắc định kỳ.'),
      );
      onClose();
    },
    onError: (error) => {
      setServerError(
        getApiErrorMessage(error, tr('Không thể lưu quy tắc định kỳ. Vui lòng thử lại.')),
      );
    },
  });

  const pending = saveMutation.isPending;
  // The API refuses schedule changes once occurrences exist; stay locked until the detail says none.
  const scheduleLocked = rule !== null && (detailQuery.data?.occurrencesCount ?? 1) > 0;
  const categories = (categoriesQuery.data?.data ?? []).filter(
    (category) =>
      category.kind === values.type && (!category.isArchived || category.id === rule?.category.id),
  );
  const accounts = (accountsQuery.data?.data ?? []).filter(
    (account) => !account.isArchived || account.id === rule?.account.id,
  );

  // Preview only from dates the API would accept. Like RecurringTransactionsService.update, an
  // untouched schedule keeps its stored next date; a new or changed one starts from today.
  const dateErrors = validateRecurringForm(values, { today, rule });
  const scheduleFrom =
    rule &&
    values.frequency === rule.frequency &&
    values.interval === rule.interval &&
    values.startDate === rule.startDate
      ? rule.nextOccurrenceDate
      : today;
  const upcoming =
    dateErrors.startDate || dateErrors.endDate ? null : upcomingOccurrences(values, scheduleFrom);
  const expense = values.type === 'EXPENSE';
  const amount = digitsToMoneyInput(values.amountDigits);
  const accountName = accounts.find((account) => account.id === values.accountId)?.name;
  const generated = [
    expense ? tr('khoản chi') : tr('khoản thu'),
    isPositiveMoney(amount) ? formatVndMoney(amount) : null,
    accountName ? `${expense ? tr('từ') : tr('vào')} ${accountName}` : null,
  ]
    .filter(Boolean)
    .join(' ');

  const update = (patch: Partial<RecurringFormValues>) => {
    setValues((current) => ({ ...current, ...patch }));
  };

  const close = () => {
    if (!pending) onClose();
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const nextErrors = validateRecurringForm(values, { today, rule });
    setErrors(nextErrors);
    setServerError(null);
    if (Object.keys(nextErrors).length > 0) return;

    if (!rule) {
      saveMutation.mutate({ input: toCreateRecurringInput(values) });
      return;
    }
    const input = toUpdateRecurringInput(rule, values);
    if (Object.keys(input).length === 0) {
      onClose();
      return;
    }
    saveMutation.mutate({ id: rule.id, input });
  };

  return (
    <Modal
      title={rule ? tr('Sửa quy tắc định kỳ') : tr('Quy tắc định kỳ mới')}
      description={tr('FinMate tự tạo giao dịch vào mỗi ngày đến hạn.')}
      onClose={close}
      size="lg"
    >
      <form ref={formRef} noValidate onSubmit={handleSubmit} className="space-y-4">
        {serverError ? (
          <AlertBanner tone="danger" role="alert">
            {serverError}
          </AlertBanner>
        ) : null}
        {categoriesQuery.isError || accountsQuery.isError ? (
          <AlertBanner tone="danger">
            {tr('Không thể tải danh mục hoặc tài khoản. Vui lòng đóng và thử lại.')}
          </AlertBanner>
        ) : null}
        {accountsQuery.isSuccess && accounts.length === 0 ? (
          <AlertBanner tone="warning">
            {tr('Bạn cần ít nhất một tài khoản đang hoạt động. ')}
            <Link to="/accounts" className="font-semibold underline">
              {tr('Thêm tài khoản')}
            </Link>
          </AlertBanner>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="recurring-type"
            label={tr('Loại giao dịch')}
            hint={
              rule
                ? tr('Không thể đổi loại sau khi tạo.')
                : tr('Chi tiêu là tiền ra (tiền nhà, hoá đơn); Thu nhập là tiền vào (lương).')
            }
          >
            {(field) => (
              <Select
                {...field}
                value={values.type}
                disabled={rule !== null || pending}
                onChange={(event) => {
                  update({ type: event.target.value as RecurringType, categoryId: '' });
                }}
              >
                <option value="EXPENSE">{tr('Chi tiêu')}</option>
                <option value="INCOME">{tr('Thu nhập')}</option>
              </Select>
            )}
          </FormField>

          <FormField
            id="recurring-amount"
            label={tr('Số tiền')}
            required
            hint={tr('Số tiền của mỗi lần ghi, tính bằng đồng.')}
            error={errors.amountDigits}
          >
            {(field) => (
              <MoneyInput
                {...field}
                value={values.amountDigits}
                onValueChange={(digits) => {
                  update({ amountDigits: digits });
                }}
                placeholder="5.000.000"
                disabled={pending}
              />
            )}
          </FormField>
        </div>

        <FormField
          id="recurring-description"
          label={tr('Mô tả')}
          required
          hint={tr('Tên của mỗi giao dịch được ghi tự động, để bạn nhận ra nó trong sổ giao dịch.')}
          error={errors.description}
        >
          {(field) => (
            <Input
              {...field}
              value={values.description}
              onChange={(event) => {
                update({ description: event.target.value });
              }}
              placeholder={tr('Ví dụ: Tiền nhà, Lương tháng')}
              maxLength={200}
              disabled={pending}
            />
          )}
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="recurring-category"
            label={tr('Danh mục')}
            required
            hint={
              expense
                ? tr('Giao dịch được tính vào ngân sách và báo cáo của danh mục này.')
                : tr('Giao dịch được thống kê theo danh mục này trong báo cáo.')
            }
            error={errors.categoryId}
          >
            {(field) => (
              <Select
                {...field}
                value={values.categoryId}
                onChange={(event) => {
                  update({ categoryId: event.target.value });
                }}
                disabled={pending}
              >
                <option value="">
                  {tr('Chọn danh mục {0}', categoryKindLabel(values.type).toLowerCase())}
                </option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                    {category.isArchived ? tr(' (đã lưu trữ)') : ''}
                  </option>
                ))}
              </Select>
            )}
          </FormField>

          <FormField
            id="recurring-account"
            label={tr('Tài khoản')}
            required
            hint={
              expense
                ? tr('Mỗi lần ghi, số dư tài khoản này giảm đúng số tiền trên.')
                : tr('Mỗi lần ghi, số dư tài khoản này tăng đúng số tiền trên.')
            }
            error={errors.accountId}
          >
            {(field) => (
              <Select
                {...field}
                value={values.accountId}
                onChange={(event) => {
                  update({ accountId: event.target.value });
                }}
                disabled={pending}
              >
                <option value="">{tr('Chọn tài khoản')}</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                    {account.isArchived ? tr(' (đã lưu trữ)') : ''}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="recurring-frequency"
            label={tr('Tần suất')}
            hint={tr('Bao lâu FinMate ghi một lần.')}
            info={tr(
              'Hàng tháng và hàng năm giữ đúng ngày của ngày bắt đầu. Tháng không có ngày đó (như ngày 31) sẽ ghi vào ngày cuối tháng: 31/01 → 28/02 → 31/03.',
            )}
          >
            {(field) => (
              <Select
                {...field}
                value={values.frequency}
                onChange={(event) => {
                  update({ frequency: event.target.value as RecurringFrequency });
                }}
                disabled={scheduleLocked || pending}
              >
                {RECURRING_FREQUENCIES.map((frequency) => (
                  <option key={frequency} value={frequency}>
                    {RECURRING_FREQUENCY_LABELS[frequency]}
                  </option>
                ))}
              </Select>
            )}
          </FormField>

          <FormField
            id="recurring-interval"
            label={tr('Lặp lại')}
            hint={tr(
              'Khoảng cách giữa hai lần ghi, ví dụ “{0}”.',
              formatRecurringSchedule(values.frequency, 2),
            )}
          >
            {(field) => (
              <Select
                {...field}
                value={String(values.interval)}
                onChange={(event) => {
                  update({ interval: Number(event.target.value) });
                }}
                disabled={scheduleLocked || pending}
              >
                {INTERVALS.map((interval) => (
                  <option key={interval} value={interval}>
                    {formatRecurringSchedule(values.frequency, interval)}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="recurring-start"
            label={tr('Ngày bắt đầu')}
            required
            hint={tr('Ngày ghi lần đầu; các lần sau được tính theo ngày này.')}
            error={errors.startDate}
          >
            {(field) => (
              <Input
                {...field}
                type="date"
                value={values.startDate}
                min={rule ? undefined : today}
                onChange={(event) => {
                  update({ startDate: event.target.value });
                }}
                disabled={scheduleLocked || pending}
              />
            )}
          </FormField>

          <FormField
            id="recurring-end"
            label={tr('Ngày kết thúc (tuỳ chọn)')}
            hint={tr(
              'Để trống nếu khoản này lặp lại không thời hạn. Sau ngày này FinMate ngừng ghi.',
            )}
            error={errors.endDate}
          >
            {(field) => (
              <Input
                {...field}
                type="date"
                value={values.endDate}
                min={values.startDate || undefined}
                onChange={(event) => {
                  update({ endDate: event.target.value });
                }}
                disabled={pending}
              />
            )}
          </FormField>
        </div>

        {rule && detailQuery.data && scheduleLocked ? (
          <p className="text-xs leading-4 text-text-secondary">
            {tr('Quy tắc đã tạo giao dịch nên không thể đổi tần suất, chu kỳ hoặc ngày bắt đầu.')}
          </p>
        ) : null}

        <FormField
          id="recurring-notes"
          label={tr('Ghi chú (tuỳ chọn)')}
          hint={tr('Được chép vào từng giao dịch FinMate ghi tự động.')}
          error={errors.notes}
        >
          {(field) => (
            <Input
              {...field}
              value={values.notes}
              onChange={(event) => {
                update({ notes: event.target.value });
              }}
              placeholder={tr('Ví dụ: Chuyển khoản cho chủ nhà trước ngày 5')}
              maxLength={2000}
              disabled={pending}
            />
          )}
        </FormField>

        {rule && !rule.isActive ? (
          <AlertBanner tone="info" title={tr('Xem trước')}>
            {tr(
              'Quy tắc đang dừng nên FinMate chưa ghi giao dịch mới cho tới khi bạn bấm “Tiếp tục” trong danh sách.',
            )}
          </AlertBanner>
        ) : upcoming ? (
          <AlertBanner tone="info" title={tr('Xem trước')}>
            {upcoming.length === 0 ? (
              tr('Không còn lần ghi nào trước ngày kết thúc nên quy tắc sẽ dừng sau khi lưu.')
            ) : (
              <>
                <p>
                  {tr(
                    'Các lần ghi tiếp theo: {0}.{1}',
                    upcoming.map(formatDateOnlyVi).join(', '),
                    upcoming.length < 3 ? tr(' Sau đó quy tắc kết thúc.') : '',
                  )}
                </p>
                <p className="mt-1">
                  {tr(
                    'Vào mỗi ngày đó, FinMate tự ghi {0}; số dư tài khoản{1} và báo cáo sẽ cập nhật theo.',
                    generated,
                    expense ? tr(', ngân sách tháng') : '',
                  )}
                </p>
              </>
            )}
          </AlertBanner>
        ) : null}

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={close} disabled={pending}>
            {tr('Hủy')}
          </Button>
          <Button type="submit" disabled={pending} className="sm:min-w-[150px]">
            {pending ? (
              <>
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                {tr('Đang lưu…')}
              </>
            ) : (
              <>
                <Save className="size-4" aria-hidden="true" />
                {rule ? tr('Lưu thay đổi') : tr('Tạo quy tắc')}
              </>
            )}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function OccurrencesModal({ rule, onClose }: { rule: RecurringRuleDto; onClose: () => void }) {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: [...RULES_KEY, rule.id, 'occurrences', page],
    queryFn: () => fetchRecurringOccurrences(rule.id, page),
  });
  const occurrences = query.data?.data ?? [];
  const totalPages = query.data?.meta.totalPages ?? 1;

  return (
    <Modal title={tr('Các lần đã tạo')} description={rule.description} onClose={onClose}>
      {query.isError ? (
        <DataLoadState
          error={getApiErrorMessage(query.error, tr('Không thể tải các lần đã tạo.'))}
          onRetry={() => void query.refetch()}
        />
      ) : query.isLoading ? (
        <DataLoadState loading label={tr('Đang tải các lần đã tạo…')} />
      ) : occurrences.length === 0 ? (
        <p className="py-6 text-center text-sm text-text-secondary">
          {tr('Quy tắc này chưa tạo giao dịch nào.')}
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {occurrences.map((occurrence) => {
            const summary = occurrence.transactionSummary;
            return (
              <li
                key={occurrence.transactionId}
                className="flex items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-navy-950">
                    {formatDateOnlyVi(occurrence.occurrenceDate)}
                  </p>
                  <p className="truncate text-[12.5px] text-text-secondary">
                    {summary
                      ? `${summary.description} · ${formatVndMoney(summary.amount)}`
                      : tr('Không có thông tin giao dịch')}
                  </p>
                </div>
                {summary && !summary.deletedAt ? (
                  <Link
                    to={`/transactions/${occurrence.transactionId}`}
                    className="shrink-0 text-sm font-semibold text-primary hover:underline"
                  >
                    {tr('Xem giao dịch')}
                  </Link>
                ) : (
                  <span className="shrink-0 text-xs text-text-tertiary">
                    {tr('Giao dịch đã xoá')}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {totalPages > 1 ? (
        <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page <= 1 || query.isFetching}
            onClick={() => setPage((current) => current - 1)}
          >
            {tr('Trang trước')}
          </Button>
          <span className="text-xs tabular-nums text-text-secondary">
            {tr('Trang {0}/{1}', page, totalPages)}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page >= totalPages || query.isFetching}
            onClick={() => setPage((current) => current + 1)}
          >
            {tr('Trang sau')}
          </Button>
        </div>
      ) : null}
    </Modal>
  );
}

/** Settings → Giao dịch định kỳ: list, create/edit, pause/resume, history and delete. */
export function RecurringTab({ onNotify }: RecurringTabProps) {
  const queryClient = useQueryClient();
  const [formRule, setFormRule] = useState<RecurringRuleDto | null | undefined>(undefined);
  const [historyRule, setHistoryRule] = useState<RecurringRuleDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RecurringRuleDto | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const rulesQuery = useQuery({ queryKey: RULES_KEY, queryFn: fetchRecurringRules });

  const toggleMutation = useMutation({
    mutationFn: (rule: RecurringRuleDto) =>
      rule.isActive ? pauseRecurringRule(rule.id) : resumeRecurringRule(rule.id),
    onSuccess: (_data, rule) => {
      invalidateRecurringConsumers(queryClient);
      onNotify(
        rule.isActive ? tr('Đã tạm dừng quy tắc định kỳ.') : tr('Đã tiếp tục quy tắc định kỳ.'),
      );
    },
    onError: (error) => {
      onNotify(getApiErrorMessage(error, tr('Không thể cập nhật quy tắc. Vui lòng thử lại.')));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteRecurringRule(id),
    onSuccess: () => {
      invalidateRecurringConsumers(queryClient);
      setDeleteTarget(null);
      setDeleteError(null);
      onNotify(tr('Đã xoá quy tắc định kỳ.'));
    },
    onError: (error) => {
      setDeleteError(getApiErrorMessage(error, tr('Không thể xoá quy tắc. Vui lòng thử lại.')));
    },
  });

  const closeDeleteModal = () => {
    if (deleteMutation.isPending) return;
    setDeleteTarget(null);
    setDeleteError(null);
  };

  const rules = rulesQuery.data?.data ?? [];
  const loadError = rulesQuery.isError
    ? getApiErrorMessage(rulesQuery.error, tr('Không thể tải quy tắc định kỳ. Vui lòng thử lại.'))
    : null;

  return (
    <div className="space-y-5">
      <section aria-labelledby="settings-recurring-heading">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-1">
              <h2
                id="settings-recurring-heading"
                className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
              >
                {tr('Giao dịch định kỳ')}
              </h2>
              <InfoTooltip label={tr('Giải thích: Giao dịch định kỳ')}>
                {tr(
                  'Đến ngày hẹn, FinMate tự ghi một giao dịch mang đúng ngày đó vào sổ. “Tạm dừng” ngừng ghi; khi “Tiếp tục”, các kỳ trong lúc dừng không được ghi bù. Xoá quy tắc không xoá các giao dịch đã ghi.',
                )}
              </InfoTooltip>
            </div>
            <p className="text-[12.5px] leading-5 text-text-secondary">
              {tr('Tự động ghi các khoản thu chi lặp lại như lương, tiền nhà, hoá đơn.')}
            </p>
          </div>
          <Button type="button" onClick={() => setFormRule(null)} className="w-full sm:w-auto">
            <Plus className="size-4" aria-hidden="true" />
            {tr('Quy tắc định kỳ mới')}
          </Button>
        </div>
      </section>

      {loadError ? (
        <DataLoadState error={loadError} onRetry={() => void rulesQuery.refetch()} />
      ) : rulesQuery.isLoading ? (
        <DataLoadState loading label={tr('Đang tải quy tắc định kỳ…')} />
      ) : rules.length === 0 ? (
        <MiloEmptyState
          mood="reminder"
          title={tr('Chưa có quy tắc định kỳ nào')}
          description={tr(
            'Khai báo một lần các khoản lặp lại như lương, tiền nhà, hoá đơn điện nước: FinMate sẽ tự ghi giao dịch đúng ngày, bạn không cần nhập tay mỗi kỳ.',
          )}
          action={
            <Button type="button" onClick={() => setFormRule(null)}>
              <Plus className="size-4" aria-hidden="true" />
              {tr('Tạo quy tắc đầu tiên')}
            </Button>
          }
        />
      ) : (
        <section
          aria-label={tr('Danh sách quy tắc định kỳ')}
          className="rounded-card border border-border bg-card"
        >
          <ul className="divide-y divide-border">
            {rules.map((rule) => {
              const ended = hasEnded(rule);
              const togglePending =
                toggleMutation.isPending && toggleMutation.variables?.id === rule.id;
              return (
                <li
                  key={rule.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3 sm:px-5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="break-words text-sm font-semibold text-navy-950">
                        {rule.description}
                      </span>
                      <span
                        className={cn(
                          'rounded-control px-2 py-0.5 text-[11px] font-semibold',
                          rule.type === 'INCOME'
                            ? 'bg-success-bg text-success-text'
                            : 'bg-surface-track text-text-secondary',
                        )}
                      >
                        {categoryKindLabel(rule.type)}
                      </span>
                      <span
                        className={cn(
                          'rounded-control px-2 py-0.5 text-[11px] font-medium',
                          rule.isActive
                            ? 'bg-info-bg text-info-text'
                            : 'border border-border text-text-secondary',
                        )}
                      >
                        {rule.isActive
                          ? tr('Đang chạy')
                          : ended
                            ? tr('Đã kết thúc')
                            : tr('Tạm dừng')}
                      </span>
                    </div>
                    <p className="mt-1 text-[12px] text-text-tertiary">
                      {rule.category.name} · {rule.account.name}
                    </p>
                    <p className="mt-0.5 text-[12px] text-text-secondary">
                      {formatRecurringSchedule(rule.frequency, rule.interval)}
                      {rule.isActive
                        ? tr(' · kế tiếp {0}', formatDateOnlyVi(rule.nextOccurrenceDate))
                        : ''}
                      {rule.endDate ? tr(' · đến {0}', formatDateOnlyVi(rule.endDate)) : ''}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 text-sm font-semibold tabular-nums',
                      rule.type === 'INCOME' ? 'text-income' : 'text-expense',
                    )}
                  >
                    {formatSignedTransactionAmount(rule.type, rule.amount)}
                  </span>

                  <div className="flex basis-full items-center gap-1.5 sm:basis-auto">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={tr('Sửa quy tắc {0}', rule.description)}
                      onClick={() => setFormRule(rule)}
                    >
                      <Pencil className="size-4" aria-hidden="true" />
                      {tr('Sửa')}
                    </Button>
                    {ended ? null : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={tr(
                          '{0} quy tắc {1}',
                          rule.isActive ? tr('Tạm dừng') : tr('Tiếp tục'),
                          rule.description,
                        )}
                        disabled={togglePending}
                        onClick={() => toggleMutation.mutate(rule)}
                      >
                        {togglePending ? (
                          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                        ) : rule.isActive ? (
                          <Pause className="size-4" aria-hidden="true" />
                        ) : (
                          <Play className="size-4" aria-hidden="true" />
                        )}
                        {rule.isActive ? tr('Tạm dừng') : tr('Tiếp tục')}
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={tr('Xem các lần đã tạo của {0}', rule.description)}
                      title={tr('Các lần đã tạo')}
                      onClick={() => setHistoryRule(rule)}
                    >
                      <History className="size-4" aria-hidden="true" />
                      <span className="hidden xl:inline">{tr('Các lần đã tạo')}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-danger-text hover:bg-danger-bg"
                      aria-label={tr('Xoá quy tắc {0}', rule.description)}
                      title={tr('Xoá')}
                      onClick={() => {
                        setDeleteError(null);
                        setDeleteTarget(rule);
                      }}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                      <span className="hidden xl:inline">{tr('Xoá')}</span>
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {formRule !== undefined ? (
        <RecurringFormModal
          rule={formRule}
          onClose={() => setFormRule(undefined)}
          onNotify={onNotify}
        />
      ) : null}

      {historyRule ? (
        <OccurrencesModal rule={historyRule} onClose={() => setHistoryRule(null)} />
      ) : null}

      {deleteTarget ? (
        <Modal title={tr('Xoá quy tắc định kỳ?')} onClose={closeDeleteModal}>
          <p className="text-sm leading-6 text-text-secondary">
            <span className="font-semibold text-navy-950">“{deleteTarget.description}”</span>
            {tr(
              ' sẽ ngừng tạo giao dịch mới. Các giao dịch đã tạo trước đó vẫn được giữ nguyên trong sổ.',
            )}
          </p>
          {deleteError ? (
            <div className="mt-3">
              <AlertBanner tone="danger" role="alert">
                {deleteError}
              </AlertBanner>
            </div>
          ) : null}
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="secondary"
              onClick={closeDeleteModal}
              disabled={deleteMutation.isPending}
            >
              {tr('Giữ lại')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => {
                setDeleteError(null);
                deleteMutation.mutate(deleteTarget.id);
              }}
            >
              {deleteMutation.isPending ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 className="size-4" aria-hidden="true" />
              )}
              {tr('Xoá quy tắc')}
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
