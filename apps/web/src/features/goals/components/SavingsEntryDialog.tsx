import { useState, type FormEvent } from 'react';
import { ArrowDownToLine, ArrowUpFromLine } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { formatVnd } from '@/features/dashboard/format';
import { isValidDateKey, todayDateKey } from '../goal-calculations';
import type { SavingsEntryKind, SavingsGoal } from '../types';
import { FieldError } from './FieldError';
import { Modal } from './Modal';

interface SavingsEntryDialogProps {
  goal: SavingsGoal;
  kind: SavingsEntryKind;
  balance: number;
  onClose: () => void;
  onSubmit: (input: { amount: number; date: string; note?: string }) => void;
}

interface FormErrors {
  amount?: string;
  date?: string;
}

/** Contribution / withdrawal form used by the savings list and detail page. */
export function SavingsEntryDialog({
  goal,
  kind,
  balance,
  onClose,
  onSubmit,
}: SavingsEntryDialogProps) {
  const isContribution = kind === 'CONTRIBUTE';
  const [amountDigits, setAmountDigits] = useState('');
  const [date, setDate] = useState(todayDateKey());
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: FormErrors = {};
    const amountValue = Number(amountDigits);

    if (!amountDigits || !Number.isFinite(amountValue) || amountValue <= 0) {
      nextErrors.amount = 'Nhập số tiền lớn hơn 0đ.';
    } else if (!isContribution && amountValue > balance) {
      nextErrors.amount = `Số tiền rút không được vượt quá số dư hiện tại (${formatVnd(balance)}).`;
    }

    if (!isValidDateKey(date)) {
      nextErrors.date = 'Chọn ngày hợp lệ.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    onSubmit({
      amount: Math.round(amountValue),
      date,
      ...(note.trim() ? { note: note.trim() } : {}),
    });
  };

  return (
    <Modal
      title={isContribution ? 'Nạp tiền vào quỹ' : 'Rút tiền từ quỹ'}
      description={goal.name}
      onClose={onClose}
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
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
            <p className="font-semibold text-navy-950">Số dư hiện tại: {formatVnd(balance)}</p>
            <p>
              {isContribution
                ? 'Khoản nạp là chuyển tiền vào quỹ, không phải chi tiêu.'
                : 'Khoản rút là chuyển tiền ra khỏi quỹ, không phải thu nhập.'}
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
          <Button type="submit" className="sm:min-w-[150px]">
            {isContribution ? 'Xác nhận nạp' : 'Xác nhận rút'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
