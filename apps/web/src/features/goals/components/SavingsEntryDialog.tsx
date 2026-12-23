import { useState, type FormEvent } from 'react';
import { ArrowDownToLine, ArrowUpFromLine } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { SavingsContributionDto, SavingsDirection, SavingsGoalDto } from '@finmate/contracts';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import {
  digitsToMoneyInput,
  formatVndMoney,
  isPositiveMoney,
  isValidDateKey,
  moneyToWholeDigits,
  todayDateKey,
} from '@/features/transactions/format';
import { getApiErrorMessage } from '@/lib/api-client';
import {
  createContribution,
  fetchAccounts,
  goalKeys,
  invalidateGoalQueries,
  updateContribution,
  type ContributionResult,
} from '../goals-api';
import { FieldError } from './FieldError';
import { Modal } from './Modal';

interface SavingsEntryDialogProps {
  goal: Pick<SavingsGoalDto, 'id' | 'name' | 'currentBalance' | 'account'>;
  direction: SavingsDirection;
  /** When set, edits this contribution (PATCH) instead of creating a new one. */
  contribution?: SavingsContributionDto | null;
  onClose: () => void;
  onSaved: (result: ContributionResult) => void;
}

interface FormErrors {
  amount?: string;
  date?: string;
  account?: string;
}

/**
 * Contribution / withdrawal form. Both are transfers between one of the user's
 * accounts and the fund's savings account — never income or expense.
 */
export function SavingsEntryDialog({
  goal,
  direction,
  contribution = null,
  onClose,
  onSaved,
}: SavingsEntryDialogProps) {
  const queryClient = useQueryClient();
  const isContribution = direction === 'CONTRIBUTE';
  const [amountDigits, setAmountDigits] = useState(
    contribution ? moneyToWholeDigits(contribution.amount) : '',
  );
  const [date, setDate] = useState(contribution?.contributionDate ?? todayDateKey());
  const originalAccount = contribution
    ? isContribution
      ? contribution.fromAccount
      : contribution.toAccount
    : null;
  const [accountId, setAccountId] = useState(originalAccount?.id ?? '');
  const [note, setNote] = useState(contribution?.note ?? '');
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const accountsQuery = useQuery({ queryKey: goalKeys.accounts, queryFn: fetchAccounts });
  const accounts = (accountsQuery.data?.data ?? []).filter(
    (account) => !account.isArchived && account.id !== goal.account.id,
  );

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: FormErrors = {};
    const amount = digitsToMoneyInput(amountDigits);

    if (!isPositiveMoney(amount)) nextErrors.amount = 'Nhập số tiền lớn hơn 0đ.';
    if (!isValidDateKey(date)) nextErrors.date = 'Chọn ngày hợp lệ.';
    if (!accountId) {
      nextErrors.account = isContribution ? 'Chọn tài khoản nguồn.' : 'Chọn tài khoản nhận tiền.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const accountField = isContribution ? { fromAccountId: accountId } : { toAccountId: accountId };
    setSubmitting(true);
    setSubmitError(null);
    try {
      const result = contribution
        ? await updateContribution(contribution.id, {
            amount,
            contributionDate: date,
            note: note.trim() || null,
            // Resending an unchanged (possibly since-archived) account would be rejected by the API.
            ...(accountId !== originalAccount?.id ? accountField : {}),
          })
        : await createContribution(goal.id, {
            direction,
            amount,
            contributionDate: date,
            note: note.trim() || null,
            ...accountField,
          });
      await invalidateGoalQueries(queryClient);
      onSaved(result);
    } catch (error) {
      setSubmitError(getApiErrorMessage(error, 'Không thể lưu giao dịch quỹ. Vui lòng thử lại.'));
      setSubmitting(false);
    }
  };

  const title = contribution
    ? isContribution
      ? 'Sửa khoản nạp'
      : 'Sửa khoản rút'
    : isContribution
      ? 'Nạp tiền vào quỹ'
      : 'Rút tiền từ quỹ';

  return (
    <Modal title={title} description={goal.name} onClose={onClose}>
      <form noValidate onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
        {submitError ? (
          <AlertBanner tone="danger" role="alert">
            {submitError}
          </AlertBanner>
        ) : null}

        <div className="flex items-start gap-2.5 rounded-inner border border-border bg-surface-subtle px-3 py-2.5">
          <span
            aria-hidden="true"
            className={
              isContribution
                ? 'flex size-8 shrink-0 items-center justify-center rounded-control bg-success-bg text-success-text'
                : 'flex size-8 shrink-0 items-center justify-center rounded-control bg-warning-bg text-warning-text'
            }
          >
            {isContribution ? (
              <ArrowDownToLine className="size-4" />
            ) : (
              <ArrowUpFromLine className="size-4" />
            )}
          </span>
          <div className="min-w-0 text-[12px] leading-5 text-text-secondary">
            <p className="font-semibold text-navy-950">
              Số dư quỹ hiện tại: {formatVndMoney(goal.currentBalance)}
            </p>
            <p>
              Thao tác này chuyển tiền bằng lệnh chuyển khoản. Nó không được tính là thu nhập hay
              chi tiêu.
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="savings-entry-amount">
            Số tiền{' '}
            <span aria-hidden="true" className="text-danger">
              *
            </span>
          </Label>
          <MoneyInput
            id="savings-entry-amount"
            value={amountDigits}
            onValueChange={setAmountDigits}
            placeholder="1.000.000"
            autoFocus
            aria-required="true"
            aria-invalid={errors.amount ? true : undefined}
            aria-describedby={errors.amount ? 'savings-entry-amount-error' : undefined}
          />
          <FieldError id="savings-entry-amount-error" message={errors.amount} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="savings-entry-account">
            {isContribution ? 'Từ tài khoản' : 'Về tài khoản'}{' '}
            <span aria-hidden="true" className="text-danger">
              *
            </span>
          </Label>
          <Select
            id="savings-entry-account"
            value={accountId}
            onChange={(event) => {
              setAccountId(event.target.value);
            }}
            aria-required="true"
            aria-invalid={errors.account ? true : undefined}
            aria-describedby={errors.account ? 'savings-entry-account-error' : undefined}
          >
            <option value="">
              {accountsQuery.isLoading ? 'Đang tải tài khoản…' : 'Chọn tài khoản'}
            </option>
            {originalAccount &&
            accountsQuery.data &&
            !accounts.some((account) => account.id === originalAccount.id) ? (
              <option value={originalAccount.id}>{originalAccount.name} (đã lưu trữ)</option>
            ) : null}
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name} · {formatVndMoney(account.balance)}
              </option>
            ))}
          </Select>
          <FieldError
            id="savings-entry-account-error"
            message={
              errors.account ??
              (accountsQuery.isError
                ? getApiErrorMessage(accountsQuery.error, 'Không thể tải danh sách tài khoản.')
                : undefined)
            }
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="savings-entry-date">Ngày</Label>
          <Input
            id="savings-entry-date"
            type="date"
            value={date}
            onChange={(event) => {
              setDate(event.target.value);
            }}
            aria-invalid={errors.date ? true : undefined}
            aria-describedby={errors.date ? 'savings-entry-date-error' : undefined}
          />
          <FieldError id="savings-entry-date-error" message={errors.date} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="savings-entry-note">Ghi chú</Label>
          <Input
            id="savings-entry-note"
            value={note}
            maxLength={200}
            onChange={(event) => {
              setNote(event.target.value);
            }}
            placeholder={
              isContribution ? 'Ví dụ: trích lương tháng này' : 'Ví dụ: dùng cho việc gấp'
            }
          />
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" className="sm:min-w-[150px]" disabled={submitting}>
            {submitting
              ? 'Đang lưu…'
              : contribution
                ? 'Lưu thay đổi'
                : isContribution
                  ? 'Xác nhận nạp'
                  : 'Xác nhận rút'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
