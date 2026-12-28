import { tr } from '@/lib/i18n';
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
  type TransactionType,
  type UpdateTransactionInput,
} from '@finmate/contracts';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/features/auth/auth-context';
import { dateKeyInZone } from '@/features/dashboard/dashboard-api';
import { Modal } from '@/features/goals/components/Modal';
import { ApiError, apiRequest, getApiErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { invalidateTransactionQueries, useTransactionLookups } from './api';
import { balanceAfter, balanceDirection } from './balance-preview';
import {
  ACCOUNT_TYPE_LABELS,
  TRANSACTION_TYPE_LABELS,
  digitsToMoneyInput,
  formatVndMoney,
  isPositiveMoney,
  isValidDateKey,
  moneyToWholeDigits,
  parseMoneyToCents,
} from './format';

type FieldName =
  'amount' | 'categoryId' | 'accountId' | 'transactionDate' | 'description' | 'notes';
type FormErrors = Partial<Record<FieldName, string>>;

/** Control ids in on-screen order; the first invalid one takes focus on submit (DESIGN_SYSTEM §6.2). */
const FIELD_IDS: Record<FieldName, string> = {
  amount: 'transaction-amount',
  transactionDate: 'transaction-date',
  categoryId: 'transaction-category',
  accountId: 'transaction-account',
  description: 'transaction-description',
  notes: 'transaction-notes',
};

/** Vietnamese copy for server-side field issues (raw server messages are English). */
const ISSUE_MESSAGES: Record<FieldName, string> = {
  amount: tr('Số tiền không hợp lệ. Nhập số lớn hơn 0đ.'),
  categoryId: tr('Danh mục không còn dùng được (có thể đã bị lưu trữ). Hãy chọn danh mục khác.'),
  accountId: tr('Tài khoản không còn tồn tại. Hãy chọn tài khoản khác.'),
  transactionDate: tr('Ngày giao dịch không được quá 1 năm sau hôm nay.'),
  description: tr('Mô tả cần từ 1 đến 200 ký tự.'),
  notes: tr('Ghi chú tối đa 2.000 ký tự.'),
};

const TYPE_OPTIONS: ReadonlyArray<TransactionCreateType> = ['INCOME', 'EXPENSE'];
const TYPE_HINT_ID = 'transaction-type-hint';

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

  const currentType: TransactionType = transaction?.type ?? type;
  const typeOptions: ReadonlyArray<TransactionType> =
    transaction?.type === 'REFUND' ? ['REFUND'] : TYPE_OPTIONS;
  const kind = currentType === 'INCOME' ? 'INCOME' : 'EXPENSE';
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
  const selectedAccount = lookups.accounts.find((account) => account.id === accountId);
  const selectedAccountName = selectedAccount?.name ?? tr('tài khoản');
  const noActiveAccount = !transaction && !lookups.isLoading && activeAccounts.length === 0;

  let categoryHint =
    kind === 'INCOME'
      ? tr('Nguồn tiền vào (lương, thưởng…); giúp bạn lọc và xem lại các khoản thu.')
      : tr('Nhóm chi tiêu (ăn uống, đi lại…); dùng để so với ngân sách và thống kê chi tiêu.');
  if (transaction?.type === 'REFUND') {
    categoryHint = tr('Hoàn tiền dùng danh mục của khoản chi gốc.');
  } else if (transaction && hasRefunds) {
    categoryHint = tr(
      'Đã hoàn {0} nên không thể đổi danh mục.',
      formatVndMoney(transaction.refundedAmount),
    );
  }

  // "Sau khi lưu": the account balance once saved, and where the entry is counted.
  const amountMoney = digitsToMoneyInput(amountDigits);
  const showPreview =
    isPositiveMoney(amountMoney) && isValidDateKey(transactionDate) && !projectedBalance;
  const previewBalance = selectedAccount
    ? balanceAfter(
        selectedAccount.balance,
        balanceDirection(currentType),
        amountMoney,
        transaction?.amount,
      )
    : null;
  const month = `${transactionDate.slice(5, 7)}/${transactionDate.slice(0, 4)}`;
  const categoryName = categoryOptions.find((option) => option.id === categoryId)?.name;
  const inCategory = categoryName ? tr(' của danh mục {0}', categoryName) : '';
  let impactNote = tr(
    'Khoản chi được tính vào chi tiêu tháng {0}{1}; Ngân sách, Báo cáo và Dashboard cập nhật theo.',
    month,
    inCategory,
  );
  if (currentType === 'INCOME') {
    impactNote = tr(
      'Khoản thu được cộng vào thu nhập tháng {0} trong Báo cáo và Dashboard.',
      month,
    );
  } else if (currentType === 'REFUND') {
    impactNote = tr(
      'Khoản hoàn tiền làm giảm chi tiêu tháng {0}{1} và không tính là thu nhập.',
      month,
      inCategory,
    );
  }

  /** Any edit invalidates a pending overdraft confirmation and stale server errors. */
  const edited = (field?: FieldName) => {
    setProjectedBalance(null);
    setServerError(null);
    if (field) setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const validate = (): FormErrors => {
    const next: FormErrors = {};
    if (/^0*$/.test(amountDigits)) {
      next.amount = tr('Nhập số tiền lớn hơn 0đ.');
    } else if (hasRefunds && transaction?.refundedAmount) {
      const refunded = parseMoneyToCents(transaction.refundedAmount) ?? 0n;
      const amount = parseMoneyToCents(digitsToMoneyInput(amountDigits)) ?? 0n;
      if (amount < refunded) {
        next.amount = tr(
          'Số tiền không được thấp hơn số đã hoàn {0}.',
          formatVndMoney(transaction.refundedAmount),
        );
      }
    }
    if (!categoryId) next.categoryId = tr('Chọn danh mục.');
    if (!transaction && !accountId) next.accountId = tr('Chọn tài khoản.');
    if (!isValidDateKey(transactionDate)) next.transactionDate = tr('Chọn ngày giao dịch.');
    const trimmed = description.trim();
    if (!trimmed) next.description = tr('Nhập mô tả giao dịch.');
    else if (trimmed.length > 200) next.description = tr('Mô tả tối đa 200 ký tự.');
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
            ? tr(
                'Đã lưu thay đổi. Lưu ý: số dư {0} hiện là {1}.',
                transaction.account.name,
                formatVndMoney(negative.projectedBalance),
              )
            : tr('Đã lưu thay đổi.'),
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
      onSaved(tr('Đã thêm giao dịch.'));
    } catch (error) {
      if (error instanceof ApiError && error.issues.length > 0) {
        const fieldErrors: FormErrors = {};
        for (const issue of error.issues) {
          const field = issue.path.split('.')[0] as FieldName;
          if (field in ISSUE_MESSAGES) fieldErrors[field] = ISSUE_MESSAGES[field];
        }
        setErrors(fieldErrors);
      }
      setServerError(getApiErrorMessage(error, tr('Không thể lưu giao dịch. Vui lòng thử lại.')));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    const nextErrors = validate();
    setErrors(nextErrors);
    const firstInvalid = (Object.keys(FIELD_IDS) as FieldName[]).find((field) => nextErrors[field]);
    if (firstInvalid) {
      document.getElementById(FIELD_IDS[firstInvalid])?.focus();
      return;
    }
    void save(false);
  };

  return (
    <Modal
      title={transaction ? tr('Sửa giao dịch') : tr('Thêm giao dịch')}
      description={
        transaction
          ? tr('Cập nhật số tiền, danh mục, ngày, mô tả hoặc ghi chú.')
          : tr('Ghi một khoản thu hoặc chi vào sổ giao dịch.')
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
          <AlertBanner
            tone="danger"
            role="alert"
            title={tr('Không thể tải danh mục hoặc tài khoản')}
          >
            <button
              type="button"
              onClick={lookups.retry}
              className="min-h-11 font-semibold underline lg:min-h-10"
            >
              {tr('Thử lại')}
            </button>
          </AlertBanner>
        ) : null}

        {noActiveAccount ? (
          <AlertBanner tone="warning" title={tr('Chưa có tài khoản đang hoạt động')}>
            {tr('Hãy ')}
            <Link to="/accounts" className="font-semibold underline">
              {tr('thêm tài khoản')}
            </Link>
            {tr(' trước khi ghi giao dịch.')}
          </AlertBanner>
        ) : null}

        <div className="space-y-1.5">
          <p id="transaction-type-label" className="text-sm font-medium leading-5 text-navy-950">
            {tr('Loại giao dịch')}
          </p>
          <div
            role="group"
            aria-labelledby="transaction-type-label"
            aria-describedby={TYPE_HINT_ID}
            className={cn('grid gap-2', typeOptions.length > 1 && 'grid-cols-2')}
          >
            {typeOptions.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={currentType === option}
                disabled={Boolean(transaction)}
                onClick={() => {
                  if (option === 'REFUND' || type === option) return;
                  setType(option);
                  setCategoryId('');
                  edited('categoryId');
                }}
                className={cn(
                  'h-11 rounded-control border text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-70 lg:h-10',
                  currentType === option
                    ? 'border-primary bg-info-bg text-info-text'
                    : 'border-border bg-card text-text-secondary enabled:hover:bg-surface-hover',
                )}
              >
                {TRANSACTION_TYPE_LABELS[option]}
              </button>
            ))}
          </div>
          <p id={TYPE_HINT_ID} className="text-xs leading-[18px] text-text-secondary">
            {transaction
              ? tr('Tạo lại để đổi tài khoản hoặc loại giao dịch.')
              : tr(
                  'Thu nhập là tiền vào (lương, thưởng…); chi tiêu là tiền ra (ăn uống, hoá đơn…).',
                )}
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id={FIELD_IDS.amount}
            label={tr('Số tiền')}
            required
            hint={
              transaction && hasRefunds
                ? tr(
                    'Đã hoàn {0}; số tiền không được thấp hơn số này.',
                    formatVndMoney(transaction.refundedAmount),
                  )
                : tr('Luôn nhập số dương; loại giao dịch quyết định tiền vào hay ra.')
            }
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
                placeholder="150.000"
                disabled={submitting}
              />
            )}
          </FormField>

          <FormField
            id={FIELD_IDS.transactionDate}
            label={tr('Ngày giao dịch')}
            required
            hint={tr('Ngân sách và báo cáo tính giao dịch vào tháng của ngày này.')}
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
                disabled={submitting}
              />
            )}
          </FormField>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id={FIELD_IDS.categoryId}
            label={tr('Danh mục')}
            required
            hint={categoryHint}
            info={tr(
              'Danh sách chỉ gồm danh mục {0}, theo loại giao dịch. Thêm hoặc sửa danh mục trong Cài đặt › Danh mục.',
              kind === 'INCOME' ? tr('Thu nhập') : tr('Chi tiêu'),
            )}
            error={errors.categoryId}
          >
            {(field) => (
              <Select
                {...field}
                value={categoryId}
                onChange={(event) => {
                  setCategoryId(event.target.value);
                  edited('categoryId');
                }}
                disabled={submitting || categoryLocked}
              >
                <option value="">{tr('Chọn danh mục')}</option>
                {categoryOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                  </option>
                ))}
              </Select>
            )}
          </FormField>

          <FormField
            id={FIELD_IDS.accountId}
            label={tr('Tài khoản')}
            required
            hint={
              transaction
                ? undefined
                : tr('Tiền được lấy ra hoặc cộng vào tài khoản này, nên số dư của nó thay đổi.')
            }
            error={errors.accountId}
          >
            {(field) => (
              <Select
                {...field}
                // Fixed on edit: described by the helper under “Loại giao dịch”.
                aria-describedby={transaction ? TYPE_HINT_ID : field['aria-describedby']}
                value={accountId}
                onChange={(event) => {
                  setAccountId(event.target.value);
                  edited('accountId');
                }}
                disabled={submitting || Boolean(transaction)}
              >
                {transaction ? (
                  <option value={transaction.account.id}>{transaction.account.name}</option>
                ) : (
                  <>
                    <option value="">{tr('Chọn tài khoản')}</option>
                    {ACCOUNT_TYPES.map((accountType) => {
                      const group = activeAccounts.filter(
                        (account) => account.type === accountType,
                      );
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
            )}
          </FormField>
        </div>

        <FormField
          id={FIELD_IDS.description}
          label={tr('Mô tả')}
          required
          hint={tr('Tên ngắn giúp bạn nhận ra giao dịch trong danh sách và khi tìm kiếm.')}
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
              placeholder={tr('Ví dụ: Ăn trưa với đồng nghiệp')}
              disabled={submitting}
            />
          )}
        </FormField>

        <FormField
          id={FIELD_IDS.notes}
          label={tr('Ghi chú (tuỳ chọn)')}
          hint={tr('Chi tiết thêm nếu cần; ô tìm kiếm ở trang Giao dịch cũng tìm trong ghi chú.')}
          error={errors.notes}
        >
          {(field) => (
            <textarea
              {...field}
              value={notes}
              onChange={(event) => {
                setNotes(event.target.value);
                edited('notes');
              }}
              rows={3}
              maxLength={2000}
              placeholder={tr('Ví dụ: Chia đôi với bạn cùng phòng')}
              disabled={submitting}
              className="flex min-h-[80px] w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-text-primary placeholder:text-text-tertiary focus-visible:border-primary aria-invalid:border-danger"
            />
          )}
        </FormField>

        {showPreview ? (
          <AlertBanner tone="info" title={tr('Sau khi lưu')}>
            {previewBalance && selectedAccount ? (
              <p>
                {tr('Số dư {0} sẽ là ', selectedAccount.name)}
                <span className="font-semibold">{formatVndMoney(previewBalance)}</span>
                {tr(' (hiện có {0}).', formatVndMoney(selectedAccount.balance))}
              </p>
            ) : null}
            <p>{impactNote}</p>
          </AlertBanner>
        ) : null}

        {projectedBalance ? (
          <AlertBanner tone="warning" role="alert" title={tr('Số dư tài khoản sẽ bị âm')}>
            <p>
              {tr('Sau giao dịch này, số dư {0} sẽ là ', selectedAccountName)}
              <span className="font-semibold">{formatVndMoney(projectedBalance)}</span>
              {tr('. Bạn vẫn muốn lưu?')}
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
              {tr('Vẫn lưu')}
            </Button>
          </AlertBanner>
        ) : null}

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            {tr('Hủy')}
          </Button>
          <Button
            type="submit"
            disabled={submitting || lookups.isLoading || noActiveAccount}
            className="sm:min-w-[140px]"
          >
            {submitting ? (
              <>
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                {tr('Đang lưu…')}
              </>
            ) : (
              <>
                <Save className="size-4" aria-hidden="true" />
                {transaction ? tr('Lưu thay đổi') : tr('Lưu giao dịch')}
              </>
            )}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
