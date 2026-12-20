import { useState, type FormEvent } from 'react';
import { ListChecks, Save, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import { formatVnd } from '@/features/dashboard/format';
import { cn } from '@/lib/utils';
import { isValidDateKey } from '../goal-calculations';
import { createPreviewId } from '../ids';
import {
  ANNUAL_GOAL_STATUS_OPTIONS,
  GOAL_CATEGORY_OPTIONS,
  type AnnualGoal,
  type AnnualGoalKind,
  type AnnualGoalStatus,
  type GoalCategory,
  type SavingsGoal,
} from '../types';
import { FieldError } from './FieldError';
import { Modal } from './Modal';

interface GoalFormDialogProps {
  year: number;
  goal: AnnualGoal | null;
  savingsGoals: SavingsGoal[];
  onClose: () => void;
  onSubmit: (goal: AnnualGoal) => void;
}

interface FormErrors {
  title?: string;
  dates?: string;
  targetAmount?: string;
  monthlyAllocation?: string;
  targetCount?: string;
  currentCount?: string;
}

const MAX_MONEY = 1_000_000_000_000;

function integerFromInput(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isInteger(parsed) ? parsed : null;
}

/**
 * Create/edit form for annual goals. `AMOUNT` goals link savings goals so
 * progress follows real contributions; `COUNT` goals track a manual count.
 */
export function GoalFormDialog({
  year,
  goal,
  savingsGoals,
  onClose,
  onSubmit,
}: GoalFormDialogProps) {
  const [kind, setKind] = useState<AnnualGoalKind>(goal?.kind ?? 'AMOUNT');
  const [title, setTitle] = useState(goal?.title ?? '');
  const [category, setCategory] = useState<GoalCategory>(goal?.category ?? 'savings');
  const [startDate, setStartDate] = useState(goal?.startDate ?? `${year}-01-01`);
  const [deadline, setDeadline] = useState(goal?.deadline ?? `${year}-12-31`);
  const [targetDigits, setTargetDigits] = useState(
    goal?.kind === 'AMOUNT' ? String(goal.targetAmount) : '',
  );
  const [overrideDigits, setOverrideDigits] = useState(
    goal?.kind === 'AMOUNT' && goal.monthlyAllocationOverride
      ? String(goal.monthlyAllocationOverride)
      : '',
  );
  const [linkedIds, setLinkedIds] = useState<string[]>(
    goal?.kind === 'AMOUNT' ? [...goal.linkedSavingsGoalIds] : [],
  );
  const [targetCount, setTargetCount] = useState(
    goal?.kind === 'COUNT' ? String(goal.targetCount) : '1',
  );
  const [currentCount, setCurrentCount] = useState(
    goal?.kind === 'COUNT' ? String(goal.currentCount) : '0',
  );
  const [status, setStatus] = useState<AnnualGoalStatus>(goal?.status ?? 'ACTIVE');
  const [notes, setNotes] = useState(goal?.notes ?? '');
  const [errors, setErrors] = useState<FormErrors>({});

  const toggleLinked = (id: string) => {
    setLinkedIds((current) =>
      current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id],
    );
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: FormErrors = {};
    const trimmedTitle = title.trim();
    const amountValue = Number(targetDigits);
    const overrideValue = Number(overrideDigits);
    const targetCountValue = Number(targetCount);
    const currentCountValue = Number(currentCount);

    if (!trimmedTitle) {
      nextErrors.title = 'Nhập tên mục tiêu.';
    }

    if (!isValidDateKey(startDate)) {
      nextErrors.dates = 'Chọn ngày bắt đầu hợp lệ.';
    } else if (!isValidDateKey(deadline)) {
      nextErrors.dates = 'Chọn hạn chót hợp lệ.';
    } else if (startDate > deadline) {
      nextErrors.dates = 'Hạn chót phải sau hoặc bằng ngày bắt đầu.';
    } else if (!startDate.startsWith(`${year}-`) || !deadline.startsWith(`${year}-`)) {
      nextErrors.dates = `Ngày bắt đầu và hạn chót phải nằm trong năm ${year}.`;
    }

    if (kind === 'AMOUNT') {
      if (!targetDigits || !Number.isFinite(amountValue) || amountValue <= 0) {
        nextErrors.targetAmount = 'Nhập số tiền mục tiêu lớn hơn 0đ.';
      } else if (amountValue > MAX_MONEY) {
        nextErrors.targetAmount = 'Số tiền mục tiêu tối đa là 1.000.000.000.000đ.';
      }
      if (overrideDigits) {
        if (!Number.isFinite(overrideValue) || overrideValue <= 0) {
          nextErrors.monthlyAllocation = 'Phân bổ tháng phải lớn hơn 0đ.';
        } else if (overrideValue > MAX_MONEY) {
          nextErrors.monthlyAllocation = 'Phân bổ tháng tối đa là 1.000.000.000.000đ.';
        }
      }
    } else {
      if (integerFromInput(targetCount) === null || targetCountValue < 1) {
        nextErrors.targetCount = 'Số lần mục tiêu phải là số nguyên từ 1 trở lên.';
      }
      if (integerFromInput(currentCount) === null || currentCountValue < 0) {
        nextErrors.currentCount = 'Số lần đã đạt phải là số nguyên từ 0 trở lên.';
      }
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const base = {
      id: goal?.id ?? createPreviewId('goal'),
      year,
      title: trimmedTitle,
      category,
      startDate,
      deadline,
      status,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      createdAt: goal?.createdAt ?? new Date().toISOString(),
    };

    if (kind === 'AMOUNT') {
      onSubmit({
        ...base,
        kind: 'AMOUNT',
        targetAmount: Math.round(amountValue),
        monthlyAllocationOverride: overrideDigits ? Math.round(overrideValue) : null,
        linkedSavingsGoalIds: linkedIds,
      });
      return;
    }

    onSubmit({
      ...base,
      kind: 'COUNT',
      targetCount: targetCountValue,
      currentCount: currentCountValue,
    });
  };

  return (
    <Modal
      title={goal ? 'Sửa mục tiêu năm' : `Thêm mục tiêu năm ${year}`}
      description="Mục tiêu năm giúp bạn nhìn rõ đích đến và phần còn thiếu mỗi tháng."
      onClose={onClose}
      size="lg"
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <span className="text-sm font-medium leading-5 text-navy-950">Loại mục tiêu</span>
          <div role="group" aria-label="Loại mục tiêu" className="grid grid-cols-2 gap-2">
            {(['AMOUNT', 'COUNT'] as const).map((option) => {
              const selected = kind === option;
              const Icon = option === 'AMOUNT' ? Wallet : ListChecks;
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    setKind(option);
                  }}
                  className={cn(
                    'flex items-center gap-2 rounded-inner border px-3 py-2.5 text-left text-[12.5px] font-semibold transition-colors',
                    selected
                      ? 'border-primary/40 bg-info-bg text-navy-950'
                      : 'border-border bg-white text-text-secondary hover:bg-surface-hover',
                  )}
                >
                  <Icon
                    className={cn(
                      'size-4 shrink-0',
                      selected ? 'text-primary' : 'text-text-tertiary',
                    )}
                    aria-hidden="true"
                  />
                  {option === 'AMOUNT' ? 'Theo số tiền' : 'Theo số lần'}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="goal-title">
            Tên mục tiêu{' '}
            <span aria-hidden="true" className="text-danger">
              *
            </span>
          </Label>
          <Input
            id="goal-title"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
            }}
            placeholder={
              kind === 'AMOUNT' ? 'Ví dụ: Tiết kiệm 120.000.000đ' : 'Ví dụ: Đi du lịch 3 lần'
            }
            autoFocus
            aria-required="true"
            aria-invalid={errors.title ? true : undefined}
            aria-describedby={errors.title ? 'goal-title-error' : undefined}
          />
          <FieldError id="goal-title-error" message={errors.title} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="goal-category">Danh mục</Label>
            <Select
              id="goal-category"
              value={category}
              onChange={(event) => {
                setCategory(event.target.value as GoalCategory);
              }}
            >
              {GOAL_CATEGORY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="goal-status">Trạng thái</Label>
            <Select
              id="goal-status"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as AnnualGoalStatus);
              }}
            >
              {ANNUAL_GOAL_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="goal-start-date">Ngày bắt đầu</Label>
            <Input
              id="goal-start-date"
              type="date"
              value={startDate}
              onChange={(event) => {
                setStartDate(event.target.value);
              }}
              aria-invalid={errors.dates ? true : undefined}
              aria-describedby={errors.dates ? 'goal-dates-error' : undefined}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="goal-deadline">Hạn chót</Label>
            <Input
              id="goal-deadline"
              type="date"
              value={deadline}
              onChange={(event) => {
                setDeadline(event.target.value);
              }}
              aria-invalid={errors.dates ? true : undefined}
              aria-describedby={errors.dates ? 'goal-dates-error' : undefined}
            />
          </div>
        </div>
        <FieldError id="goal-dates-error" message={errors.dates} />

        {kind === 'AMOUNT' ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="goal-target-amount">
                  Số tiền mục tiêu{' '}
                  <span aria-hidden="true" className="text-danger">
                    *
                  </span>
                </Label>
                <MoneyInput
                  id="goal-target-amount"
                  value={targetDigits}
                  onValueChange={setTargetDigits}
                  placeholder="120.000.000"
                  aria-required="true"
                  aria-invalid={errors.targetAmount ? true : undefined}
                  aria-describedby={
                    errors.targetAmount ? 'goal-target-amount-error' : 'goal-target-amount-helper'
                  }
                />
                <FieldError id="goal-target-amount-error" message={errors.targetAmount} />
                {!errors.targetAmount ? (
                  <p
                    id="goal-target-amount-helper"
                    className="text-xs leading-4 text-text-tertiary"
                  >
                    Tổng số tiền bạn muốn đạt được trong năm.
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="goal-monthly-override">Phân bổ mỗi tháng (tuỳ chọn)</Label>
                <MoneyInput
                  id="goal-monthly-override"
                  value={overrideDigits}
                  onValueChange={setOverrideDigits}
                  placeholder="Tự chia đều"
                  aria-invalid={errors.monthlyAllocation ? true : undefined}
                  aria-describedby={
                    errors.monthlyAllocation
                      ? 'goal-monthly-override-error'
                      : 'goal-monthly-override-helper'
                  }
                />
                <FieldError id="goal-monthly-override-error" message={errors.monthlyAllocation} />
                {!errors.monthlyAllocation ? (
                  <p
                    id="goal-monthly-override-helper"
                    className="text-xs leading-4 text-text-tertiary"
                  >
                    Để trống để FinMate chia đều theo số tháng của mục tiêu.
                  </p>
                ) : null}
              </div>
            </div>

            <fieldset>
              <legend className="text-sm font-medium leading-5 text-navy-950">
                Quỹ tiết kiệm liên kết
              </legend>
              <p className="mt-0.5 text-xs leading-4 text-text-tertiary">
                Tiến độ mục tiêu = các khoản nạp ròng vào quỹ được chọn, trong khoảng thời gian của
                mục tiêu.
              </p>
              {savingsGoals.length === 0 ? (
                <p className="mt-2 rounded-inner border border-dashed border-border-strong bg-surface-subtle px-3 py-2.5 text-[12.5px] leading-5 text-text-secondary">
                  Chưa có quỹ tiết kiệm nào. Bạn có thể tạo quỹ ở mục “Tiết kiệm” rồi quay lại liên
                  kết.
                </p>
              ) : (
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {savingsGoals.map((savingsGoal) => {
                    const checked = linkedIds.includes(savingsGoal.id);
                    return (
                      <label
                        key={savingsGoal.id}
                        htmlFor={`goal-linked-${savingsGoal.id}`}
                        className={cn(
                          'flex cursor-pointer items-start gap-2 rounded-inner border px-3 py-2 text-[12.5px] transition-colors',
                          checked
                            ? 'border-primary/40 bg-info-bg/60 text-navy-950'
                            : 'border-border bg-white text-text-secondary hover:bg-surface-hover',
                        )}
                      >
                        <input
                          id={`goal-linked-${savingsGoal.id}`}
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            toggleLinked(savingsGoal.id);
                          }}
                          className="mt-0.5 size-4 shrink-0 accent-[var(--blue-500)]"
                        />
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{savingsGoal.name}</span>
                          <span className="block text-[11px] text-text-tertiary">
                            Mục tiêu {formatVnd(savingsGoal.targetAmount)}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </fieldset>
          </>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="goal-target-count">
                Số lần mục tiêu{' '}
                <span aria-hidden="true" className="text-danger">
                  *
                </span>
              </Label>
              <Input
                id="goal-target-count"
                type="number"
                inputMode="numeric"
                min={1}
                value={targetCount}
                onChange={(event) => {
                  setTargetCount(event.target.value);
                }}
                aria-required="true"
                aria-invalid={errors.targetCount ? true : undefined}
                aria-describedby={errors.targetCount ? 'goal-target-count-error' : undefined}
              />
              <FieldError id="goal-target-count-error" message={errors.targetCount} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="goal-current-count">Đã đạt</Label>
              <Input
                id="goal-current-count"
                type="number"
                inputMode="numeric"
                min={0}
                value={currentCount}
                onChange={(event) => {
                  setCurrentCount(event.target.value);
                }}
                aria-invalid={errors.currentCount ? true : undefined}
                aria-describedby={errors.currentCount ? 'goal-current-count-error' : undefined}
              />
              <FieldError id="goal-current-count-error" message={errors.currentCount} />
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="goal-notes">Ghi chú</Label>
          <textarea
            id="goal-notes"
            value={notes}
            onChange={(event) => {
              setNotes(event.target.value);
            }}
            rows={3}
            placeholder="Ví dụ: ưu tiên hoàn thành trước tháng 10."
            className="w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-text-primary shadow-[0_1px_2px_rgba(23,37,65,0.03)] transition-colors duration-150 placeholder:text-text-tertiary focus-visible:border-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[rgba(79,125,243,0.22)]"
          />
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" className="sm:min-w-[140px]">
            <Save className="size-4" aria-hidden="true" />
            Lưu mục tiêu
          </Button>
        </div>
      </form>
    </Modal>
  );
}
