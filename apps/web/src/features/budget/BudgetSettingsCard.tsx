import { tr } from '@/lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { Power, RotateCcw, Save } from 'lucide-react';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { FieldMessage, FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { formatVnd } from '@/features/dashboard/format';
import { cn } from '@/lib/utils';
import { calculateDailyBudget, isValidDateKey } from './daily-budget';
import { formatDateViShort } from './daily-budget-format';
import { MAX_BUDGET_DAYS, type BudgetCategoryOption, type DailyBudgetConfig } from './types';

const DAY_PRESETS = [7, 14, 30, 60] as const;

interface BudgetSettingsCardProps {
  config: DailyBudgetConfig;
  categories: BudgetCategoryOption[];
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

/**
 * Enabled-state settings card for the optional daily budget. Lets the user
 * configure total amount, start date, period length and which categories
 * count toward the daily allowance (unticked ones, e.g. rent, stay separate).
 */
export function BudgetSettingsCard({
  config,
  categories,
  defaultStartDate,
  onSave,
  onDisable,
}: BudgetSettingsCardProps) {
  const [amountDigits, setAmountDigits] = useState(() => String(config.totalAmount));
  const [startDate, setStartDate] = useState(config.startDate);
  const [daysInput, setDaysInput] = useState(() => String(config.days));
  const [includedIds, setIncludedIds] = useState<string[]>(() => [...config.includedCategoryIds]);
  const [errors, setErrors] = useState<FormErrors>({});
  const formRef = useRef<HTMLFormElement>(null);
  const [failedSubmits, setFailedSubmits] = useState(0);

  // After a rejected submit, move focus to the first field with an error (DESIGN_SYSTEM §6.2).
  useEffect(() => {
    if (failedSubmits > 0) {
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }
  }, [failedSubmits]);

  const amountValue = Number(amountDigits);
  const daysValue = Number(daysInput);
  const validDays = Number.isInteger(daysValue) && daysValue >= 1 && daysValue <= MAX_BUDGET_DAYS;
  // Same calculation the overview and calendar use; DISABLED means the inputs are not valid yet.
  const preview = calculateDailyBudget(
    { ...config, enabled: true, totalAmount: amountValue, startDate, days: daysValue },
    [],
  );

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
      nextErrors.amount = tr('Nhập tổng ngân sách lớn hơn 0đ.');
    } else if (amountValue > 1_000_000_000_000) {
      nextErrors.amount = tr('Tổng ngân sách tối đa là 1.000.000.000.000đ.');
    }

    if (!isValidDateKey(startDate)) {
      nextErrors.startDate = tr('Chọn ngày bắt đầu hợp lệ.');
    }

    if (!daysInput || !validDays) {
      nextErrors.days = tr('Số ngày phải là số nguyên từ 1 đến {0}.', MAX_BUDGET_DAYS);
    }

    const orderedCategories = categories
      .map((category) => category.id)
      .filter((id) => includedIds.includes(id));
    if (orderedCategories.length === 0) {
      nextErrors.categories = tr('Chọn ít nhất một danh mục chi tiêu.');
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setFailedSubmits((count) => count + 1);
      return;
    }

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
      tr('Đã lưu thiết lập hạn mức chi tiêu mỗi ngày.'),
    );
  };

  return (
    <section
      aria-labelledby="budget-settings-heading"
      className="rounded-card border border-border bg-card p-4 sm:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="budget-settings-heading"
            className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
          >
            {tr('Thiết lập hạn mức chi tiêu')}
          </h2>
          <p className="mt-0.5 text-[12.5px] leading-5 text-text-secondary">
            {tr('Chia ngân sách theo kỳ thành hạn mức từng ngày và tự điều chỉnh khi chi vượt.')}
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked="true"
          aria-label={tr('Bật hạn mức chi tiêu mỗi ngày')}
          onClick={onDisable}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-control border border-success/30 bg-success-bg px-3 text-[12px] font-semibold text-success-text transition-colors hover:bg-surface-hover lg:min-h-10"
        >
          <Power className="size-3.5" aria-hidden="true" />
          {tr('Đang bật · Tắt')}
        </button>
      </div>

      <form ref={formRef} noValidate onSubmit={handleSubmit} className="mt-5 space-y-5">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-2">
          {/* No `required` asterisk: every field here is required, so aria-required is set directly. */}
          <div className="col-span-2 sm:col-span-1 xl:col-span-2">
            <FormField
              id="budget-total-amount"
              label={tr('Tổng ngân sách')}
              hint={tr('Số tiền bạn cho phép chi trong cả kỳ, ở các danh mục được tích bên dưới.')}
              error={errors.amount}
            >
              {(field) => (
                <MoneyInput
                  {...field}
                  aria-required="true"
                  value={amountDigits}
                  onValueChange={(value) => {
                    setAmountDigits(value);
                  }}
                  placeholder="2.000.000"
                />
              )}
            </FormField>
          </div>

          <FormField
            id="budget-start-date"
            label={tr('Ngày bắt đầu')}
            hint={
              <>
                {tr('Ngày đầu tiên của kỳ hạn mức.')}
                {defaultStartDate && startDate !== defaultStartDate ? (
                  <button
                    type="button"
                    onClick={() => {
                      setStartDate(defaultStartDate);
                    }}
                    className="ml-1 font-semibold text-primary hover:underline"
                  >
                    {tr('Về hôm nay')}
                  </button>
                ) : null}
              </>
            }
            error={errors.startDate}
          >
            {(field) => (
              <Input
                {...field}
                aria-required="true"
                type="date"
                value={startDate}
                onChange={(event) => {
                  setStartDate(event.target.value);
                }}
              />
            )}
          </FormField>

          <FormField
            id="budget-days"
            label={tr('Số ngày')}
            hint={tr('Độ dài kỳ, từ 1 đến {0} ngày (mặc định 30).', MAX_BUDGET_DAYS)}
            error={errors.days}
          >
            {(field) => (
              <Input
                {...field}
                aria-required="true"
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_BUDGET_DAYS}
                value={daysInput}
                onChange={(event) => {
                  setDaysInput(event.target.value);
                }}
              />
            )}
          </FormField>
          <div
            role="group"
            aria-label={tr('Chọn nhanh số ngày')}
            className="col-span-full grid grid-cols-4 gap-1.5"
          >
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
                    'h-11 rounded-control border px-2.5 text-[12px] font-semibold transition-colors lg:h-10',
                    selected
                      ? 'border-primary bg-info-bg text-info-text'
                      : 'border-border bg-card text-text-secondary hover:bg-surface-hover',
                  )}
                >
                  {tr('{0} ngày', preset)}
                </button>
              );
            })}
          </div>
        </div>

        <fieldset
          aria-describedby={
            errors.categories
              ? 'budget-categories-helper budget-categories-error'
              : 'budget-categories-helper'
          }
        >
          <legend className="text-sm font-medium leading-5 text-navy-950">
            {tr('Danh mục tính vào hạn mức ngày')}
          </legend>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-3">
            {categories.map((category) => {
              const checked = includedIds.includes(category.id);
              return (
                <label
                  key={category.id}
                  htmlFor={`budget-category-${category.id}`}
                  className={cn(
                    'flex min-h-11 cursor-pointer items-center gap-2 rounded-control border px-3 py-2 text-[12.5px] font-medium transition-colors lg:min-h-10',
                    checked
                      ? 'border-primary bg-info-bg text-navy-950'
                      : 'border-border bg-card text-text-secondary hover:bg-surface-hover',
                  )}
                >
                  <input
                    id={`budget-category-${category.id}`}
                    type="checkbox"
                    checked={checked}
                    onChange={() => {
                      toggleCategory(category.id);
                    }}
                    aria-invalid={errors.categories ? true : undefined}
                    className="size-4 shrink-0 accent-primary"
                  />
                  <span className="min-w-0 break-words">{category.name}</span>
                </label>
              );
            })}
          </div>
          <p
            id="budget-categories-helper"
            className="mt-2 text-xs leading-[18px] text-text-secondary"
          >
            {tr(
              'Chỉ khoản chi thuộc danh mục được tích mới trừ vào hạn mức ngày. Bỏ tích các khoản cố định như tiền nhà để tách riêng.',
            )}
          </p>
          <div className="mt-1">
            <FieldMessage id="budget-categories-error" message={errors.categories} />
          </div>
        </fieldset>

        <AlertBanner
          tone="info"
          title={preview.status === 'DISABLED' ? tr('Sau khi lưu') : tr('Xem trước')}
        >
          {preview.status !== 'DISABLED' && preview.periodStart && preview.periodEnd ? (
            <p>
              {tr(
                'Kỳ {0} – {1} ({2} ngày): trung bình mỗi ngày được chi ',
                formatDateViShort(preview.periodStart),
                formatDateViShort(preview.periodEnd),
                daysValue,
              )}
              <span className="font-semibold tabular-nums">
                {formatVnd(preview.baseDailyAllowance)}
              </span>
              .
            </p>
          ) : null}
          <p className={preview.status === 'DISABLED' ? undefined : 'mt-1'}>
            {tr(
              'Khi một ngày chi vượt hạn mức, phần còn lại sẽ được chia lại cho các ngày sau. Ví dụ: 60.000đ cho 2 ngày, ngày 1 chi 50.000đ → ngày 2 còn 10.000đ.',
            )}
          </p>
          <p className="mt-1">
            {preview.status === 'DISABLED' ? null : (
              <span className="font-semibold">{tr('Sau khi lưu: ')}</span>
            )}
            {tr(
              'Lịch hạn mức và thẻ “Hạn mức chi tiêu hôm nay” trên Dashboard dùng thiết lập này.',
            )}
          </p>
        </AlertBanner>

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
          <Button type="button" variant="ghost" onClick={handleReset} className="sm:w-auto">
            <RotateCcw className="size-4" aria-hidden="true" />
            {tr('Hoàn tác thay đổi')}
          </Button>
          <Button type="submit" className="sm:w-auto sm:min-w-[150px]">
            <Save className="size-4" aria-hidden="true" />
            {tr('Lưu thiết lập')}
          </Button>
        </div>
      </form>
    </section>
  );
}
