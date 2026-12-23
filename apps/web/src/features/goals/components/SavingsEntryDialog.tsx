import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowDownToLine, ArrowUpFromLine } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { SavingsContributionDto, SavingsDirection, SavingsGoalDto } from '@finmate/contracts';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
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
import { formatPercent } from '../format';
import { savingsEntryPreview } from '../goal-preview';
import {
  createContribution,
  fetchAccounts,
  goalKeys,
  invalidateGoalQueries,
  updateContribution,
  type ContributionResult,
} from '../goals-api';
import { Modal } from './Modal';

interface SavingsEntryDialogProps {
  goal: Pick<SavingsGoalDto, 'id' | 'name' | 'currentBalance' | 'targetAmount' | 'account'>;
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
  const formRef = useRef<HTMLFormElement>(null);

  // DESIGN_SYSTEM §6.2: after a failed submit, focus moves to the first invalid field.
  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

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
      nextErrors.account = isContribution
        ? 'Chọn tài khoản sẽ chuyển tiền vào quỹ.'
        : 'Chọn tài khoản nhận tiền.';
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

  const preview = savingsEntryPreview({
    target: goal.targetAmount,
    balance: goal.currentBalance,
    amount: digitsToMoneyInput(amountDigits),
    direction,
    previousAmount: contribution?.amount,
  });
  const otherAccountName =
    accounts.find((account) => account.id === accountId)?.name ??
    (originalAccount?.id === accountId ? originalAccount.name : 'tài khoản bạn chọn');

  return (
    <Modal title={title} description={goal.name} onClose={onClose}>
      <form
        ref={formRef}
        noValidate
        onSubmit={(event) => void handleSubmit(event)}
        className="space-y-4"
      >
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

        <FormField
          id="savings-entry-amount"
          label="Số tiền"
          required
          hint={
            isContribution
              ? 'Số tiền chuyển vào quỹ lần này, tính bằng đồng (VNĐ).'
              : 'Số tiền lấy ra khỏi quỹ, tối đa bằng số dư quỹ hiện tại.'
          }
          error={errors.amount}
        >
          {(field) => (
            <MoneyInput
              {...field}
              value={amountDigits}
              onValueChange={setAmountDigits}
              placeholder="1.000.000"
              autoFocus
            />
          )}
        </FormField>

        <FormField
          id="savings-entry-account"
          label={isContribution ? 'Từ tài khoản' : 'Về tài khoản'}
          required
          hint={
            isContribution
              ? 'Tài khoản bị trừ tiền; số dư của nó giảm đúng bằng số tiền nạp.'
              : 'Tài khoản nhận lại tiền rút từ quỹ.'
          }
          error={
            errors.account ??
            (accountsQuery.isError
              ? getApiErrorMessage(accountsQuery.error, 'Không thể tải danh sách tài khoản.')
              : undefined)
          }
        >
          {(field) => (
            <Select
              {...field}
              value={accountId}
              onChange={(event) => {
                setAccountId(event.target.value);
              }}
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
          )}
        </FormField>

        <FormField
          id="savings-entry-date"
          label="Ngày"
          hint="Ngày chuyển tiền; dùng để xếp lịch sử quỹ và tính tiến độ mục tiêu năm liên kết (nếu có)."
          error={errors.date}
        >
          {(field) => (
            <Input
              {...field}
              type="date"
              value={date}
              onChange={(event) => {
                setDate(event.target.value);
              }}
            />
          )}
        </FormField>

        <FormField
          id="savings-entry-note"
          label="Ghi chú"
          hint="Tuỳ chọn, hiện trong lịch sử nạp/rút của quỹ."
        >
          {(field) => (
            <Input
              {...field}
              value={note}
              maxLength={200}
              onChange={(event) => {
                setNote(event.target.value);
              }}
              placeholder={
                isContribution ? 'Ví dụ: trích lương tháng này' : 'Ví dụ: dùng cho việc gấp'
              }
            />
          )}
        </FormField>

        {preview ? (
          <AlertBanner tone="info" title="Xem trước">
            <p>
              {isContribution ? 'Sau khi nạp' : 'Sau khi rút'}, quỹ có{' '}
              <span className="font-semibold">{formatVndMoney(preview.balance)}</span> /{' '}
              {formatVndMoney(goal.targetAmount)} ({formatPercent(preview.progress)})
              {isPositiveMoney(preview.remaining)
                ? `, còn thiếu ${formatVndMoney(preview.remaining)}.`
                : ' — đủ mục tiêu!'}
            </p>
            <p className="mt-1">
              {isContribution
                ? `Tiền chuyển từ ${otherAccountName} sang tài khoản tiết kiệm “${goal.account.name}” của quỹ. Đây không phải chi tiêu nên ngân sách tháng không bị trừ.`
                : `Tiền chuyển từ tài khoản tiết kiệm “${goal.account.name}” về ${otherAccountName}. Đây không phải thu nhập.`}
            </p>
          </AlertBanner>
        ) : null}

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
