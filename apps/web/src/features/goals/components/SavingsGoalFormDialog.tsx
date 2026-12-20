import { useState, type FormEvent } from 'react';
import { Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import { isValidDateKey, todayDateKey } from '../goal-calculations';
import { createPreviewId } from '../ids';
import {
  SAVINGS_GOAL_STATUS_OPTIONS,
  SAVINGS_GOAL_TYPE_OPTIONS,
  type AmountAnnualGoal,
  type AnnualGoal,
  type SavingsGoal,
  type SavingsGoalStatus,
  type SavingsGoalType,
} from '../types';
import { FieldError } from './FieldError';
import { Modal } from './Modal';

interface SavingsGoalFormDialogProps {
  goal: SavingsGoal | null;
  annualGoals: AnnualGoal[];
  onClose: () => void;
  onSubmit: (goal: SavingsGoal) => void;
}

interface FormErrors {
  name?: string;
  targetAmount?: string;
  dates?: string;
}

const MAX_MONEY = 1_000_000_000_000;

function isAmountGoal(goal: AnnualGoal): goal is AmountAnnualGoal {
  return goal.kind === 'AMOUNT';
}

/** Create/edit form for a savings fund (no bank-account linking in preview). */
export function SavingsGoalFormDialog({
  goal,
  annualGoals,
  onClose,
  onSubmit,
}: SavingsGoalFormDialogProps) {
  const [name, setName] = useState(goal?.name ?? '');
  const [type, setType] = useState<SavingsGoalType>(goal?.type ?? 'GENERAL');
  const [targetDigits, setTargetDigits] = useState(goal ? String(goal.targetAmount) : '');
  const [startDate, setStartDate] = useState(goal?.startDate ?? todayDateKey());
  const [deadline, setDeadline] = useState(goal?.deadline ?? '');
  const [linkedAnnualGoalId, setLinkedAnnualGoalId] = useState(goal?.linkedAnnualGoalId ?? '');
  const [status, setStatus] = useState<SavingsGoalStatus>(goal?.status ?? 'ACTIVE');
  const [notes, setNotes] = useState(goal?.notes ?? '');
  const [errors, setErrors] = useState<FormErrors>({});

  const amountGoals = annualGoals.filter(isAmountGoal);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: FormErrors = {};
    const trimmedName = name.trim();
    const amountValue = Number(targetDigits);

    if (!trimmedName) {
      nextErrors.name = 'Nhập tên quỹ tiết kiệm.';
    }

    if (!targetDigits || !Number.isFinite(amountValue) || amountValue <= 0) {
      nextErrors.targetAmount = 'Nhập số tiền mục tiêu lớn hơn 0đ.';
    } else if (amountValue > MAX_MONEY) {
      nextErrors.targetAmount = 'Số tiền mục tiêu tối đa là 1.000.000.000.000đ.';
    }

    if (!isValidDateKey(startDate)) {
      nextErrors.dates = 'Chọn ngày bắt đầu hợp lệ.';
    } else if (deadline) {
      if (!isValidDateKey(deadline)) {
        nextErrors.dates = 'Chọn hạn chót hợp lệ hoặc để trống.';
      } else if (deadline < startDate) {
        nextErrors.dates = 'Hạn chót phải sau hoặc bằng ngày bắt đầu.';
      }
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    onSubmit({
      id: goal?.id ?? createPreviewId('savings'),
      name: trimmedName,
      type,
      targetAmount: Math.round(amountValue),
      startDate,
      deadline: deadline || null,
      status,
      linkedAnnualGoalId: linkedAnnualGoalId || null,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      createdAt: goal?.createdAt ?? new Date().toISOString(),
    });
  };

  return (
    <Modal
      title={goal ? 'Sửa quỹ tiết kiệm' : 'Tạo quỹ tiết kiệm'}
      description="Mỗi quỹ có mục tiêu riêng; các khoản nạp vào quỹ không phải chi tiêu."
      onClose={onClose}
      size="lg"
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="savings-name">
            Tên quỹ{' '}
            <span aria-hidden="true" className="text-danger">
              *
            </span>
          </Label>
          <Input
            id="savings-name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
            }}
            placeholder="Ví dụ: Quỹ khẩn cấp"
            autoFocus
            aria-required="true"
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? 'savings-name-error' : undefined}
          />
          <FieldError id="savings-name-error" message={errors.name} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="savings-type">Loại quỹ</Label>
            <Select
              id="savings-type"
              value={type}
              onChange={(event) => {
                setType(event.target.value as SavingsGoalType);
              }}
            >
              {SAVINGS_GOAL_TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="savings-status">Trạng thái</Label>
            <Select
              id="savings-status"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as SavingsGoalStatus);
              }}
            >
              {SAVINGS_GOAL_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="savings-target">
            Số tiền mục tiêu{' '}
            <span aria-hidden="true" className="text-danger">
              *
            </span>
          </Label>
          <MoneyInput
            id="savings-target"
            value={targetDigits}
            onValueChange={setTargetDigits}
            placeholder="60.000.000"
            aria-required="true"
            aria-invalid={errors.targetAmount ? true : undefined}
            aria-describedby={errors.targetAmount ? 'savings-target-error' : undefined}
          />
          <FieldError id="savings-target-error" message={errors.targetAmount} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="savings-start-date">Ngày bắt đầu</Label>
            <Input
              id="savings-start-date"
              type="date"
              value={startDate}
              onChange={(event) => {
                setStartDate(event.target.value);
              }}
              aria-invalid={errors.dates ? true : undefined}
              aria-describedby={errors.dates ? 'savings-dates-error' : undefined}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="savings-deadline">Hạn chót (tuỳ chọn)</Label>
            <Input
              id="savings-deadline"
              type="date"
              value={deadline}
              onChange={(event) => {
                setDeadline(event.target.value);
              }}
              aria-invalid={errors.dates ? true : undefined}
              aria-describedby={errors.dates ? 'savings-dates-error' : undefined}
            />
          </div>
        </div>
        <FieldError id="savings-dates-error" message={errors.dates} />

        <div className="space-y-1.5">
          <Label htmlFor="savings-linked-goal">Mục tiêu năm liên kết</Label>
          <Select
            id="savings-linked-goal"
            value={linkedAnnualGoalId}
            onChange={(event) => {
              setLinkedAnnualGoalId(event.target.value);
            }}
          >
            <option value="">Không liên kết</option>
            {amountGoals.map((annualGoal) => (
              <option key={annualGoal.id} value={annualGoal.id}>
                {annualGoal.title} · {annualGoal.year}
              </option>
            ))}
          </Select>
          <p className="text-xs leading-4 text-text-tertiary">
            Khi liên kết, các khoản nạp ròng vào quỹ sẽ được tính vào tiến độ mục tiêu năm.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="savings-notes">Ghi chú</Label>
          <textarea
            id="savings-notes"
            value={notes}
            onChange={(event) => {
              setNotes(event.target.value);
            }}
            rows={3}
            placeholder="Ví dụ: chỉ dùng cho trường hợp khẩn cấp."
            className="w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-text-primary shadow-[0_1px_2px_rgba(23,37,65,0.03)] transition-colors duration-150 placeholder:text-text-tertiary focus-visible:border-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[rgba(79,125,243,0.22)]"
          />
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" className="sm:min-w-[140px]">
            <Save className="size-4" aria-hidden="true" />
            Lưu quỹ
          </Button>
        </div>
      </form>
    </Modal>
  );
}
