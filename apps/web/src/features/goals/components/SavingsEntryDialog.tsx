import { tr } from '@/lib/i18n';
import { useEffect, useRef, useState, type FormEvent } from 'react';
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
import { Modal, ModalActions } from './Modal';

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
 * accounts and the fund's savings account, never income or expense.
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

    if (!isPositiveMoney(amount)) nextErrors.amount = tr('Nhập số tiền lớn hơn 0đ.');
    if (!isValidDateKey(date)) nextErrors.date = tr('Chọn ngày hợp lệ.');
    if (!accountId) {
      nextErrors.account = isContribution
        ? tr('Chọn tài khoản sẽ chuyển tiền vào quỹ.')
        : tr('Chọn tài khoản nhận tiền.');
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
      setSubmitError(
        getApiErrorMessage(error, tr('Không thể lưu giao dịch quỹ. Vui lòng thử lại.')),
      );
      setSubmitting(false);
    }
  };

  const title = contribution
    ? isContribution
      ? tr('Sửa khoản nạp')
      : tr('Sửa khoản rút')
    : isContribution
      ? tr('Nạp tiền vào quỹ')
      : tr('Rút tiền từ quỹ');

  const preview = savingsEntryPreview({
    target: goal.targetAmount,
    balance: goal.currentBalance,
    amount: digitsToMoneyInput(amountDigits),
    direction,
    previousAmount: contribution?.amount,
  });
  const otherAccountName =
    accounts.find((account) => account.id === accountId)?.name ??
    (originalAccount?.id === accountId ? originalAccount.name : tr('tài khoản bạn chọn'));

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

        <div className="rounded-inner bg-surface-subtle px-3 py-2.5 text-[12px] leading-5 text-text-secondary">
          <p className="text-[13px] font-semibold text-navy-950 tabular-nums">
            {tr('Số dư quỹ hiện tại: {0}', formatVndMoney(goal.currentBalance))}
          </p>
          <p>
            {tr(
              'Thao tác này chuyển tiền bằng lệnh chuyển khoản. Nó không được tính là thu nhập hay chi tiêu.',
            )}
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="savings-entry-amount"
            label={tr('Số tiền')}
            required
            hint={
              isContribution
                ? tr('Số tiền chuyển vào quỹ lần này, tính bằng đồng (VNĐ).')
                : tr('Số tiền lấy ra khỏi quỹ, tối đa bằng số dư quỹ hiện tại.')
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
            id="savings-entry-date"
            label={tr('Ngày')}
            hint={tr(
              'Ngày chuyển tiền; dùng để xếp lịch sử quỹ và tính tiến độ mục tiêu năm liên kết (nếu có).',
            )}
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
        </div>

        <FormField
          id="savings-entry-account"
          label={isContribution ? tr('Từ tài khoản') : tr('Về tài khoản')}
          required
          hint={
            isContribution
              ? tr('Tài khoản bị trừ tiền; số dư của nó giảm đúng bằng số tiền nạp.')
              : tr('Tài khoản nhận lại tiền rút từ quỹ.')
          }
          error={
            errors.account ??
            (accountsQuery.isError
              ? getApiErrorMessage(accountsQuery.error, tr('Không thể tải danh sách tài khoản.'))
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
                {accountsQuery.isLoading ? tr('Đang tải tài khoản…') : tr('Chọn tài khoản')}
              </option>
              {originalAccount &&
              accountsQuery.data &&
              !accounts.some((account) => account.id === originalAccount.id) ? (
                <option value={originalAccount.id}>
                  {tr('{0} (đã lưu trữ)', originalAccount.name)}
                </option>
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
          id="savings-entry-note"
          label={tr('Ghi chú')}
          hint={tr('Tuỳ chọn, hiện trong lịch sử nạp/rút của quỹ.')}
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
                isContribution ? tr('Ví dụ: trích lương tháng này') : tr('Ví dụ: dùng cho việc gấp')
              }
            />
          )}
        </FormField>

        {preview ? (
          <AlertBanner tone="info" title={tr('Xem trước')}>
            <p>
              {tr('{0}, quỹ có ', isContribution ? tr('Sau khi nạp') : tr('Sau khi rút'))}
              <span className="font-semibold">{formatVndMoney(preview.balance)}</span> /{' '}
              {formatVndMoney(goal.targetAmount)} ({formatPercent(preview.progress)})
              {isPositiveMoney(preview.remaining)
                ? tr(', còn thiếu {0}.', formatVndMoney(preview.remaining))
                : tr(', đủ mục tiêu!')}
            </p>
            <p className="mt-1">
              {isContribution
                ? tr(
                    'Tiền chuyển từ {0} sang tài khoản tiết kiệm “{1}” của quỹ. Đây không phải chi tiêu nên ngân sách tháng không bị trừ.',
                    otherAccountName,
                    goal.account.name,
                  )
                : tr(
                    'Tiền chuyển từ tài khoản tiết kiệm “{0}” về {1}. Đây không phải thu nhập.',
                    goal.account.name,
                    otherAccountName,
                  )}
            </p>
          </AlertBanner>
        ) : null}

        <ModalActions>
          <Button type="button" variant="secondary" onClick={onClose}>
            {tr('Huỷ')}
          </Button>
          <Button type="submit" className="sm:min-w-[150px]" disabled={submitting}>
            {submitting
              ? tr('Đang lưu…')
              : contribution
                ? tr('Lưu thay đổi')
                : isContribution
                  ? tr('Xác nhận nạp')
                  : tr('Xác nhận rút')}
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
