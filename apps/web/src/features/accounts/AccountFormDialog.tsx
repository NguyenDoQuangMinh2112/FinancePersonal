import { tr } from '@/lib/i18n';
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

  const openingBalance = digitsToMoneyInput(openingDigits) || '0';
  // A new opening balance shifts the current balance by the same difference.
  const balancePreview =
    account && openingDigits !== initialDigits
      ? balanceAfter(account.balance, 1, openingBalance, account.openingBalance)
      : null;

  const mutation = useMutation({
    mutationFn: () => {
      const trimmedNotes = notes.trim() || null;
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
      onSaved(account ? tr('Đã cập nhật tài khoản.') : tr('Đã thêm tài khoản.'));
    },
    onError: (error) => {
      setServerError(getApiErrorMessage(error, tr('Không thể lưu tài khoản. Vui lòng thử lại.')));
    },
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (mutation.isPending) return;
    const nextErrors: FormErrors = {};
    const trimmedName = name.trim();
    if (!trimmedName) nextErrors.name = tr('Vui lòng nhập tên tài khoản.');
    else if (trimmedName.length > 80) nextErrors.name = tr('Tên tài khoản tối đa 80 ký tự.');
    if (notes.length > 2000) nextErrors.notes = tr('Ghi chú tối đa 2000 ký tự.');
    setErrors(nextErrors);
    setServerError(null);
    const firstInvalid = nextErrors.name
      ? 'account-name'
      : nextErrors.notes
        ? 'account-notes'
        : null;
    if (firstInvalid) document.getElementById(firstInvalid)?.focus();
    else mutation.mutate();
  };

  const busy = mutation.isPending;
  const savedColor = account?.color;
  const swatches = [
    { value: null, label: tr('Không màu') },
    ...ACCOUNT_COLOR_SWATCHES,
    // An older palette colour stays selectable, otherwise no swatch would show as chosen.
    ...(savedColor &&
    !ACCOUNT_COLOR_SWATCHES.some(({ value }) => value === savedColor.toUpperCase())
      ? [{ value: savedColor, label: tr('Màu đang dùng') }]
      : []),
  ];

  return (
    <Modal
      title={account ? tr('Sửa tài khoản') : tr('Thêm tài khoản')}
      description={tr('Tài khoản là nơi giữ tiền: tiền mặt, ngân hàng, ví điện tử hoặc tiết kiệm.')}
      onClose={onClose}
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        {serverError ? (
          <AlertBanner tone="danger" role="alert">
            {serverError}
          </AlertBanner>
        ) : null}

        <FormField
          id="account-name"
          label={tr('Tên tài khoản')}
          required
          hint={tr('Tên hiện trong danh sách và khi bạn chọn tài khoản lúc ghi giao dịch.')}
          error={errors.name}
        >
          {(field) => (
            <Input
              {...field}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={tr('Ví dụ: Vietcombank, Ví MoMo')}
              maxLength={80}
              autoFocus
              disabled={busy}
            />
          )}
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="account-type"
            label={tr('Loại tài khoản')}
            hint={
              account
                ? tr('Không thể đổi loại tài khoản sau khi tạo.')
                : tr('Không đổi được sau khi tạo. Loại Tiết kiệm không tính vào Tiền khả dụng.')
            }
            info={tr(
              'Tiền mặt: tiền trong ví. Ngân hàng: tài khoản thanh toán, thẻ ghi nợ. Ví điện tử: MoMo, ZaloPay… Tiết kiệm: sổ hoặc tài khoản tiết kiệm.',
            )}
          >
            {(field) => (
              <Select
                {...field}
                value={type}
                onChange={(event) => setType(event.target.value as AccountType)}
                disabled={busy || account !== null}
              >
                {ACCOUNT_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {ACCOUNT_TYPE_LABELS[value] ?? value}
                  </option>
                ))}
              </Select>
            )}
          </FormField>

          <FormField
            id="account-opening-balance"
            label={tr('Số dư ban đầu')}
            hint={tr('Số dư ban đầu là vốn chủ sở hữu ban đầu, không phải thu nhập.')}
            info={tr(
              'Là số tiền đang có trong tài khoản khi bạn bắt đầu theo dõi, ví dụ số dư trên app ngân hàng hôm nay. Số dư hiện tại = số này + thu nhập + hoàn tiền − chi tiêu, cộng/trừ chuyển khoản.',
            )}
          >
            {(field) => (
              <MoneyInput
                {...field}
                value={openingDigits}
                onValueChange={setOpeningDigits}
                placeholder="5.000.000"
                disabled={busy}
              />
            )}
          </FormField>
        </div>

        <fieldset className="space-y-1.5" aria-describedby="account-color-hint">
          <legend className="text-sm font-medium leading-5 text-navy-950">
            {tr('Màu nhận diện')}
          </legend>
          <div className="flex flex-wrap items-center gap-2">
            {swatches.map((swatch) => {
              const selected =
                (color?.toUpperCase() ?? null) === (swatch.value?.toUpperCase() ?? null);
              return (
                <label
                  key={swatch.value ?? 'none'}
                  title={swatch.label}
                  className={cn(
                    'flex size-11 cursor-pointer items-center justify-center rounded-full border-2 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary lg:size-9',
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
          <p id="account-color-hint" className="text-xs leading-[18px] text-text-secondary">
            {tr('Tô màu biểu tượng để dễ phân biệt các tài khoản; không ảnh hưởng số liệu.')}
          </p>
        </fieldset>

        <FormField
          id="account-notes"
          label={tr('Ghi chú (tuỳ chọn)')}
          hint={tr('Ghi nhớ mục đích dùng tài khoản này.')}
          error={errors.notes}
        >
          {(field) => (
            <textarea
              {...field}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={3}
              maxLength={2000}
              disabled={busy}
              placeholder={tr('Ví dụ: Tài khoản nhận lương hằng tháng')}
              className="flex min-h-[76px] w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-text-primary placeholder:text-text-tertiary focus-visible:border-primary aria-invalid:border-danger"
            />
          )}
        </FormField>

        {balancePreview && account ? (
          <AlertBanner tone="info" title={tr('Sau khi lưu')}>
            {tr('Số dư hiện tại của {0} sẽ là ', account.name)}
            <span className="font-semibold">{formatVndMoney(balancePreview)}</span>
            {tr(
              ' (hiện có {0}), vì mọi giao dịch được tính tiếp từ số dư ban đầu mới.',
              formatVndMoney(account.balance),
            )}
          </AlertBanner>
        ) : null}

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            {tr('Hủy')}
          </Button>
          <Button type="submit" disabled={busy} className="sm:min-w-[150px]">
            {busy ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="size-4" aria-hidden="true" />
            )}
            {busy ? tr('Đang lưu…') : tr('Lưu tài khoản')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
