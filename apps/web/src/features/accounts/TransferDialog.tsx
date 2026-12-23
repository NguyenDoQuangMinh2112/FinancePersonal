import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, LoaderCircle, Save, Trash2 } from 'lucide-react';
import type { UpdateTransferInput } from '@finmate/contracts';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import { FieldError } from '@/features/goals/components/FieldError';
import { Modal } from '@/features/goals/components/Modal';
import {
  ACCOUNT_TYPE_LABELS,
  digitsToMoneyInput,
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

interface FormErrors {
  from?: string;
  to?: string;
  amount?: string;
  date?: string;
  description?: string;
}

/**
 * Transfer dialog (DESIGN_SYSTEM §9.5): direct submit, no client-side balance
 * maths. Edits send only changed fields, so a description the activity feed
 * filled in for display is never written back.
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

  const finish = (message: string) => {
    invalidateAccountQueries(queryClient);
    onDone(message);
  };
  const showError = (error: unknown) => {
    setServerError(getApiErrorMessage(error, 'Không thể lưu chuyển khoản. Vui lòng thử lại.'));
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
    onSuccess: () => finish(transfer ? 'Đã cập nhật chuyển khoản.' : 'Đã chuyển khoản.'),
    onError: showError,
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteTransfer(id),
    onSuccess: () => finish('Đã xoá chuyển khoản.'),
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
    if (!fromId) nextErrors.from = 'Chọn tài khoản nguồn.';
    if (!toId) nextErrors.to = 'Chọn tài khoản đích.';
    else if (toId === fromId) nextErrors.to = 'Tài khoản nguồn và tài khoản đích phải khác nhau.';
    if (!amountDigits || /^0+$/.test(amountDigits)) nextErrors.amount = 'Nhập số tiền lớn hơn 0đ.';
    if (!isValidDateKey(date)) nextErrors.date = 'Chọn ngày chuyển hợp lệ.';
    if (description.trim().length > 200) nextErrors.description = 'Mô tả tối đa 200 ký tự.';
    setErrors(nextErrors);
    setServerError(null);
    if (Object.keys(nextErrors).length === 0) save.mutate();
  };

  const accountOptions = accounts.map((account) => (
    <option key={account.id} value={account.id}>
      {account.name} · {ACCOUNT_TYPE_LABELS[account.type] ?? account.type}
      {account.isArchived ? ' (đã lưu trữ)' : ''}
    </option>
  ));

  return (
    <Modal
      title={transfer ? 'Sửa chuyển khoản' : 'Chuyển khoản'}
      description="Chuyển khoản chỉ di chuyển tiền giữa các tài khoản, không tính là thu nhập hay chi tiêu."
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
            {getApiErrorMessage(accountsQuery.error, 'Không thể tải danh sách tài khoản.')}
          </AlertBanner>
        ) : null}
        {notEnoughAccounts ? (
          <AlertBanner tone="warning">
            Cần ít nhất hai tài khoản đang hoạt động để chuyển khoản.
          </AlertBanner>
        ) : null}

        <div className="grid items-start gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <div className="space-y-1.5">
            <Label htmlFor="transfer-from">Từ tài khoản</Label>
            <Select
              id="transfer-from"
              value={fromId}
              onChange={(event) => setFromId(event.target.value)}
              disabled={busy}
              aria-invalid={errors.from ? true : undefined}
              aria-describedby={errors.from ? 'transfer-from-error' : undefined}
            >
              <option value="">Chọn tài khoản</option>
              {accountOptions}
            </Select>
            <FieldError id="transfer-from-error" message={errors.from} />
          </div>
          <ArrowRight
            className="mx-auto hidden size-5 text-text-tertiary sm:mt-9 sm:block"
            aria-hidden="true"
          />
          <div className="space-y-1.5">
            <Label htmlFor="transfer-to">Đến tài khoản</Label>
            <Select
              id="transfer-to"
              value={toId}
              onChange={(event) => setToId(event.target.value)}
              disabled={busy}
              aria-invalid={errors.to ? true : undefined}
              aria-describedby={errors.to ? 'transfer-to-error' : undefined}
            >
              <option value="">Chọn tài khoản</option>
              {accountOptions}
            </Select>
            <FieldError id="transfer-to-error" message={errors.to} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="transfer-amount">Số tiền</Label>
            <MoneyInput
              id="transfer-amount"
              value={amountDigits}
              onValueChange={setAmountDigits}
              placeholder="0"
              disabled={busy}
              aria-required="true"
              aria-invalid={errors.amount ? true : undefined}
              aria-describedby={errors.amount ? 'transfer-amount-error' : undefined}
            />
            <FieldError id="transfer-amount-error" message={errors.amount} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="transfer-date">Ngày chuyển</Label>
            <Input
              id="transfer-date"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              disabled={busy}
              aria-invalid={errors.date ? true : undefined}
              aria-describedby={errors.date ? 'transfer-date-error' : undefined}
            />
            <FieldError id="transfer-date-error" message={errors.date} />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="transfer-description">Mô tả</Label>
          <Input
            id="transfer-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Ví dụ: Rút tiền mặt"
            maxLength={200}
            disabled={busy}
            aria-invalid={errors.description ? true : undefined}
            aria-describedby={errors.description ? 'transfer-description-error' : undefined}
          />
          <FieldError id="transfer-description-error" message={errors.description} />
        </div>

        {confirmingDelete && transfer ? (
          <div
            role="alertdialog"
            aria-labelledby="transfer-delete-heading"
            className="rounded-inner border border-danger/25 bg-danger-bg p-3.5"
          >
            <p id="transfer-delete-heading" className="text-sm font-semibold text-navy-950">
              Xoá chuyển khoản này?
            </p>
            <p className="mt-1 text-[12.5px] leading-5 text-text-secondary">
              Số dư của hai tài khoản sẽ được tính lại. Thao tác này không thể hoàn tác.
            </p>
            <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setConfirmingDelete(false)}
                disabled={busy}
              >
                Giữ lại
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
                Xoá chuyển khoản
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
              Xoá
            </Button>
          ) : null}
          <div className="flex flex-col-reverse gap-2 sm:ml-auto sm:flex-row">
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
              Hủy
            </Button>
            <Button type="submit" disabled={busy || notEnoughAccounts} className="sm:min-w-[150px]">
              {save.isPending ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="size-4" aria-hidden="true" />
              )}
              {transfer ? 'Lưu thay đổi' : 'Chuyển tiền'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
