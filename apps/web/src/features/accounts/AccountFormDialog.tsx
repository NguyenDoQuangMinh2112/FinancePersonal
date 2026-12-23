import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, LoaderCircle, Save } from 'lucide-react';
import {
  ACCOUNT_TYPES,
  type AccountDto,
  type AccountType,
  type UpdateAccountInput,
} from '@finmate/contracts';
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
  moneyToWholeDigits,
} from '@/features/transactions/format';
import { getApiErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { ACCOUNT_COLOR_SWATCHES } from './account-meta';
import { createAccount, invalidateAccountQueries, updateAccount } from './accounts-api';

interface AccountFormDialogProps {
  /** `null` creates a new account. */
  account: AccountDto | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}

interface FormErrors {
  name?: string;
  notes?: string;
}

/**
 * Add/Edit account dialog (DESIGN_SYSTEM §9.5). Edits send only the fields the
 * user changed, so untouched values (e.g. an opening balance with cents) are
 * never rewritten from the whole-VND input.
 */
export function AccountFormDialog({ account, onClose, onSaved }: AccountFormDialogProps) {
  const queryClient = useQueryClient();
  const initialDigits = account ? moneyToWholeDigits(account.openingBalance) : '';
  const [name, setName] = useState(account?.name ?? '');
  const [type, setType] = useState<AccountType>(account?.type ?? 'BANK');
  const [openingDigits, setOpeningDigits] = useState(initialDigits);
  const [color, setColor] = useState<string | null>(account?.color ?? null);
  const [notes, setNotes] = useState(account?.notes ?? '');
  const [errors, setErrors] = useState<FormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () => {
      const trimmedNotes = notes.trim() || null;
      const openingBalance = digitsToMoneyInput(openingDigits) || '0';
      if (!account) {
        return createAccount({
          name: name.trim(),
          type,
          openingBalance,
          color,
          notes: trimmedNotes,
        });
      }
      const patch: UpdateAccountInput = {};
      if (name.trim() !== account.name) patch.name = name.trim();
      if (openingDigits !== initialDigits) patch.openingBalance = openingBalance;
      if (color !== account.color) patch.color = color;
      if (trimmedNotes !== account.notes) patch.notes = trimmedNotes;
      return updateAccount(account.id, patch);
    },
    onSuccess: () => {
      invalidateAccountQueries(queryClient);
      onSaved(account ? 'Đã cập nhật tài khoản.' : 'Đã thêm tài khoản.');
    },
    onError: (error) => {
      setServerError(getApiErrorMessage(error, 'Không thể lưu tài khoản. Vui lòng thử lại.'));
    },
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (mutation.isPending) return;
    const nextErrors: FormErrors = {};
    const trimmedName = name.trim();
    if (!trimmedName) nextErrors.name = 'Vui lòng nhập tên tài khoản.';
    else if (trimmedName.length > 80) nextErrors.name = 'Tên tài khoản tối đa 80 ký tự.';
    if (notes.length > 2000) nextErrors.notes = 'Ghi chú tối đa 2000 ký tự.';
    setErrors(nextErrors);
    setServerError(null);
    if (Object.keys(nextErrors).length === 0) mutation.mutate();
  };

  const busy = mutation.isPending;

  return (
    <Modal
      title={account ? 'Sửa tài khoản' : 'Thêm tài khoản'}
      description="Tài khoản là nơi giữ tiền: tiền mặt, ngân hàng, ví điện tử hoặc tiết kiệm."
      onClose={onClose}
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        {serverError ? (
          <AlertBanner tone="danger" role="alert">
            {serverError}
          </AlertBanner>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="account-name">
            Tên tài khoản{' '}
            <span aria-hidden="true" className="text-danger">
              *
            </span>
          </Label>
          <Input
            id="account-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ví dụ: Vietcombank"
            maxLength={80}
            autoFocus
            disabled={busy}
            aria-required="true"
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? 'account-name-error' : undefined}
          />
          <FieldError id="account-name-error" message={errors.name} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="account-type">Loại tài khoản</Label>
            <Select
              id="account-type"
              value={type}
              onChange={(event) => setType(event.target.value as AccountType)}
              disabled={busy || account !== null}
              aria-describedby={account ? 'account-type-helper' : undefined}
            >
              {ACCOUNT_TYPES.map((value) => (
                <option key={value} value={value}>
                  {ACCOUNT_TYPE_LABELS[value] ?? value}
                </option>
              ))}
            </Select>
            {account ? (
              <p id="account-type-helper" className="text-xs leading-4 text-text-tertiary">
                Không thể đổi loại tài khoản sau khi tạo.
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="account-opening-balance">Số dư ban đầu</Label>
            <MoneyInput
              id="account-opening-balance"
              value={openingDigits}
              onValueChange={setOpeningDigits}
              placeholder="0"
              disabled={busy}
              aria-describedby="account-opening-balance-helper"
            />
            <p id="account-opening-balance-helper" className="text-xs leading-4 text-text-tertiary">
              Số dư ban đầu là vốn chủ sở hữu ban đầu, không phải thu nhập.
            </p>
          </div>
        </div>

        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium leading-5 text-navy-950">Màu nhận diện</legend>
          <div className="flex flex-wrap items-center gap-2">
            {[{ value: null, label: 'Không màu' }, ...ACCOUNT_COLOR_SWATCHES].map((swatch) => {
              const selected =
                (color?.toUpperCase() ?? null) === (swatch.value?.toUpperCase() ?? null);
              return (
                <label
                  key={swatch.value ?? 'none'}
                  title={swatch.label}
                  className={cn(
                    'flex size-9 cursor-pointer items-center justify-center rounded-full border-2 transition-shadow has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-[rgba(79,125,243,0.35)]',
                    selected ? 'border-navy-950' : 'border-transparent',
                  )}
                >
                  <input
                    type="radio"
                    name="account-color"
                    className="sr-only"
                    aria-label={swatch.label}
                    checked={selected}
                    disabled={busy}
                    onChange={() => setColor(swatch.value)}
                  />
                  <span
                    aria-hidden="true"
                    className={cn(
                      'flex size-7 items-center justify-center rounded-full border border-border',
                      !swatch.value && 'bg-surface-subtle',
                    )}
                    style={swatch.value ? { backgroundColor: swatch.value } : undefined}
                  >
                    {selected ? (
                      <Check
                        className={cn('size-4', swatch.value ? 'text-white' : 'text-navy-950')}
                      />
                    ) : null}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="space-y-1.5">
          <Label htmlFor="account-notes">Ghi chú</Label>
          <textarea
            id="account-notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            rows={3}
            maxLength={2000}
            disabled={busy}
            placeholder="Ghi chú cho tài khoản (không bắt buộc)"
            aria-invalid={errors.notes ? true : undefined}
            aria-describedby={errors.notes ? 'account-notes-error' : undefined}
            className="flex min-h-[76px] w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-text-primary placeholder:text-text-tertiary focus-visible:border-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[rgba(79,125,243,0.22)] aria-invalid:border-danger"
          />
          <FieldError id="account-notes-error" message={errors.notes} />
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            Hủy
          </Button>
          <Button type="submit" disabled={busy} className="sm:min-w-[150px]">
            {busy ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="size-4" aria-hidden="true" />
            )}
            {busy ? 'Đang lưu…' : 'Lưu tài khoản'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
