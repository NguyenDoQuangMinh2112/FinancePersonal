import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import { FieldError } from '@/features/goals/components/FieldError';
import { Modal } from '@/features/goals/components/Modal';
import { isValidDateKey, todayDateKey } from '@/features/calendar/date-utils';
import { apiRequest, getApiErrorMessage } from '@/lib/api-client';
import { USE_PREVIEW_STORES } from '@/lib/runtime-mode';
import type { ShoppingItem } from '../types';
import { usePurchaseOptions } from '../usePurchaseOptions';

export interface PurchaseDetails {
  actualPrice: number;
  purchasedAt: string;
  fundingAccount: string;
  expenseCategory: string;
}

export interface MarkPurchasedDialogProps {
  item: ShoppingItem;
  eventTitle?: string | null;
  onClose: () => void;
  onSubmit: (details: PurchaseDetails) => void | Promise<void>;
}

/**
 * Mark-purchased flow: requires actual price, purchase date, funding account
 * and expense category. In the API app the choices come from the user's own
 * accounts/categories; validation errors stay inline and server errors are
 * shown above the actions without losing the form values.
 */
export function MarkPurchasedDialog({
  item,
  eventTitle,
  onClose,
  onSubmit,
}: MarkPurchasedDialogProps) {
  const queryClient = useQueryClient();
  const {
    accounts,
    categories,
    isLoading: optionsLoading,
    error: optionsError,
  } = usePurchaseOptions();

  const [digits, setDigits] = useState('');
  const [purchasedAt, setPurchasedAt] = useState(todayDateKey());
  const [accountChoice, setAccountChoice] = useState('');
  const [categoryChoice, setCategoryChoice] = useState('');
  const [errors, setErrors] = useState<{
    price?: string;
    date?: string;
    account?: string;
    category?: string;
  }>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [creatingAccount, setCreatingAccount] = useState(false);

  // Default to the first server option until the user picks one; derived in
  // render so options arriving asynchronously need no syncing effect.
  const account = accountChoice || accounts[0]?.value || '';
  const category = categoryChoice || categories[0]?.value || '';

  const handleQuickCreateAccount = async () => {
    setCreatingAccount(true);
    setSubmitError(null);
    try {
      await apiRequest('/accounts', {
        method: 'POST',
        body: { name: 'Tiền mặt', type: 'CASH', openingBalance: '0' },
      });
      await queryClient.invalidateQueries({ queryKey: ['accounts'] });
    } catch (error) {
      setSubmitError(
        getApiErrorMessage(error, 'Không thể tạo tài khoản mặc định. Vui lòng thử lại.'),
      );
    } finally {
      setCreatingAccount(false);
    }
  };

  const handleSubmit = async (submitEvent: FormEvent<HTMLFormElement>) => {
    submitEvent.preventDefault();
    const nextErrors: typeof errors = {};
    const amount = Number(digits);
    if (!digits || !Number.isFinite(amount) || amount <= 0) {
      nextErrors.price = 'Nhập giá thực tế lớn hơn 0đ.';
    } else if (amount > 1_000_000_000_000) {
      nextErrors.price = 'Giá tối đa là 1.000.000.000.000đ.';
    }
    if (!isValidDateKey(purchasedAt)) {
      nextErrors.date = 'Chọn ngày mua hợp lệ.';
    }
    if (!account) nextErrors.account = 'Chọn tài khoản chi.';
    if (!category) nextErrors.category = 'Chọn danh mục chi.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        actualPrice: Math.round(amount),
        purchasedAt,
        fundingAccount: account,
        expenseCategory: category,
      });
    } catch (error) {
      setSubmitError(
        getApiErrorMessage(error, 'Không thể đánh dấu đã mua. Vui lòng thử lại.'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const optionsReady = !optionsLoading && accounts.length > 0 && categories.length > 0;
  const canQuickCreate =
    !USE_PREVIEW_STORES && !optionsLoading && !optionsError && accounts.length === 0;

  return (
    <Modal
      title="Đánh dấu đã mua"
      description={`Nhập giá thực tế cho “${item.name}”.`}
      onClose={onClose}
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-inner border border-border bg-surface-subtle px-3.5 py-3 text-[12px] leading-5 text-text-secondary">
          <p>
            Giá dự kiến:{' '}
            <span className="font-semibold text-navy-950 tabular-nums">
              {new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(
                item.estimatedPrice,
              )}
              đ
            </span>
          </p>
          <p className="mt-0.5">
            {USE_PREVIEW_STORES ? (
              <>
                Bản xem trước ghi nhận món đã mua nhưng chưa tạo giao dịch trong sổ. Khi nối API,
                thao tác này tạo đúng một khoản chi thực tế
                {eventTitle ? ` và thêm chi phí vào sự kiện “${eventTitle}”` : ''}.
              </>
            ) : (
              <>
                Thao tác này tạo đúng một khoản chi thực tế
                {eventTitle ? ` và thêm chi phí vào sự kiện “${eventTitle}”` : ''}.
              </>
            )}
          </p>
        </div>

        {optionsError ? (
          <AlertBanner tone="danger" title="Không thể tải danh sách tài khoản/danh mục">
            {optionsError}
          </AlertBanner>
        ) : null}

        {canQuickCreate ? (
          <AlertBanner tone="warning" title="Chưa có tài khoản chi">
            <p>
              Bạn cần một tài khoản hoạt động để ghi khoản chi. Tạo nhanh tài khoản “Tiền mặt” rồi
              tiếp tục, hoặc thêm tài khoản ở phần cài đặt tài khoản khi có sẵn.
            </p>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="mt-2"
              disabled={creatingAccount}
              onClick={() => {
                void handleQuickCreateAccount();
              }}
            >
              {creatingAccount ? 'Đang tạo…' : 'Tạo tài khoản Tiền mặt'}
            </Button>
          </AlertBanner>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="purchase-price">
              Giá thực tế{' '}
              <span aria-hidden="true" className="text-danger">
                *
              </span>
            </Label>
            <MoneyInput
              id="purchase-price"
              value={digits}
              onValueChange={setDigits}
              placeholder="7.900.000"
              autoFocus
              aria-required="true"
              aria-invalid={errors.price ? true : undefined}
              aria-describedby={errors.price ? 'purchase-price-error' : undefined}
            />
            <FieldError id="purchase-price-error" message={errors.price} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="purchase-date">Ngày mua</Label>
            <Input
              id="purchase-date"
              type="date"
              value={purchasedAt}
              onChange={(changeEvent) => {
                setPurchasedAt(changeEvent.target.value);
              }}
              aria-invalid={errors.date ? true : undefined}
              aria-describedby={errors.date ? 'purchase-date-error' : undefined}
            />
            <FieldError id="purchase-date-error" message={errors.date} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="purchase-account">Tài khoản chi</Label>
            <Select
              id="purchase-account"
              value={account}
              disabled={optionsLoading || accounts.length === 0}
              onChange={(changeEvent) => {
                setAccountChoice(changeEvent.target.value);
              }}
              aria-invalid={errors.account ? true : undefined}
              aria-describedby={errors.account ? 'purchase-account-error' : undefined}
            >
              {accounts.length === 0 ? <option value="">Đang tải…</option> : null}
              {accounts.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
            <FieldError id="purchase-account-error" message={errors.account} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="purchase-category">Danh mục chi</Label>
            <Select
              id="purchase-category"
              value={category}
              disabled={optionsLoading || categories.length === 0}
              onChange={(changeEvent) => {
                setCategoryChoice(changeEvent.target.value);
              }}
              aria-invalid={errors.category ? true : undefined}
              aria-describedby={errors.category ? 'purchase-category-error' : undefined}
            >
              {categories.length === 0 ? <option value="">Đang tải…</option> : null}
              {categories.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
            <FieldError id="purchase-category-error" message={errors.category} />
          </div>
        </div>

        {submitError ? (
          <AlertBanner tone="danger" role="alert">
            {submitError}
          </AlertBanner>
        ) : null}

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" disabled={submitting || !optionsReady}>
            <Check className="size-4" aria-hidden="true" />
            Xác nhận đã mua
          </Button>
        </div>
      </form>
    </Modal>
  );
}
