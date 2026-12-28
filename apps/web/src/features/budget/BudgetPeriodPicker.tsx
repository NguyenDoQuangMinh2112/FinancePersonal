import { tr } from '@/lib/i18n';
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
    <section aria-label={tr('Kỳ ngân sách')} className="flex items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={tr('Tháng trước')}
        disabled={!previous}
        onClick={() => {
          if (previous) onChange(previous.year, previous.month);
        }}
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
      </Button>

      <Label htmlFor="budget-period-month" className="sr-only">
        {tr('Tháng')}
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
            {tr('Tháng {0}', value)}
          </option>
        ))}
      </Select>

      <Label htmlFor="budget-period-year" className="sr-only">
        {tr('Năm')}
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

      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={tr('Tháng sau')}
        disabled={!next}
        onClick={() => {
          if (next) onChange(next.year, next.month);
        }}
      >
        <ChevronRight className="size-4" aria-hidden="true" />
      </Button>
    </section>
  );
}
