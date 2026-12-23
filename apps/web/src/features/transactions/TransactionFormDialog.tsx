import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { LoaderCircle, Save } from 'lucide-react';
import {
  ACCOUNT_TYPES,
  DEFAULT_TIMEZONE,
  type CreateTransactionInput,
  type TransactionCreateType,
  type TransactionDetailDto,
  type TransactionDryRunResponse,
  type UpdateTransactionInput,
} from '@finmate/contracts';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/features/auth/auth-context';
import { dateKeyInZone } from '@/features/dashboard/dashboard-api';
import { FieldError } from '@/features/goals/components/FieldError';
import { Modal } from '@/features/goals/components/Modal';
import { ApiError, apiRequest, getApiErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { invalidateTransactionQueries, useTransactionLookups } from './api';
import {
  ACCOUNT_TYPE_LABELS,
  TRANSACTION_TYPE_LABELS,
  digitsToMoneyInput,
  formatVndMoney,
  isValidDateKey,
  moneyToWholeDigits,
  parseMoneyToCents,
} from './format';

type FormField =
  'amount' | 'categoryId' | 'accountId' | 'transactionDate' | 'description' | 'notes';
type FormErrors = Partial<Record<FormField, string>>;

/** Generic Vietnamese copy for server-side field issues (raw server messages are English). */
const ISSUE_MESSAGES: Record<FormField, string> = {
  amount: 'Số tiền không hợp lệ.',
  categoryId: 'Danh mục không hợp lệ hoặc đã bị lưu trữ.',
  accountId: 'Tài khoản không hợp lệ.',
  transactionDate: 'Ngày không hợp lệ (không được quá 1 năm trong tương lai).',
  description: 'Mô tả không hợp lệ.',
  notes: 'Ghi chú không hợp lệ.',
};

const TYPE_OPTIONS: ReadonlyArray<TransactionCreateType> = ['INCOME', 'EXPENSE'];

interface TransactionFormDialogProps {
  /** Omit to create; pass the loaded record to edit it. */
  transaction?: TransactionDetailDto;
  onClose: () => void;
  /** Called after a successful save with the toast message to show. */
  onSaved: (message: string) => void;
}

/**
 * Create/edit dialog for ledger transactions (DESIGN_SYSTEM §9.3). Create runs a
 * `dryRun` first so an overdraft warning can be confirmed with “Vẫn lưu”; edit
 * sends only the changed fields (type and account are fixed after creation).
 */
export function TransactionFormDialog({
  transaction,
  onClose,
  onSaved,
}: TransactionFormDialogProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const lookups = useTransactionLookups();
  const today = dateKeyInZone(new Date(), user?.timezone ?? DEFAULT_TIMEZONE);

  const [type, setType] = useState<TransactionCreateType>(
    transaction?.type === 'INCOME' ? 'INCOME' : 'EXPENSE',
  );
  const [amountDigits, setAmountDigits] = useState(
    transaction ? moneyToWholeDigits(transaction.amount) : '',
  );
  const [categoryId, setCategoryId] = useState(transaction?.category.id ?? '');
  const [accountId, setAccountId] = useState(transaction?.account.id ?? '');
  const [transactionDate, setTransactionDate] = useState(transaction?.transactionDate ?? today);
  const [description, setDescription] = useState(transaction?.description ?? '');
  const [notes, setNotes] = useState(transaction?.notes ?? '');
  const [errors, setErrors] = useState<FormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [projectedBalance, setProjectedBalance] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const kind = (transaction?.type ?? type) === 'INCOME' ? 'INCOME' : 'EXPENSE';
  const hasRefunds = (transaction?.refunds.length ?? 0) > 0;
  const categoryLocked = transaction?.type === 'REFUND' || hasRefunds;

  const categoryOptions = lookups.categories
    .filter((category) => category.kind === kind && !category.isArchived)
    .map((category) => ({ id: category.id, name: category.name }));
  // Keep the current (possibly archived) category selectable when editing.
  if (transaction && !categoryOptions.some((option) => option.id === transaction.category.id)) {
    categoryOptions.unshift({ id: transaction.category.id, name: transaction.category.name });
  }
  const activeAccounts = lookups.accounts.filter((account) => !account.isArchived);
  const selectedAccountName =
    lookups.accounts.find((account) => account.id === accountId)?.name ?? 'tài khoản';
  const noActiveAccount = !transaction && !lookups.isLoading && activeAccounts.length === 0;

  /** Any edit invalidates a pending overdraft confirmation and stale server errors. */
  const edited = (field?: FormField) => {
    setProjectedBalance(null);
    setServerError(null);
    if (field) setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const validate = (): FormErrors => {
    const next: FormErrors = {};
    if (/^0*$/.test(amountDigits)) {
      next.amount = 'Nhập số tiền lớn hơn 0đ.';
    } else if (hasRefunds && transaction?.refundedAmount) {
      const refunded = parseMoneyToCents(transaction.refundedAmount) ?? 0n;
      const amount = parseMoneyToCents(digitsToMoneyInput(amountDigits)) ?? 0n;
      if (amount < refunded) {
        next.amount = `Số tiền không được thấp hơn số đã hoàn ${formatVndMoney(transaction.refundedAmount)}.`;
      }
    }
    if (!categoryId) next.categoryId = 'Chọn danh mục.';
    if (!transaction && !accountId) next.accountId = 'Chọn tài khoản.';
    if (!isValidDateKey(transactionDate)) next.transactionDate = 'Chọn ngày hợp lệ.';
    const trimmed = description.trim();
    if (!trimmed) next.description = 'Nhập mô tả giao dịch.';
    else if (trimmed.length > 200) next.description = 'Mô tả tối đa 200 ký tự.';
    return next;
  };

  const save = async (confirmedOverdraft: boolean) => {
    setSubmitting(true);
    setServerError(null);
    try {
      if (transaction) {
        const patch: UpdateTransactionInput = {};
        if (amountDigits !== moneyToWholeDigits(transaction.amount)) {
          patch.amount = digitsToMoneyInput(amountDigits);
        }
        if (!categoryLocked && categoryId !== transaction.category.id)
          patch.categoryId = categoryId;
        if (transactionDate !== transaction.transactionDate)
          patch.transactionDate = transactionDate;
        if (description.trim() !== transaction.description) patch.description = description.trim();
        const nextNotes = notes.trim() ? notes : null;
        if (nextNotes !== transaction.notes) patch.notes = nextNotes;
        if (Object.keys(patch).length === 0) {
          onClose();
          return;
        }
        const updated = await apiRequest<TransactionDetailDto>(`/transactions/${transaction.id}`, {
          method: 'PATCH',
          body: patch,
        });
        void invalidateTransactionQueries(queryClient);
        const negative = updated.warnings?.find((warning) => warning.code === 'ACCOUNT_NEGATIVE');
        onSaved(
          negative
            ? `Đã lưu thay đổi. Lưu ý: số dư ${transaction.account.name} hiện là ${formatVndMoney(negative.projectedBalance)}.`
            : 'Đã lưu thay đổi.',
        );
        return;
      }

      const payload: CreateTransactionInput = {
        type,
        amount: digitsToMoneyInput(amountDigits),
        categoryId,
        accountId,
        transactionDate,
        description: description.trim(),
        notes: notes.trim() ? notes : null,
      };
      if (!confirmedOverdraft) {
        const check = await apiRequest<TransactionDryRunResponse>('/transactions', {
          method: 'POST',
          query: { dryRun: true },
          body: payload,
        });
        const negative = check.warnings.find((warning) => warning.code === 'ACCOUNT_NEGATIVE');
        if (negative) {
          setProjectedBalance(negative.projectedBalance);
          return;
        }
      }
      await apiRequest<TransactionDetailDto>('/transactions', { method: 'POST', body: payload });
      void invalidateTransactionQueries(queryClient);
      onSaved('Đã thêm giao dịch.');
    } catch (error) {
      if (error instanceof ApiError && error.issues.length > 0) {
        const fieldErrors: FormErrors = {};
        for (const issue of error.issues) {
          const field = issue.path.split('.')[0] as FormField;
          if (field in ISSUE_MESSAGES) fieldErrors[field] = ISSUE_MESSAGES[field];
        }
        setErrors(fieldErrors);
      }
      setServerError(getApiErrorMessage(error, 'Không thể lưu giao dịch. Vui lòng thử lại.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    void save(false);
  };

  const fieldProps = (field: FormField) => ({
    'aria-invalid': errors[field] ? true : undefined,
    'aria-describedby': errors[field] ? `transaction-${field}-error` : undefined,
  });

  return (
    <Modal
      title={transaction ? 'Sửa giao dịch' : 'Thêm giao dịch'}
      description={
        transaction
          ? 'Cập nhật số tiền, danh mục, ngày, mô tả hoặc ghi chú.'
          : 'Ghi một khoản thu hoặc chi vào sổ giao dịch.'
      }
      onClose={onClose}
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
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

        {noActiveAccount ? (
          <AlertBanner tone="warning" title="Chưa có tài khoản đang hoạt động">
            Hãy{' '}
            <Link to="/accounts" className="font-semibold underline">
              thêm tài khoản
            </Link>{' '}
            trước khi ghi giao dịch.
          </AlertBanner>
        ) : null}

        {transaction ? (
          <p className="text-xs leading-4 text-text-tertiary">
            {TRANSACTION_TYPE_LABELS[transaction.type]} · {transaction.account.name}. Tạo lại để đổi
            tài khoản hoặc loại giao dịch.
          </p>
        ) : (
          <div
            role="group"
            aria-label="Loại giao dịch"
            className="grid grid-cols-2 gap-1 rounded-control border border-border bg-surface-subtle p-1"
          >
            {TYPE_OPTIONS.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={type === option}
                onClick={() => {
                  if (type === option) return;
                  setType(option);
                  setCategoryId('');
                  edited('categoryId');
                }}
                className={cn(
                  'h-9 rounded-[8px] text-sm font-semibold transition-colors',
                  type === option
                    ? 'bg-card text-navy-950 shadow-card'
                    : 'text-text-secondary hover:text-navy-950',
                )}
              >
                {TRANSACTION_TYPE_LABELS[option]}
              </button>
            ))}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="transaction-amount">Số tiền</Label>
            <MoneyInput
              id="transaction-amount"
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
            <FieldError id="transaction-amount-error" message={errors.amount} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="transaction-date">Ngày</Label>
            <Input
              id="transaction-date"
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
            <FieldError id="transaction-transactionDate-error" message={errors.transactionDate} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="transaction-category">Danh mục</Label>
            <Select
              id="transaction-category"
              value={categoryId}
              onChange={(event) => {
                setCategoryId(event.target.value);
                edited('categoryId');
              }}
              aria-required="true"
              disabled={submitting || categoryLocked}
              {...fieldProps('categoryId')}
            >
              <option value="">Chọn danh mục</option>
              {categoryOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </Select>
            {errors.categoryId ? (
              <FieldError id="transaction-categoryId-error" message={errors.categoryId} />
            ) : categoryLocked && transaction ? (
              <p className="text-xs leading-4 text-text-tertiary">
                {transaction.type === 'REFUND'
                  ? 'Hoàn tiền dùng danh mục của khoản chi gốc.'
                  : `Đã hoàn ${formatVndMoney(transaction.refundedAmount)} nên không thể đổi danh mục.`}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="transaction-account">Tài khoản</Label>
            <Select
              id="transaction-account"
              value={accountId}
              onChange={(event) => {
                setAccountId(event.target.value);
                edited('accountId');
              }}
              aria-required="true"
              disabled={submitting || Boolean(transaction)}
              {...fieldProps('accountId')}
            >
              {transaction ? (
                <option value={transaction.account.id}>{transaction.account.name}</option>
              ) : (
                <>
                  <option value="">Chọn tài khoản</option>
                  {ACCOUNT_TYPES.map((accountType) => {
                    const group = activeAccounts.filter((account) => account.type === accountType);
                    return group.length > 0 ? (
                      <optgroup key={accountType} label={ACCOUNT_TYPE_LABELS[accountType]}>
                        {group.map((account) => (
                          <option key={account.id} value={account.id}>
                            {account.name}
                          </option>
                        ))}
                      </optgroup>
                    ) : null;
                  })}
                </>
              )}
            </Select>
            <FieldError id="transaction-accountId-error" message={errors.accountId} />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="transaction-description">Mô tả</Label>
          <Input
            id="transaction-description"
            value={description}
            onChange={(event) => {
              setDescription(event.target.value);
              edited('description');
            }}
            maxLength={200}
            placeholder="Ví dụ: Ăn trưa với đồng nghiệp"
            aria-required="true"
            disabled={submitting}
            {...fieldProps('description')}
          />
          <FieldError id="transaction-description-error" message={errors.description} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="transaction-notes">Ghi chú (tuỳ chọn)</Label>
          <textarea
            id="transaction-notes"
            value={notes}
            onChange={(event) => {
              setNotes(event.target.value);
              edited('notes');
            }}
            rows={3}
            maxLength={2000}
            disabled={submitting}
            {...fieldProps('notes')}
            className="flex min-h-[80px] w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-text-primary placeholder:text-text-tertiary focus-visible:border-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[rgba(79,125,243,0.22)] aria-invalid:border-danger"
          />
          <FieldError id="transaction-notes-error" message={errors.notes} />
        </div>

        {projectedBalance ? (
          <AlertBanner tone="warning" role="alert" title="Số dư tài khoản sẽ bị âm">
            <p>
              Sau giao dịch này, số dư {selectedAccountName} sẽ là{' '}
              <span className="font-semibold">{formatVndMoney(projectedBalance)}</span>. Bạn vẫn
              muốn lưu?
            </p>
            <Button
              type="button"
              size="sm"
              className="mt-2"
              disabled={submitting}
              onClick={() => {
                void save(true);
              }}
            >
              Vẫn lưu
            </Button>
          </AlertBanner>
        ) : null}

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            Hủy
          </Button>
          <Button
            type="submit"
            disabled={submitting || lookups.isLoading || noActiveAccount}
            className="sm:min-w-[140px]"
          >
            {submitting ? (
              <>
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                Đang lưu…
              </>
            ) : (
              <>
                <Save className="size-4" aria-hidden="true" />
                {transaction ? 'Lưu thay đổi' : 'Lưu giao dịch'}
              </>
            )}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
