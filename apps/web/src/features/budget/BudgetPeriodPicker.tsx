import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import {
  MAX_BUDGET_YEAR,
  MIN_BUDGET_YEAR,
  clampBudgetPeriod,
  nextBudgetPeriod,
  previousBudgetPeriod,
} from './monthly-budget-format';

interface BudgetPeriodPickerProps {
  year: number;
  month: number;
  onChange: (year: number, month: number) => void;
}

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);
const YEARS = Array.from(
  { length: MAX_BUDGET_YEAR - MIN_BUDGET_YEAR + 1 },
  (_, index) => MIN_BUDGET_YEAR + index,
);

/** Month/year selector with previous/next controls for the monthly budget tab. */
export function BudgetPeriodPicker({ year, month, onChange }: BudgetPeriodPickerProps) {
  const previous = previousBudgetPeriod({ year, month });
  const next = nextBudgetPeriod({ year, month });

  return (
    <section
      aria-labelledby="budget-period-heading"
      className="rounded-card border border-border bg-card p-4 shadow-card sm:p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2
            id="budget-period-heading"
            className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
          >
            Kỳ ngân sách
          </h2>
          <p className="mt-0.5 text-[12.5px] leading-5 text-text-secondary">
            Chọn tháng và năm để xem hoặc lập ngân sách chi tiêu.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Tháng trước"
            disabled={!previous}
            onClick={() => {
              if (previous) onChange(previous.year, previous.month);
            }}
            className="size-10"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Button>

          <div className="space-y-1">
            <Label htmlFor="budget-period-month" className="text-xs text-text-secondary">
              Tháng
            </Label>
            <Select
              id="budget-period-month"
              value={String(month)}
              onChange={(event) => {
                const nextMonth = Number(event.target.value);
                const nextPeriod = clampBudgetPeriod(year, nextMonth);
                onChange(nextPeriod.year, nextPeriod.month);
              }}
              className="w-[118px]"
            >
              {MONTHS.map((value) => (
                <option key={value} value={value}>
                  Tháng {value}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="budget-period-year" className="text-xs text-text-secondary">
              Năm
            </Label>
            <Select
              id="budget-period-year"
              value={String(year)}
              onChange={(event) => {
                const nextYear = Number(event.target.value);
                const nextPeriod = clampBudgetPeriod(nextYear, month);
                onChange(nextPeriod.year, nextPeriod.month);
              }}
              className="w-[104px]"
            >
              {YEARS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </Select>
          </div>

          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Tháng sau"
            disabled={!next}
            onClick={() => {
              if (next) onChange(next.year, next.month);
            }}
            className="size-10"
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </section>
  );
}
