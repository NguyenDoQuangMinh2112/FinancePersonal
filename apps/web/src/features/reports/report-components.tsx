import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { MonthlyReportDto } from '@finmate/contracts';
import { Button } from '@/components/ui/button';
import { InfoTooltip } from '@/components/ui/info-tooltip';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import {
  MAX_BUDGET_YEAR,
  MIN_BUDGET_YEAR,
  nextBudgetPeriod,
  previousBudgetPeriod,
} from '@/features/budget/monthly-budget-format';
import { barPercent, formatPercent } from '@/features/goals/format';
import { formatVndMoney } from '@/features/transactions/format';
import { cn } from '@/lib/utils';
import { formatSignedMoney, isNegativeMoney } from './report-format';

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);
const YEARS = Array.from(
  { length: MAX_BUDGET_YEAR - MIN_BUDGET_YEAR + 1 },
  (_, index) => MIN_BUDGET_YEAR + index,
);

export function ReportCard({
  title,
  titleId,
  info,
  action,
  children,
  className,
}: {
  title: string;
  titleId: string;
  /** How the card's figures are computed, behind an (i) button next to the title. */
  info?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-labelledby={titleId}
      className={cn('rounded-card border border-border bg-card p-4 shadow-card sm:p-5', className)}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-1">
          <h2
            id={titleId}
            className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
          >
            {title}
          </h2>
          {info ? <InfoTooltip label={`Giải thích: ${title}`}>{info}</InfoTooltip> : null}
        </div>
        {action}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

interface PeriodControlsProps {
  /** Monthly shows month + year; annual shows year only. */
  mode: 'monthly' | 'annual';
  year: number;
  month: number;
  onChange: (year: number, month: number) => void;
  idPrefix: string;
}

/** Month/year (or year-only) selector with previous/next buttons. */
export function PeriodControls({ mode, year, month, onChange, idPrefix }: PeriodControlsProps) {
  const monthly = mode === 'monthly';
  const previous = monthly
    ? previousBudgetPeriod({ year, month })
    : year > MIN_BUDGET_YEAR
      ? { year: year - 1, month }
      : null;
  const next = monthly
    ? nextBudgetPeriod({ year, month })
    : year < MAX_BUDGET_YEAR
      ? { year: year + 1, month }
      : null;

  return (
    <div className="flex flex-wrap items-end gap-2">
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={monthly ? 'Tháng trước' : 'Năm trước'}
        disabled={!previous}
        onClick={() => previous && onChange(previous.year, previous.month)}
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
      </Button>
      {monthly ? (
        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-month`} className="text-xs text-text-secondary">
            Tháng
          </Label>
          <Select
            id={`${idPrefix}-month`}
            value={String(month)}
            onChange={(event) => onChange(year, Number(event.target.value))}
            className="w-[118px]"
          >
            {MONTHS.map((value) => (
              <option key={value} value={value}>
                Tháng {value}
              </option>
            ))}
          </Select>
        </div>
      ) : null}
      <div className="space-y-1">
        <Label htmlFor={`${idPrefix}-year`} className="text-xs text-text-secondary">
          Năm
        </Label>
        <Select
          id={`${idPrefix}-year`}
          value={String(year)}
          onChange={(event) => onChange(Number(event.target.value), month)}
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
        aria-label={monthly ? 'Tháng sau' : 'Năm sau'}
        disabled={!next}
        onClick={() => next && onChange(next.year, next.month)}
      >
        <ChevronRight className="size-4" aria-hidden="true" />
      </Button>
    </div>
  );
}

/** Category allocation table (the accessible "view as table" of the spec's donut). */
export function CategoryTable({
  categories,
  caption,
}: {
  categories: MonthlyReportDto['categories'];
  caption: string;
}) {
  if (categories.length === 0) {
    return (
      <p className="py-4 text-center text-[12.5px] text-text-secondary">
        Chưa có chi tiêu trong kỳ này.
      </p>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] border-collapse text-left text-[12.5px]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-border text-[10.5px] font-semibold uppercase tracking-[0.04em] text-text-tertiary">
            <th scope="col" className="py-2 pr-3">
              Danh mục
            </th>
            <th scope="col" className="py-2 pr-3 text-right">
              Chi tiêu
            </th>
            <th scope="col" className="py-2 pr-3 text-right">
              Hoàn tiền
            </th>
            <th scope="col" className="py-2 pr-3 text-right">
              Chi tiêu ròng
            </th>
            <th scope="col" className="w-[160px] py-2">
              Tỷ trọng
            </th>
          </tr>
        </thead>
        <tbody>
          {categories.map((row) => (
            <tr key={row.category.id} className="border-b border-border last:border-0">
              <th scope="row" className="py-2.5 pr-3 font-semibold text-navy-950">
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: row.category.color ?? 'var(--blue-500)' }}
                  />
                  <span className="truncate">{row.category.name}</span>
                  {isNegativeMoney(row.netExpenses) ? (
                    <span className="shrink-0 rounded-pill bg-success-bg px-2 py-0.5 text-[10.5px] font-semibold text-success-text">
                      Hoàn tiền ròng
                    </span>
                  ) : null}
                </span>
              </th>
              <td className="py-2.5 pr-3 text-right tabular-nums text-text-secondary">
                {formatVndMoney(row.grossExpenses)}
              </td>
              <td className="py-2.5 pr-3 text-right tabular-nums text-text-secondary">
                {formatVndMoney(row.refunds)}
              </td>
              <td className="py-2.5 pr-3 text-right font-semibold tabular-nums text-navy-950">
                {formatVndMoney(row.netExpenses)}
              </td>
              <td className="py-2.5">
                <div className="flex items-center gap-2">
                  <div
                    aria-hidden="true"
                    className="h-2 flex-1 overflow-hidden rounded-pill bg-surface-track"
                  >
                    <div
                      className="h-full rounded-pill bg-primary"
                      style={{ width: `${barPercent(row.sharePercent)}%` }}
                    />
                  </div>
                  <span className="w-12 text-right tabular-nums text-text-secondary">
                    {formatPercent(row.sharePercent)}
                  </span>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * 12-month net cash flow columns (surplus blue up, deficit coral down). Each bar
 * is a button so the chart doubles as a month switcher.
 */
export function NetCashFlowBars({
  months,
  year,
  selectedMonth,
  onSelect,
}: {
  months: ReadonlyArray<{ month: number; netCashFlow: string }>;
  year: number;
  selectedMonth?: number;
  onSelect: (month: number) => void;
}) {
  // Display scaling only: bar heights never feed back into any money figure.
  const magnitudes = months.map((point) => Math.abs(Number(point.netCashFlow)) || 0);
  const max = Math.max(...magnitudes, 0);

  return (
    <div className="flex h-44 items-stretch gap-1 sm:gap-2">
      {months.map((point, index) => {
        const height = max > 0 ? Math.max(2, ((magnitudes[index] ?? 0) / max) * 100) : 0;
        const negative = isNegativeMoney(point.netCashFlow);
        const selected = point.month === selectedMonth;
        return (
          <button
            key={point.month}
            type="button"
            aria-label={`Tháng ${point.month}/${year}: dòng tiền ròng ${formatSignedMoney(point.netCashFlow)}`}
            aria-pressed={selectedMonth === undefined ? undefined : selected}
            onClick={() => onSelect(point.month)}
            className={cn(
              'group flex min-w-0 flex-1 flex-col rounded-inner px-0.5 pb-1 transition-colors hover:bg-surface-hover',
              selected && 'bg-info-bg',
            )}
          >
            <span className="flex flex-1 items-end justify-center">
              {!negative && height > 0 ? (
                <span
                  className={cn(
                    'w-full max-w-6 rounded-t-[4px] bg-primary',
                    !selected && 'opacity-80',
                  )}
                  style={{ height: `${height}%` }}
                />
              ) : null}
            </span>
            <span aria-hidden="true" className="h-px w-full bg-border" />
            <span className="flex flex-1 items-start justify-center">
              {negative ? (
                <span
                  className={cn(
                    'w-full max-w-6 rounded-b-[4px] bg-danger',
                    !selected && 'opacity-80',
                  )}
                  style={{ height: `${height}%` }}
                />
              ) : null}
            </span>
            <span
              aria-hidden="true"
              className={cn(
                'mt-1 text-center text-[10.5px] font-semibold text-text-tertiary',
                selected && 'text-primary',
              )}
            >
              T{point.month}
            </span>
          </button>
        );
      })}
    </div>
  );
}
