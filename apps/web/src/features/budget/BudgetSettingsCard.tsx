import { useState } from 'react';
import {
  CalendarRange,
  CircleAlert,
  Power,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { formatVnd } from '@/features/dashboard/format';
import { cn } from '@/lib/utils';
import { isValidDateKey } from './daily-budget';
import {
  BUDGET_CATEGORIES,
  MAX_BUDGET_DAYS,
  SEPARATE_CATEGORIES,
  type DailyBudgetConfig,
} from './types';

const DAY_PRESETS = [7, 14, 30, 60] as const;

interface BudgetSettingsCardProps {
  config: DailyBudgetConfig;
  defaultStartDate: string;
  onSave: (next: DailyBudgetConfig, message: string) => void;
  onDisable: () => void;
}

interface FormErrors {
  amount?: string;
  startDate?: string;
  days?: string;
  categories?: string;
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="flex items-start gap-1.5 text-xs leading-4 text-danger-text">
      <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </p>
  );
}

/**
 * Enabled-state settings card for the optional daily budget. Lets the user
 * configure total amount, start date, period length and which variable
 * categories count toward the daily allowance; rent/housing stays separate.
 */
export function BudgetSettingsCard({
  config,
  defaultStartDate,
  onSave,
  onDisable,
}: BudgetSettingsCardProps) {
  const [amountDigits, setAmountDigits] = useState(() => String(config.totalAmount));
  const [startDate, setStartDate] = useState(config.startDate);
  const [daysInput, setDaysInput] = useState(() => String(config.days));
  const [includedIds, setIncludedIds] = useState<string[]>(() => [...config.includedCategoryIds]);
  const [errors, setErrors] = useState<FormErrors>({});

  const amountValue = Number(amountDigits);
  const daysValue = Number(daysInput);
  const validAmount = Number.isFinite(amountValue) && amountValue > 0;
  const validDays = Number.isInteger(daysValue) && daysValue >= 1 && daysValue <= MAX_BUDGET_DAYS;
  const estimate = validAmount && validDays ? Math.floor(amountValue / daysValue) : null;

  const toggleCategory = (id: string) => {
    setIncludedIds((current) =>
      current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id],
    );
  };

  const handleReset = () => {
    setAmountDigits(String(config.totalAmount));
    setStartDate(config.startDate);
    setDaysInput(String(config.days));
    setIncludedIds([...config.includedCategoryIds]);
    setErrors({});
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: FormErrors = {};

    if (!amountDigits || !Number.isFinite(amountValue) || amountValue <= 0) {
      nextErrors.amount = 'Nhập tổng ngân sách lớn hơn 0đ.';
    } else if (amountValue > 1_000_000_000_000) {
      nextErrors.amount = 'Tổng ngân sách tối đa là 1.000.000.000.000đ.';
    }

    if (!isValidDateKey(startDate)) {
      nextErrors.startDate = 'Chọn ngày bắt đầu hợp lệ.';
    }

    if (!daysInput || !validDays) {
      nextErrors.days = `Số ngày phải là số nguyên từ 1 đến ${MAX_BUDGET_DAYS}.`;
    }

    const orderedCategories = BUDGET_CATEGORIES.map((category) => category.id).filter((id) =>
      includedIds.includes(id),
    );
    if (orderedCategories.length === 0) {
      nextErrors.categories = 'Chọn ít nhất một danh mục chi tiêu.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    onSave(
      {
        ...config,
        enabled: true,
        totalAmount: Math.round(amountValue),
        startDate,
        days: daysValue,
        includedCategoryIds: orderedCategories,
        updatedAt: new Date().toISOString(),
      },
      'Đã lưu thiết lập hạn mức chi tiêu mỗi ngày.',
    );
  };

  return (
    <section
      aria-labelledby="budget-settings-heading"
      className="rounded-card border border-border bg-card p-4 shadow-card sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-[#f7f5ff] text-primary"
          >
            <CalendarRange className="size-[18px]" strokeWidth={2} />
          </span>
          <div>
            <h2
              id="budget-settings-heading"
              className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
            >
              Thiết lập hạn mức chi tiêu
            </h2>
            <p className="text-[12px] leading-4 text-text-secondary">
              Chia ngân sách theo kỳ thành hạn mức từng ngày và tự điều chỉnh khi chi vượt.
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked="true"
          aria-label="Bật hạn mức chi tiêu mỗi ngày"
          onClick={onDisable}
          className="inline-flex items-center gap-1.5 rounded-pill border border-success/30 bg-success-bg px-3 py-1.5 text-[11.5px] font-semibold text-success-text transition-colors hover:bg-success-bg/70"
        >
          <Power className="size-3.5" aria-hidden="true" />
          Đang bật · Tắt
        </button>
      </div>

      <form noValidate onSubmit={handleSubmit} className="mt-5 space-y-5">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)_minmax(0,0.7fr)]">
          <div className="space-y-1.5">
            <Label htmlFor="budget-total-amount">Tổng ngân sách</Label>
            <MoneyInput
              id="budget-total-amount"
              value={amountDigits}
              onValueChange={(value) => {
                setAmountDigits(value);
              }}
              placeholder="2.000.000"
              aria-required="true"
              aria-invalid={errors.amount ? true : undefined}
              aria-describedby={
                errors.amount ? 'budget-total-amount-error' : 'budget-total-amount-helper'
              }
            />
            {errors.amount ? (
              <FieldError id="budget-total-amount-error" message={errors.amount} />
            ) : (
              <p id="budget-total-amount-helper" className="text-xs leading-4 text-text-tertiary">
                {estimate !== null
                  ? `Trung bình khoảng ${formatVnd(estimate)}/ngày.`
                  : 'Tổng tiền dành cho cả kỳ ngân sách.'}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="budget-start-date">Ngày bắt đầu</Label>
            <Input
              id="budget-start-date"
              type="date"
              value={startDate}
              onChange={(event) => {
                setStartDate(event.target.value);
              }}
              aria-required="true"
              aria-invalid={errors.startDate ? true : undefined}
              aria-describedby={
                errors.startDate ? 'budget-start-date-error' : 'budget-start-date-helper'
              }
            />
            {errors.startDate ? (
              <FieldError id="budget-start-date-error" message={errors.startDate} />
            ) : (
              <p id="budget-start-date-helper" className="text-xs leading-4 text-text-tertiary">
                Ngày đầu tiên của kỳ hạn mức.
                {defaultStartDate && startDate !== defaultStartDate ? (
                  <button
                    type="button"
                    onClick={() => {
                      setStartDate(defaultStartDate);
                    }}
                    className="ml-1 font-semibold text-primary hover:underline"
                  >
                    Về hôm nay
                  </button>
                ) : null}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="budget-days">Số ngày</Label>
            <Input
              id="budget-days"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_BUDGET_DAYS}
              value={daysInput}
              onChange={(event) => {
                setDaysInput(event.target.value);
              }}
              aria-required="true"
              aria-invalid={errors.days ? true : undefined}
              aria-describedby={errors.days ? 'budget-days-error' : 'budget-days-helper'}
            />
            {errors.days ? (
              <FieldError id="budget-days-error" message={errors.days} />
            ) : (
              <p id="budget-days-helper" className="text-xs leading-4 text-text-tertiary">
                Mặc định 30 ngày.
              </p>
            )}
            <div role="group" aria-label="Chọn nhanh số ngày" className="flex flex-wrap gap-1.5">
              {DAY_PRESETS.map((preset) => {
                const selected = daysInput === String(preset);
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setDaysInput(String(preset));
                    }}
                    className={cn(
                      'rounded-pill border px-2 py-0.5 text-[11px] font-semibold transition-colors',
                      selected
                        ? 'border-primary bg-info-bg text-primary'
                        : 'border-border bg-white text-text-secondary hover:bg-surface-hover',
                    )}
                  >
                    {preset} ngày
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <fieldset
          aria-describedby={
            errors.categories ? 'budget-categories-error' : 'budget-categories-helper'
          }
        >
          <legend className="text-sm font-medium leading-5 text-navy-950">
            Danh mục tính vào hạn mức ngày
          </legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {BUDGET_CATEGORIES.map((category) => {
              const checked = includedIds.includes(category.id);
              return (
                <label
                  key={category.id}
                  htmlFor={`budget-category-${category.id}`}
                  className={cn(
                    'flex cursor-pointer items-center gap-2 rounded-inner border px-3 py-2 text-[12.5px] font-medium transition-colors',
                    checked
                      ? 'border-primary/40 bg-info-bg/60 text-navy-950'
                      : 'border-border bg-white text-text-secondary hover:bg-surface-hover',
                  )}
                >
                  <input
                    id={`budget-category-${category.id}`}
                    type="checkbox"
                    checked={checked}
                    onChange={() => {
                      toggleCategory(category.id);
                    }}
                    className="size-4 shrink-0 accent-[var(--blue-500)]"
                  />
                  <span>{category.name}</span>
                </label>
              );
            })}

            {SEPARATE_CATEGORIES.map((category) => (
              <div
                key={category.id}
                className="flex items-center gap-2 rounded-inner border border-dashed border-border-strong bg-surface-subtle px-3 py-2 text-[12.5px] font-medium text-text-secondary"
              >
                <ShieldCheck className="size-4 shrink-0 text-success" aria-hidden="true" />
                <span>
                  {category.name}{' '}
                  <span className="text-[11px] font-semibold text-text-tertiary">· tách riêng</span>
                </span>
              </div>
            ))}
          </div>
          {errors.categories ? (
            <FieldError id="budget-categories-error" message={errors.categories} />
          ) : (
            <p id="budget-categories-helper" className="mt-2 text-xs leading-4 text-text-tertiary">
              Chỉ các khoản chi đã xác nhận thuộc danh mục được chọn mới trừ vào hạn mức ngày. Tiền
              trọ / nhà ở luôn tách riêng.
            </p>
          )}
        </fieldset>

        <div className="rounded-inner border border-[#d9d3ff] bg-[#f7f5ff] p-3 text-[12px] leading-5 text-navy-800">
          <p className="flex items-start gap-2">
            <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            <span>
              Khi một ngày chi vượt hạn mức, phần còn lại sẽ được chia lại cho các ngày sau. Ví dụ:
              60.000đ cho 2 ngày, ngày 1 chi 50.000đ → ngày 2 còn 10.000đ.
            </span>
          </p>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
          <Button type="button" variant="ghost" onClick={handleReset} className="sm:w-auto">
            <RotateCcw className="size-4" aria-hidden="true" />
            Hoàn tác thay đổi
          </Button>
          <Button type="submit" className="sm:w-auto sm:min-w-[150px]">
            <Save className="size-4" aria-hidden="true" />
            Lưu thiết lập
          </Button>
        </div>
      </form>
    </section>
  );
}
