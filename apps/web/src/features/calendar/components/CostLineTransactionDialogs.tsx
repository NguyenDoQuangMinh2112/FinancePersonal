import { tr } from '@/lib/i18n';
import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Link2, LoaderCircle, Search } from 'lucide-react';
import type { TransactionDetailDto } from '@finmate/contracts';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import { dateKeyInZone } from '@/features/dashboard/dashboard-api';
import { formatVnd } from '@/features/dashboard/format';
import { Modal } from '@/features/goals/components/Modal';
import { balanceAfterExpense } from '@/features/shopping/purchase-preview';
import {
  fetchTransactionList,
  transactionKeys,
  useTransactionLookups,
  type TransactionListParams,
} from '@/features/transactions/api';
import {
  digitsToMoneyInput,
  formatDateDisplay,
  formatVndMoney,
  isValidDateKey,
} from '@/features/transactions/format';
import { ApiError, apiRequest, getApiErrorMessage } from '@/lib/api-client';
import type { EventCostLine } from '../types';

type CreateField = 'amount' | 'transactionDate' | 'accountId' | 'categoryId' | 'description';
type CreateErrors = Partial<Record<CreateField, string>>;

/** Generic Vietnamese copy for server-side field issues (raw server messages are English). */
const ISSUE_MESSAGES: Record<CreateField, string> = {
  amount: tr('Số tiền không hợp lệ.'),
  transactionDate: tr('Ngày không hợp lệ (không được quá 1 năm trong tương lai).'),
  accountId: tr('Tài khoản không hợp lệ.'),
  categoryId: tr('Danh mục không hợp lệ hoặc đã bị lưu trữ.'),
  description: tr('Mô tả không hợp lệ.'),
};

/** The line got a transaction elsewhere (another tab): refresh the event instead of erroring. */
const ALREADY_LINKED_MESSAGE = tr('Khoản chi này đã có giao dịch liên kết. Đã tải lại sự kiện.');
const isAlreadyLinked = (error: unknown) =>
  error instanceof ApiError && error.code === 'EVENT_EXPENSE_LINKED';

interface CreateDialogProps {
  line: EventCostLine;
  timeZone: string;
  onClose: () => void;
  onCreated: (message: string) => void;
}

/** Records a new EXPENSE for one cost line (`POST /event-expenses/:id/create-transaction`). */
export function CostLineCreateTransactionDialog({
  line,
  timeZone,
  onClose,
  onCreated,
}: CreateDialogProps) {
  const lookups = useTransactionLookups();
  const [amountDigits, setAmountDigits] = useState(
    line.plannedAmount > 0 ? String(line.plannedAmount) : '',
  );
  const [transactionDate, setTransactionDate] = useState(() => dateKeyInZone(new Date(), timeZone));
  const [accountId, setAccountId] = useState('');
  const [categoryId, setCategoryId] = useState(line.categoryId ?? '');
  const [description, setDescription] = useState(line.title.slice(0, 200));
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<CreateErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const activeAccounts = lookups.accounts.filter((account) => !account.isArchived);
  const categoryOptions = lookups.categories.filter(
    (category) => category.kind === 'EXPENSE' && !category.isArchived,
  );
  // The line's category may be archived (or still loading): only an active option counts.
  const selectedCategoryId = categoryOptions.some((category) => category.id === categoryId)
    ? categoryId
    : '';

  const edited = (field: CreateField) => {
    setServerError(null);
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    const next: CreateErrors = {};
    if (/^0*$/.test(amountDigits)) next.amount = tr('Nhập số tiền lớn hơn 0đ.');
    if (!isValidDateKey(transactionDate)) next.transactionDate = tr('Chọn ngày hợp lệ.');
    if (!accountId) next.accountId = tr('Chọn tài khoản.');
    if (!selectedCategoryId) next.categoryId = tr('Chọn danh mục chi tiêu.');
    if (!description.trim()) next.description = tr('Nhập mô tả giao dịch.');
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    const amount = digitsToMoneyInput(amountDigits);
    setSubmitting(true);
    setServerError(null);
    try {
      const { transaction } = await apiRequest<{ transaction: TransactionDetailDto }>(
        `/event-expenses/${line.id}/create-transaction`,
        {
          method: 'POST',
          body: {
            amount,
            transactionDate,
            accountId,
            categoryId: selectedCategoryId,
            description: description.trim(),
            ...(notes.trim() ? { notes: notes.trim() } : {}),
          },
        },
      );
      const negative = transaction.warnings?.find((warning) => warning.code === 'ACCOUNT_NEGATIVE');
      onCreated(
        tr('Đã ghi giao dịch {0} cho “{1}”.', formatVndMoney(amount), line.title) +
          (negative
            ? tr(
                ' Lưu ý: số dư {0} hiện là {1}.',
                transaction.account.name,
                formatVndMoney(negative.projectedBalance),
              )
            : ''),
      );
    } catch (error) {
      if (isAlreadyLinked(error)) {
        onCreated(ALREADY_LINKED_MESSAGE);
        return;
      }
      if (error instanceof ApiError && error.issues.length > 0) {
        const fieldErrors: CreateErrors = {};
        for (const issue of error.issues) {
          const field = issue.path.split('.')[0] as CreateField;
          if (field in ISSUE_MESSAGES) fieldErrors[field] = ISSUE_MESSAGES[field];
        }
        setErrors(fieldErrors);
      }
      setServerError(getApiErrorMessage(error, tr('Không thể ghi giao dịch. Vui lòng thử lại.')));
      setSubmitting(false);
    }
  };

  // "Sau khi lưu": the new expense becomes this line's actual cost and comes off the account.
  const previewAmount = Number(amountDigits);
  const previewAccount = activeAccounts.find((account) => account.id === accountId);
  const previewBalance = previewAccount
    ? balanceAfterExpense(previewAccount.balance, previewAmount)
    : null;

  return (
    <Modal
      title={tr('Tạo giao dịch cho khoản chi')}
      description={tr('Ghi khoản chi “{0}” vào sổ giao dịch và liên kết với sự kiện.', line.title)}
      onClose={onClose}
    >
      <form noValidate onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
        {serverError ? (
          <AlertBanner tone="danger" role="alert">
            {serverError}
          </AlertBanner>
        ) : null}
        {lookups.isError ? (
          <AlertBanner
            tone="danger"
            role="alert"
            title={tr('Không thể tải danh mục hoặc tài khoản')}
          >
            <button
              type="button"
              onClick={lookups.retry}
              className="inline-flex min-h-11 items-center font-semibold underline lg:min-h-10"
            >
              {tr('Thử lại')}
            </button>
          </AlertBanner>
        ) : null}
        {!lookups.isLoading && !lookups.isError && activeAccounts.length === 0 ? (
          <AlertBanner tone="warning" title={tr('Chưa có tài khoản đang hoạt động')}>
            {tr('Hãy ')}
            <Link to="/accounts" className="font-semibold underline">
              {tr('thêm tài khoản')}
            </Link>
            {tr(' trước khi ghi giao dịch.')}
          </AlertBanner>
        ) : null}

        {/* Every field is required by the API; aria-required is set per control (no "*" in labels). */}
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="cost-tx-amount"
            label={tr('Số tiền')}
            hint={tr('Số tiền thật đã chi; điền sẵn bằng số dự kiến của khoản này.')}
            error={errors.amount}
          >
            {(field) => (
              <MoneyInput
                {...field}
                value={amountDigits}
                onValueChange={(digits) => {
                  setAmountDigits(digits);
                  edited('amount');
                }}
                placeholder="1.500.000"
                aria-required="true"
                disabled={submitting}
              />
            )}
          </FormField>
          <FormField
            id="cost-tx-date"
            label={tr('Ngày chi')}
            hint={tr('Khoản chi tính vào ngân sách và báo cáo của tháng có ngày này.')}
            error={errors.transactionDate}
          >
            {(field) => (
              <Input
                {...field}
                type="date"
                value={transactionDate}
                onChange={(event) => {
                  setTransactionDate(event.target.value);
                  edited('transactionDate');
                }}
                aria-required="true"
                disabled={submitting}
              />
            )}
          </FormField>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="cost-tx-account"
            label={tr('Tài khoản')}
            hint={tr('Tài khoản đã trả tiền; số dư của nó giảm đúng bằng số tiền.')}
            error={errors.accountId}
          >
            {(field) => (
              <Select
                {...field}
                value={accountId}
                onChange={(event) => {
                  setAccountId(event.target.value);
                  edited('accountId');
                }}
                aria-required="true"
                disabled={submitting}
              >
                <option value="">
                  {lookups.isLoading ? tr('Đang tải…') : tr('Chọn tài khoản')}
                </option>
                {activeAccounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
          <FormField
            id="cost-tx-category"
            label={tr('Danh mục')}
            hint={tr('Nhóm chi tiêu dùng cho ngân sách và báo cáo.')}
            error={errors.categoryId}
          >
            {(field) => (
              <Select
                {...field}
                value={selectedCategoryId}
                onChange={(event) => {
                  setCategoryId(event.target.value);
                  edited('categoryId');
                }}
                aria-required="true"
                disabled={submitting}
              >
                <option value="">{tr('Chọn danh mục')}</option>
                {categoryOptions.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
        </div>

        <FormField
          id="cost-tx-description"
          label={tr('Mô tả')}
          hint={tr('Tên hiện trong sổ giao dịch; điền sẵn bằng tên khoản chi.')}
          error={errors.description}
        >
          {(field) => (
            <Input
              {...field}
              value={description}
              onChange={(event) => {
                setDescription(event.target.value);
                edited('description');
              }}
              maxLength={200}
              aria-required="true"
              disabled={submitting}
            />
          )}
        </FormField>

        <FormField id="cost-tx-notes" label={tr('Ghi chú (tuỳ chọn)')}>
          {(field) => (
            <Input
              {...field}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder={tr('Ví dụ: Trả bằng thẻ, có hoá đơn')}
              maxLength={2000}
              disabled={submitting}
            />
          )}
        </FormField>

        {previewAmount > 0 ? (
          <AlertBanner tone="info" title={tr('Sau khi lưu')}>
            <ul className="space-y-0.5">
              <li>
                {tr(
                  'Chi phí thực tế của “{0}”: {1} (dự kiến {2}).',
                  line.title,
                  formatVndMoney(digitsToMoneyInput(amountDigits)),
                  formatVnd(line.plannedAmount),
                )}
              </li>
              {previewAccount && previewBalance !== null ? (
                <li>
                  {tr(
                    'Số dư “{0}”: {1} → ',
                    previewAccount.name,
                    formatVndMoney(previewAccount.balance),
                  )}
                  <span className="font-semibold">{formatVndMoney(previewBalance)}</span>
                  {previewBalance.startsWith('-') ? tr(' (số dư sẽ âm)') : ''}.
                </li>
              ) : null}
            </ul>
          </AlertBanner>
        ) : null}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            {tr('Huỷ')}
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : null}
            {submitting ? tr('Đang lưu…') : tr('Ghi giao dịch')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

interface LinkDialogProps {
  line: EventCostLine;
  onClose: () => void;
  onLinked: (message: string) => void;
}

/** Picks an existing EXPENSE to link to one cost line (`POST /event-expenses/:id/link-transaction`). */
export function CostLineLinkTransactionDialog({ line, onClose, onLinked }: LinkDialogProps) {
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [linkingId, setLinkingId] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);

  // The API requires at least 2 characters for `search`.
  const params: TransactionListParams = {
    page: 1,
    pageSize: 20,
    type: 'EXPENSE',
    sort: 'date_desc',
    ...(search.length >= 2 ? { search } : {}),
  };
  const listQuery = useQuery({
    queryKey: transactionKeys.list(params),
    queryFn: () => fetchTransactionList(params),
  });
  const rows = listQuery.data?.data ?? [];

  const link = async (transactionId: string, label: string) => {
    setLinkingId(transactionId);
    setLinkError(null);
    try {
      await apiRequest(`/event-expenses/${line.id}/link-transaction`, {
        method: 'POST',
        body: { transactionId },
      });
      onLinked(tr('Đã liên kết “{0}” với khoản chi “{1}”.', label, line.title));
    } catch (error) {
      setLinkError(
        getApiErrorMessage(error, tr('Không thể liên kết giao dịch. Vui lòng thử lại.')),
      );
      setLinkingId(null);
    }
  };

  return (
    <Modal
      title={tr('Liên kết giao dịch có sẵn')}
      description={tr('Chọn một khoản chi đã ghi để tính chi phí thực tế cho “{0}”.', line.title)}
      onClose={onClose}
      size="lg"
    >
      <div className="space-y-3">
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            setSearch(searchInput.trim());
          }}
          className="flex gap-2"
        >
          <Label htmlFor="cost-link-search" className="sr-only">
            {tr('Tìm giao dịch')}
          </Label>
          <Input
            id="cost-link-search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder={tr('Tìm theo mô tả (ít nhất 2 ký tự)')}
          />
          <Button type="submit" variant="secondary">
            <Search className="size-4" aria-hidden="true" />
            {tr('Tìm')}
          </Button>
        </form>
        <p className="text-xs leading-[18px] text-text-secondary">
          {tr(
            'Liên kết không tạo giao dịch mới và không làm đổi số dư; mỗi giao dịch chỉ gắn được với một khoản chi sự kiện.',
          )}
        </p>

        {linkError ? (
          <AlertBanner tone="danger" role="alert">
            {linkError}
          </AlertBanner>
        ) : null}

        {listQuery.isLoading ? (
          <p className="py-6 text-center text-sm text-text-secondary">
            {tr('Đang tải giao dịch…')}
          </p>
        ) : listQuery.isError ? (
          <AlertBanner tone="danger" role="alert" title={tr('Không thể tải giao dịch')}>
            <button
              type="button"
              onClick={() => void listQuery.refetch()}
              className="inline-flex min-h-11 items-center font-semibold underline lg:min-h-10"
            >
              {tr('Thử lại')}
            </button>
          </AlertBanner>
        ) : rows.length === 0 ? (
          <p className="rounded-inner border border-dashed border-border-strong bg-surface-subtle px-3.5 py-4 text-center text-[12.5px] text-text-secondary">
            {search
              ? tr('Không có khoản chi nào khớp với tìm kiếm.')
              : tr('Chưa có khoản chi nào để liên kết.')}
          </p>
        ) : (
          <ul
            aria-label={tr('Khoản chi gần đây')}
            className="max-h-[360px] divide-y divide-border overflow-y-auto"
          >
            {rows.map((row) => {
              const linkedElsewhere = row.links.eventId !== null;
              return (
                <li key={row.id} className="flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold text-navy-950">
                      {row.description}
                    </p>
                    <p className="text-[11px] text-text-tertiary">
                      {formatDateDisplay(row.transactionDate)} · {row.account.name} ·{' '}
                      {row.category.name}
                    </p>
                  </div>
                  <span className="text-[12.5px] font-semibold text-navy-950 tabular-nums">
                    {formatVndMoney(row.amount)}
                  </span>
                  {linkedElsewhere ? (
                    <span className="w-[112px] shrink-0 text-center text-[11px] text-text-tertiary">
                      {tr('Đã gắn sự kiện')}
                    </span>
                  ) : (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="w-[112px]"
                      disabled={linkingId !== null}
                      onClick={() => void link(row.id, row.description)}
                      aria-label={tr('Liên kết giao dịch {0}', row.description)}
                    >
                      {linkingId === row.id ? (
                        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Link2 className="size-4" aria-hidden="true" />
                      )}
                      {tr('Liên kết')}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}
