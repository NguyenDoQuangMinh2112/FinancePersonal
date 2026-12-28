import { tr } from '@/lib/i18n';
import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, LoaderCircle, Save, Trash2 } from 'lucide-react';
import type { UpdateTransferInput } from '@finmate/contracts';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import { Modal } from '@/features/goals/components/Modal';
import { balanceAfter } from '@/features/transactions/balance-preview';
import {
  ACCOUNT_TYPE_LABELS,
  digitsToMoneyInput,
  formatVndMoney,
  isPositiveMoney,
  isValidDateKey,
  moneyToWholeDigits,
  todayDateKey,
} from '@/features/transactions/format';
import { getApiErrorMessage } from '@/lib/api-client';
import {
  accountKeys,
  createTransfer,
  deleteTransfer,
  fetchAccounts,
  invalidateAccountQueries,
  updateTransfer,
} from './accounts-api';

/** An existing general transfer, as reconstructed from an account activity row. */
export interface TransferDraft {
  id: string;
  fromAccountId: string;
  toAccountId: string;
  amount: string;
  transferDate: string;
  description: string | null;
}

interface TransferDialogProps {
  /** Present when editing; omitted when creating a new transfer. */
  transfer?: TransferDraft;
  defaultFromAccountId?: string;
  onClose: () => void;
  onDone: (message: string) => void;
}

type FieldName = 'from' | 'to' | 'amount' | 'date' | 'description';
type FormErrors = Partial<Record<FieldName, string>>;

/** Control ids in on-screen order; the first invalid one takes focus on submit. */
const FIELD_IDS: Record<FieldName, string> = {
  from: 'transfer-from',
  to: 'transfer-to',
  amount: 'transfer-amount',
  date: 'transfer-date',
  description: 'transfer-description',
};

/**
 * Transfer dialog (DESIGN_SYSTEM §9.5): direct submit and no client-side balance
 * warnings; a new transfer only shows an informational balance preview. Edits send
 * only changed fields, so a description the activity feed filled in for display is
 * never written back.
 */
export function TransferDialog({
  transfer,
  defaultFromAccountId,
  onClose,
  onDone,
}: TransferDialogProps) {
  const queryClient = useQueryClient();
  const accountsQuery = useQuery({ queryKey: accountKeys.list, queryFn: fetchAccounts });
  const initialAmountDigits = transfer ? moneyToWholeDigits(transfer.amount) : '';
  const initialDescription = transfer?.description?.trim() ?? '';
  const [fromId, setFromId] = useState(transfer?.fromAccountId ?? defaultFromAccountId ?? '');
  const [toId, setToId] = useState(transfer?.toAccountId ?? '');
  const [amountDigits, setAmountDigits] = useState(initialAmountDigits);
  const [date, setDate] = useState(transfer?.transferDate ?? todayDateKey());
  const [description, setDescription] = useState(initialDescription);
  const [errors, setErrors] = useState<FormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  // Archived accounts stay selectable only when the edited transfer already uses them.
  const accounts = (accountsQuery.data?.data ?? []).filter(
    (account) =>
      !account.isArchived ||
      account.id === transfer?.fromAccountId ||
      account.id === transfer?.toAccountId,
  );
  const activeCount = accounts.filter((account) => !account.isArchived).length;
  const notEnoughAccounts = accountsQuery.isSuccess && !transfer && activeCount < 2;

  // New transfers only: an edit can also move money back into the previously chosen accounts.
  const fromAccount = accounts.find((account) => account.id === fromId);
  const toAccount = accounts.find((account) => account.id === toId);
  const amountMoney = digitsToMoneyInput(amountDigits);
  const preview =
    !transfer && fromAccount && toAccount && fromId !== toId && isPositiveMoney(amountMoney)
      ? [
          { account: fromAccount, after: balanceAfter(fromAccount.balance, -1, amountMoney) },
          { account: toAccount, after: balanceAfter(toAccount.balance, 1, amountMoney) },
        ]
      : null;

  const finish = (message: string) => {
    invalidateAccountQueries(queryClient);
    onDone(message);
  };
  const showError = (error: unknown) => {
    setServerError(getApiErrorMessage(error, tr('Không thể lưu chuyển khoản. Vui lòng thử lại.')));
  };

  const save = useMutation({
    mutationFn: () => {
      const trimmed = description.trim();
      if (!transfer) {
        return createTransfer({
          fromAccountId: fromId,
          toAccountId: toId,
          amount: digitsToMoneyInput(amountDigits),
          transferDate: date,
          description: trimmed || null,
        });
      }
      const patch: UpdateTransferInput = {};
      if (fromId !== transfer.fromAccountId) patch.fromAccountId = fromId;
      if (toId !== transfer.toAccountId) patch.toAccountId = toId;
      if (amountDigits !== initialAmountDigits) patch.amount = digitsToMoneyInput(amountDigits);
      if (date !== transfer.transferDate) patch.transferDate = date;
      if (trimmed !== initialDescription) patch.description = trimmed || null;
      return updateTransfer(transfer.id, patch);
    },
    onSuccess: () => finish(transfer ? tr('Đã cập nhật chuyển khoản.') : tr('Đã chuyển khoản.')),
    onError: showError,
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteTransfer(id),
    onSuccess: () => finish(tr('Đã xoá chuyển khoản.')),
    onError: (error) => {
      setConfirmingDelete(false);
      showError(error);
    },
  });

  const busy = save.isPending || remove.isPending;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const nextErrors: FormErrors = {};
    if (!fromId) nextErrors.from = tr('Chọn tài khoản nguồn.');
    if (!toId) nextErrors.to = tr('Chọn tài khoản đích.');
    else if (toId === fromId)
      nextErrors.to = tr('Tài khoản nguồn và tài khoản đích phải khác nhau.');
    if (!amountDigits || /^0+$/.test(amountDigits))
      nextErrors.amount = tr('Nhập số tiền lớn hơn 0đ.');
    if (!isValidDateKey(date)) nextErrors.date = tr('Chọn ngày chuyển hợp lệ.');
    if (description.trim().length > 200) nextErrors.description = tr('Mô tả tối đa 200 ký tự.');
    setErrors(nextErrors);
    setServerError(null);
    const firstInvalid = (Object.keys(FIELD_IDS) as FieldName[]).find((field) => nextErrors[field]);
    if (firstInvalid) document.getElementById(FIELD_IDS[firstInvalid])?.focus();
    else save.mutate();
  };

  const accountOptions = accounts.map((account) => (
    <option key={account.id} value={account.id}>
      {account.name} · {ACCOUNT_TYPE_LABELS[account.type] ?? account.type}
      {account.isArchived ? tr(' (đã lưu trữ)') : ''}
    </option>
  ));

  return (
    <Modal
      title={transfer ? tr('Sửa chuyển khoản') : tr('Chuyển khoản')}
      description={tr(
        'Chuyển khoản chỉ di chuyển tiền giữa các tài khoản, không tính là thu nhập hay chi tiêu.',
      )}
      onClose={onClose}
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        {serverError ? (
          <AlertBanner tone="danger" role="alert">
            {serverError}
          </AlertBanner>
        ) : null}
        {accountsQuery.isError ? (
          <AlertBanner tone="danger" role="alert">
            {getApiErrorMessage(accountsQuery.error, tr('Không thể tải danh sách tài khoản.'))}
          </AlertBanner>
        ) : null}
        {notEnoughAccounts ? (
          <AlertBanner tone="warning">
            {tr('Cần ít nhất hai tài khoản đang hoạt động để chuyển khoản.')}
          </AlertBanner>
        ) : null}

        <div className="grid items-start gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <FormField
            id={FIELD_IDS.from}
            label={tr('Từ tài khoản')}
            required
            hint={tr('Tài khoản bị trừ tiền.')}
            error={errors.from}
          >
            {(field) => (
              <Select
                {...field}
                value={fromId}
                onChange={(event) => setFromId(event.target.value)}
                disabled={busy}
              >
                <option value="">{tr('Chọn tài khoản')}</option>
                {accountOptions}
              </Select>
            )}
          </FormField>
          <ArrowRight
            className="mx-auto hidden size-5 text-text-tertiary sm:mt-9 sm:block"
            aria-hidden="true"
          />
          <FormField
            id={FIELD_IDS.to}
            label={tr('Đến tài khoản')}
            required
            hint={tr('Tài khoản được cộng tiền.')}
            error={errors.to}
          >
            {(field) => (
              <Select
                {...field}
                value={toId}
                onChange={(event) => setToId(event.target.value)}
                disabled={busy}
              >
                <option value="">{tr('Chọn tài khoản')}</option>
                {accountOptions}
              </Select>
            )}
          </FormField>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id={FIELD_IDS.amount}
            label={tr('Số tiền')}
            required
            hint={tr('Phí chuyển (nếu có) hãy ghi thành một khoản chi riêng.')}
            error={errors.amount}
          >
            {(field) => (
              <MoneyInput
                {...field}
                value={amountDigits}
                onValueChange={setAmountDigits}
                placeholder="1.000.000"
                disabled={busy}
              />
            )}
          </FormField>
          <FormField
            id={FIELD_IDS.date}
            label={tr('Ngày chuyển')}
            required
            hint={tr('Dùng để xếp khoản chuyển trong lịch sử của hai tài khoản.')}
            error={errors.date}
          >
            {(field) => (
              <Input
                {...field}
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                disabled={busy}
              />
            )}
          </FormField>
        </div>

        <FormField
          id={FIELD_IDS.description}
          label={tr('Mô tả (tuỳ chọn)')}
          hint={tr('Giúp bạn nhận ra khoản chuyển trong lịch sử tài khoản.')}
          error={errors.description}
        >
          {(field) => (
            <Input
              {...field}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder={tr('Ví dụ: Rút tiền mặt')}
              maxLength={200}
              disabled={busy}
            />
          )}
        </FormField>

        {preview ? (
          <AlertBanner tone="info" title={tr('Sau khi lưu')}>
            {preview.map(({ account, after }) => (
              <p key={account.id}>
                {tr('Số dư {0} sẽ là ', account.name)}
                <span className="font-semibold">{formatVndMoney(after)}</span>
                {tr(' (hiện có {0}).', formatVndMoney(account.balance))}
              </p>
            ))}
            <p>
              {tr('Tổng tài sản ròng giữ nguyên; báo cáo thu nhập và chi tiêu không thay đổi.')}
            </p>
          </AlertBanner>
        ) : null}

        {confirmingDelete && transfer ? (
          <div
            role="alertdialog"
            aria-labelledby="transfer-delete-heading"
            className="rounded-inner border border-danger/25 bg-danger-bg p-3.5"
          >
            <p id="transfer-delete-heading" className="text-sm font-semibold text-navy-950">
              {tr('Xoá chuyển khoản này?')}
            </p>
            <p className="mt-1 text-[12.5px] leading-5 text-text-secondary">
              {tr('Số dư của hai tài khoản sẽ được tính lại. Thao tác này không thể hoàn tác.')}
            </p>
            <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setConfirmingDelete(false)}
                disabled={busy}
              >
                {tr('Giữ lại')}
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => remove.mutate(transfer.id)}
                disabled={busy}
              >
                {remove.isPending ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Trash2 className="size-4" aria-hidden="true" />
                )}
                {tr('Xoá chuyển khoản')}
              </Button>
            </div>
          </div>
        ) : null}

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:items-center">
          {transfer && !confirmingDelete ? (
            <Button
              type="button"
              variant="ghost"
              className="text-danger-text hover:bg-danger-bg sm:mr-auto"
              onClick={() => setConfirmingDelete(true)}
              disabled={busy}
            >
              <Trash2 className="size-4" aria-hidden="true" />
              {tr('Xoá')}
            </Button>
          ) : null}
          <div className="flex flex-col-reverse gap-2 sm:ml-auto sm:flex-row">
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
              {tr('Hủy')}
            </Button>
            <Button type="submit" disabled={busy || notEnoughAccounts} className="sm:min-w-[150px]">
              {save.isPending ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="size-4" aria-hidden="true" />
              )}
              {transfer ? tr('Lưu thay đổi') : tr('Chuyển tiền')}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
