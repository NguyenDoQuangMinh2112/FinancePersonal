import { useState, type FormEvent } from 'react';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import { FieldError } from '@/features/goals/components/FieldError';
import { Modal } from '@/features/goals/components/Modal';
import { isValidDateKey, todayDateKey } from '@/features/calendar/date-utils';
import { PREVIEW_EXPENSE_CATEGORIES, PREVIEW_FUNDING_ACCOUNTS } from '../purchase-options';
import type { ShoppingItem } from '../types';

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
  onSubmit: (details: PurchaseDetails) => void;
}

/** Mark-purchased flow: requires actual price, date, account and category. */
export function MarkPurchasedDialog({
  item,
  eventTitle,
  onClose,
  onSubmit,
}: MarkPurchasedDialogProps) {
  const [digits, setDigits] = useState('');
  const [purchasedAt, setPurchasedAt] = useState(todayDateKey());
  const [account, setAccount] = useState('cash');
  const [category, setCategory] = useState('shopping');
  const [errors, setErrors] = useState<{ price?: string; date?: string }>({});

  const handleSubmit = (submitEvent: FormEvent<HTMLFormElement>) => {
    submitEvent.preventDefault();
    const nextErrors: { price?: string; date?: string } = {};
    const amount = Number(digits);
    if (!digits || !Number.isFinite(amount) || amount <= 0) {
      nextErrors.price = 'Nhập giá thực tế lớn hơn 0đ.';
    } else if (amount > 1_000_000_000_000) {
      nextErrors.price = 'Giá tối đa là 1.000.000.000.000đ.';
    }
    if (!isValidDateKey(purchasedAt)) {
      nextErrors.date = 'Chọn ngày mua hợp lệ.';
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    onSubmit({
      actualPrice: Math.round(amount),
      purchasedAt,
      fundingAccount: account,
      expenseCategory: category,
    });
  };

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
            Bản xem trước ghi nhận món đã mua nhưng chưa tạo giao dịch trong sổ. Khi nối API, thao
            tác này tạo đúng một khoản chi thực tế
            {eventTitle ? ` và thêm chi phí vào sự kiện “${eventTitle}”` : ''}.
          </p>
        </div>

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
              onChange={(changeEvent) => {
                setAccount(changeEvent.target.value);
              }}
            >
              {PREVIEW_FUNDING_ACCOUNTS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="purchase-category">Danh mục chi</Label>
            <Select
              id="purchase-category"
              value={category}
              onChange={(changeEvent) => {
                setCategory(changeEvent.target.value);
              }}
            >
              {PREVIEW_EXPENSE_CATEGORIES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit">
            <Check className="size-4" aria-hidden="true" />
            Xác nhận đã mua
          </Button>
        </div>
      </form>
    </Modal>
  );
}
