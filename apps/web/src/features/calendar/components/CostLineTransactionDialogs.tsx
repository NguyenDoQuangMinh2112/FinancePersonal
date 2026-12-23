import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Link2, LoaderCircle, Search } from 'lucide-react';
import type { TransactionDetailDto } from '@finmate/contracts';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import { dateKeyInZone } from '@/features/dashboard/dashboard-api';
import { FieldError } from '@/features/goals/components/FieldError';
import { Modal } from '@/features/goals/components/Modal';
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
  amount: 'Số tiền không hợp lệ.',
  transactionDate: 'Ngày không hợp lệ (không được quá 1 năm trong tương lai).',
  accountId: 'Tài khoản không hợp lệ.',
  categoryId: 'Danh mục không hợp lệ hoặc đã bị lưu trữ.',
  description: 'Mô tả không hợp lệ.',
};

/** The line got a transaction elsewhere (another tab): refresh the event instead of erroring. */
const ALREADY_LINKED_MESSAGE = 'Khoản chi này đã có giao dịch liên kết. Đã tải lại sự kiện.';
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
    if (/^0*$/.test(amountDigits)) next.amount = 'Nhập số tiền lớn hơn 0đ.';
    if (!isValidDateKey(transactionDate)) next.transactionDate = 'Chọn ngày hợp lệ.';
    if (!accountId) next.accountId = 'Chọn tài khoản.';
    if (!selectedCategoryId) next.categoryId = 'Chọn danh mục chi tiêu.';
    if (!description.trim()) next.description = 'Nhập mô tả giao dịch.';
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
        `Đã ghi giao dịch ${formatVndMoney(amount)} cho “${line.title}”.` +
          (negative
            ? ` Lưu ý: số dư ${transaction.account.name} hiện là ${formatVndMoney(negative.projectedBalance)}.`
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
      setServerError(getApiErrorMessage(error, 'Không thể ghi giao dịch. Vui lòng thử lại.'));
      setSubmitting(false);
    }
  };

  const fieldProps = (field: CreateField) => ({
    'aria-invalid': errors[field] ? true : undefined,
    'aria-describedby': errors[field] ? `cost-tx-${field}-error` : undefined,
  });

  return (
    <Modal
      title="Tạo giao dịch cho khoản chi"
      description={`Ghi khoản chi “${line.title}” vào sổ giao dịch và liên kết với sự kiện.`}
      onClose={onClose}
    >
      <form noValidate onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
        {serverError ? (
          <AlertBanner tone="danger" role="alert">
            {serverError}
          </AlertBanner>
        ) : null}
        {lookups.isError ? (
          <AlertBanner tone="danger" role="alert" title="Không thể tải danh mục hoặc tài khoản">
            <button type="button" onClick={lookups.retry} className="font-semibold underline">
              Thử lại
            </button>
          </AlertBanner>
        ) : null}
        {!lookups.isLoading && !lookups.isError && activeAccounts.length === 0 ? (
          <AlertBanner tone="warning" title="Chưa có tài khoản đang hoạt động">
            Hãy{' '}
            <Link to="/accounts" className="font-semibold underline">
              thêm tài khoản
            </Link>{' '}
            trước khi ghi giao dịch.
          </AlertBanner>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="cost-tx-amount">Số tiền</Label>
            <MoneyInput
              id="cost-tx-amount"
              value={amountDigits}
              onValueChange={(digits) => {
                setAmountDigits(digits);
                edited('amount');
              }}
              placeholder="0"
              aria-required="true"
              disabled={submitting}
              {...fieldProps('amount')}
            />
            <FieldError id="cost-tx-amount-error" message={errors.amount} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cost-tx-date">Ngày chi</Label>
            <Input
              id="cost-tx-date"
              type="date"
              value={transactionDate}
              onChange={(event) => {
                setTransactionDate(event.target.value);
                edited('transactionDate');
              }}
              aria-required="true"
              disabled={submitting}
              {...fieldProps('transactionDate')}
            />
            <FieldError id="cost-tx-transactionDate-error" message={errors.transactionDate} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="cost-tx-account">Tài khoản</Label>
            <Select
              id="cost-tx-account"
              value={accountId}
              onChange={(event) => {
                setAccountId(event.target.value);
                edited('accountId');
              }}
              aria-required="true"
              disabled={submitting}
              {...fieldProps('accountId')}
            >
              <option value="">{lookups.isLoading ? 'Đang tải…' : 'Chọn tài khoản'}</option>
              {activeAccounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </Select>
            <FieldError id="cost-tx-accountId-error" message={errors.accountId} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cost-tx-category">Danh mục</Label>
            <Select
              id="cost-tx-category"
              value={selectedCategoryId}
              onChange={(event) => {
                setCategoryId(event.target.value);
                edited('categoryId');
              }}
              aria-required="true"
              disabled={submitting}
              {...fieldProps('categoryId')}
            >
              <option value="">Chọn danh mục</option>
              {categoryOptions.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
            <FieldError id="cost-tx-categoryId-error" message={errors.categoryId} />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="cost-tx-description">Mô tả</Label>
          <Input
            id="cost-tx-description"
            value={description}
            onChange={(event) => {
              setDescription(event.target.value);
              edited('description');
            }}
            maxLength={200}
            aria-required="true"
            disabled={submitting}
            {...fieldProps('description')}
          />
          <FieldError id="cost-tx-description-error" message={errors.description} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="cost-tx-notes">Ghi chú (tuỳ chọn)</Label>
          <Input
            id="cost-tx-notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={2000}
            disabled={submitting}
          />
        </div>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            Huỷ
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : null}
            {submitting ? 'Đang lưu…' : 'Ghi giao dịch'}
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
      onLinked(`Đã liên kết “${label}” với khoản chi “${line.title}”.`);
    } catch (error) {
      setLinkError(getApiErrorMessage(error, 'Không thể liên kết giao dịch. Vui lòng thử lại.'));
      setLinkingId(null);
    }
  };

  return (
    <Modal
      title="Liên kết giao dịch có sẵn"
      description={`Chọn một khoản chi đã ghi để tính chi phí thực tế cho “${line.title}”.`}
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
            Tìm giao dịch
          </Label>
          <Input
            id="cost-link-search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Tìm theo mô tả (ít nhất 2 ký tự)"
          />
          <Button type="submit" variant="secondary">
            <Search className="size-4" aria-hidden="true" />
            Tìm
          </Button>
        </form>

        {linkError ? (
          <AlertBanner tone="danger" role="alert">
            {linkError}
          </AlertBanner>
        ) : null}

        {listQuery.isLoading ? (
          <p className="py-6 text-center text-sm text-text-secondary">Đang tải giao dịch…</p>
        ) : listQuery.isError ? (
          <AlertBanner tone="danger" role="alert" title="Không thể tải giao dịch">
            <button
              type="button"
              onClick={() => void listQuery.refetch()}
              className="font-semibold underline"
            >
              Thử lại
            </button>
          </AlertBanner>
        ) : rows.length === 0 ? (
          <p className="rounded-inner border border-dashed border-border-strong bg-surface-subtle px-3.5 py-4 text-center text-[12.5px] text-text-secondary">
            {search
              ? 'Không có khoản chi nào khớp với tìm kiếm.'
              : 'Chưa có khoản chi nào để liên kết.'}
          </p>
        ) : (
          <ul
            aria-label="Khoản chi gần đây"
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
                      Đã gắn sự kiện
                    </span>
                  ) : (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="w-[112px]"
                      disabled={linkingId !== null}
                      onClick={() => void link(row.id, row.description)}
                      aria-label={`Liên kết giao dịch ${row.description}`}
                    >
                      {linkingId === row.id ? (
                        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Link2 className="size-4" aria-hidden="true" />
                      )}
                      Liên kết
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
