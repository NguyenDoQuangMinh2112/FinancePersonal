import { tr } from '@/lib/i18n';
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
import { formatSignedMoney, isNegativeMoney, isZeroMoney } from './report-format';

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
      // min-w-0: as a grid item, wide tables must scroll inside the card, not widen the page.
      className={cn('min-w-0 rounded-card border border-border bg-card p-4 sm:p-5', className)}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-1">
          <h2
            id={titleId}
            className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
          >
            {title}
          </h2>
          {info ? <InfoTooltip label={tr('Giải thích: {0}', title)}>{info}</InfoTooltip> : null}
        </div>
        {action}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export interface SummaryFigure {
  label: string;
  value: ReactNode;
  hint?: string;
  /** How the figure is computed, behind an (i) button next to the label. */
  info?: string;
  /** Text colour class; only for a real state (surplus, deficit). */
  tone?: string;
  progress?: { pct: number; label: string; barClass: string };
}

function FigureLabel({ label, info }: Pick<SummaryFigure, 'label' | 'info'>) {
  return (
    <dt className="flex items-center gap-1 text-[12.5px] font-medium leading-5 text-text-secondary">
      {label}
      {info ? <InfoTooltip label={tr('Giải thích: {0}', label)}>{info}</InfoTooltip> : null}
    </dt>
  );
}

/**
 * Overview of a period laid out like a statement: the figure the page is about on
 * one side, the figures behind it as ledger rows on the other (two columns of rows
 * on wide screens, unless the panel sits in a `narrow` column itself).
 */
export function SummaryPanel({
  label,
  lead,
  figures,
  narrow = false,
}: {
  label: string;
  lead: SummaryFigure;
  figures: ReadonlyArray<SummaryFigure>;
  narrow?: boolean;
}) {
  return (
    <section
      aria-label={label}
      className={cn(
        'grid divide-y divide-border rounded-card border border-border bg-card md:grid-cols-[2fr_3fr] md:divide-x md:divide-y-0',
        !narrow && 'xl:grid-cols-[1fr_2fr]',
      )}
    >
      <dl className="flex flex-col justify-center p-4 sm:p-5">
        <FigureLabel label={lead.label} info={lead.info} />
        <dd
          className={cn(
            'mt-1 font-display text-[28px] font-bold leading-9 tracking-[-0.02em] tabular-nums sm:text-[32px] sm:leading-10',
            lead.tone ?? 'text-navy-950',
          )}
        >
          {lead.value}
        </dd>
        {lead.hint ? (
          <dd className="mt-1 text-[12.5px] leading-5 text-text-secondary">{lead.hint}</dd>
        ) : null}
      </dl>
      <dl className={cn('px-4 sm:px-5', !narrow && 'xl:grid xl:grid-cols-2 xl:gap-x-8')}>
        {figures.map(({ label: figureLabel, value, hint, info, tone, progress }) => (
          <div
            key={figureLabel}
            className={cn(
              'flex flex-wrap content-start items-center justify-between gap-x-4 border-t border-border py-2.5 first:border-t-0',
              // Two columns: figure 2 is in the top row, so no line above it; an odd last one spans both.
              !narrow && 'xl:nth-2:border-t-0 xl:last:odd:col-span-2',
            )}
          >
            <FigureLabel label={figureLabel} info={info} />
            <dd
              className={cn(
                'ml-auto text-right text-[15px] font-semibold leading-6 tabular-nums',
                tone ?? 'text-navy-950',
              )}
            >
              {value}
            </dd>
            {progress ? (
              <dd className="mt-1.5 w-full">
                <div
                  role="progressbar"
                  aria-label={progress.label}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progress.pct}
                  className="h-1.5 w-full overflow-hidden rounded-full bg-surface-track"
                >
                  <div
                    className={cn('h-full rounded-full', progress.barClass)}
                    style={{ width: `${progress.pct}%` }}
                  />
                </div>
              </dd>
            ) : null}
            {hint ? (
              <dd className="mt-0.5 w-full text-[12px] leading-[18px] text-text-secondary">
                {hint}
              </dd>
            ) : null}
          </div>
        ))}
      </dl>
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
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={monthly ? tr('Tháng trước') : tr('Năm trước')}
        disabled={!previous}
        onClick={() => previous && onChange(previous.year, previous.month)}
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
      </Button>
      {monthly ? (
        <div>
          {/* The options already read "Tháng 12" and "2026", so the labels stay out of the toolbar row. */}
          <Label htmlFor={`${idPrefix}-month`} className="sr-only">
            {tr('Tháng')}
          </Label>
          <Select
            id={`${idPrefix}-month`}
            value={String(month)}
            onChange={(event) => onChange(year, Number(event.target.value))}
            className="w-[118px]"
          >
            {MONTHS.map((value) => (
              <option key={value} value={value}>
                {tr('Tháng {0}', value)}
              </option>
            ))}
          </Select>
        </div>
      ) : null}
      <div>
        <Label htmlFor={`${idPrefix}-year`} className="sr-only">
          {tr('Năm')}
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
        aria-label={monthly ? tr('Tháng sau') : tr('Năm sau')}
        disabled={!next}
        onClick={() => next && onChange(next.year, next.month)}
      >
        <ChevronRight className="size-4" aria-hidden="true" />
      </Button>
    </div>
  );
}

/**
 * Category allocation table (the accessible "view as table" of the spec's donut).
 * On phones the gross and refund columns fold into a line under the name, shown only
 * when there is a refund: without one, gross and net are the same figure.
 */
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
        {tr('Chưa có chi tiêu trong kỳ này.')}
      </p>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-[12.5px] sm:min-w-[480px]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-border text-[11.5px] font-semibold text-text-secondary">
            <th scope="col" className="py-2 pr-3">
              {tr('Danh mục')}
            </th>
            <th scope="col" className="hidden py-2 pr-3 text-right sm:table-cell">
              {tr('Chi tiêu')}
            </th>
            <th scope="col" className="hidden py-2 pr-3 text-right sm:table-cell">
              {tr('Hoàn tiền')}
            </th>
            <th scope="col" className="py-2 pr-3 text-right">
              {tr('Chi tiêu ròng')}
            </th>
            <th scope="col" className="py-2 text-right sm:w-[140px] sm:text-left">
              {tr('Tỷ trọng')}
            </th>
          </tr>
        </thead>
        <tbody>
          {categories.map((row) => (
            <tr key={row.category.id} className="border-b border-border last:border-0">
              <th scope="row" className="py-2.5 pr-3 font-semibold text-navy-950">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: row.category.color ?? 'var(--category-other)' }}
                    />
                    {row.category.name}
                  </span>
                  {isNegativeMoney(row.netExpenses) ? (
                    <span className="shrink-0 rounded-control bg-success-bg px-2 py-0.5 text-[11px] font-semibold text-success-text">
                      {tr('Hoàn tiền ròng')}
                    </span>
                  ) : null}
                </span>
                {isZeroMoney(row.refunds) ? null : (
                  <span className="mt-0.5 block text-[11.5px] font-normal tabular-nums text-text-secondary sm:hidden">
                    {tr(
                      'Chi {0} · Hoàn {1}',
                      formatVndMoney(row.grossExpenses),
                      formatVndMoney(row.refunds),
                    )}
                  </span>
                )}
              </th>
              <td className="hidden py-2.5 pr-3 text-right tabular-nums text-text-secondary sm:table-cell">
                {formatVndMoney(row.grossExpenses)}
              </td>
              <td className="hidden py-2.5 pr-3 text-right tabular-nums text-text-secondary sm:table-cell">
                {formatVndMoney(row.refunds)}
              </td>
              <td className="py-2.5 pr-3 text-right font-semibold tabular-nums text-navy-950">
                {formatVndMoney(row.netExpenses)}
              </td>
              <td className="py-2.5">
                <div className="flex items-center justify-end gap-2">
                  <div
                    aria-hidden="true"
                    className="hidden h-1.5 flex-1 overflow-hidden rounded-full bg-surface-track sm:block"
                  >
                    <div
                      className="h-full rounded-full bg-chart-expense"
                      style={{ width: `${barPercent(row.sharePercent)}%` }}
                    />
                  </div>
                  <span className="w-12 text-right tabular-nums text-text-secondary">
                    {row.sharePercent === null ? '-' : formatPercent(row.sharePercent)}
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
 * 12-month net cash flow columns (surplus up, deficit down). Each bar is a button
 * named with its month and amount, so the chart doubles as a month switcher.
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
  // The half below the baseline only takes space in a year that has a deficit month.
  const hasDeficit = months.some((point) => isNegativeMoney(point.netCashFlow));

  return (
    <>
      <div
        className={cn('flex items-stretch gap-1 sm:gap-2', hasDeficit ? 'h-44' : 'h-32 sm:h-36')}
      >
        {months.map((point, index) => {
          const height = max > 0 ? Math.max(2, ((magnitudes[index] ?? 0) / max) * 100) : 0;
          const negative = isNegativeMoney(point.netCashFlow);
          const selected = point.month === selectedMonth;
          return (
            <button
              key={point.month}
              type="button"
              aria-label={tr(
                'Tháng {0}/{1}: dòng tiền ròng {2}',
                point.month,
                year,
                formatSignedMoney(point.netCashFlow),
              )}
              aria-pressed={selectedMonth === undefined ? undefined : selected}
              onClick={() => onSelect(point.month)}
              className={cn(
                'flex min-w-0 flex-1 flex-col rounded-inner px-0.5 pb-1 transition-colors hover:bg-surface-hover',
                selected && 'bg-info-bg',
              )}
            >
              <span className="flex flex-1 items-end justify-center">
                {!negative && height > 0 ? (
                  <span
                    className="w-full max-w-6 rounded-t-sm bg-chart-income"
                    style={{ height: `${height}%` }}
                  />
                ) : null}
              </span>
              <span aria-hidden="true" className="h-px w-full bg-input" />
              {hasDeficit ? (
                <span className="flex flex-1 items-start justify-center">
                  {negative ? (
                    <span
                      className="w-full max-w-6 rounded-b-sm bg-chart-expense"
                      style={{ height: `${height}%` }}
                    />
                  ) : null}
                </span>
              ) : null}
              <span
                aria-hidden="true"
                className={cn(
                  'mt-1 text-center text-[11px] font-semibold text-text-tertiary',
                  selected && 'text-info-text',
                )}
              >
                T{point.month}
              </span>
            </button>
          );
        })}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-text-secondary">
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 rounded-full bg-chart-income" />
          {tr('Tháng dư tiền')}
        </li>
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 rounded-full bg-chart-expense" />
          {tr('Tháng chi nhiều hơn thu')}
        </li>
      </ul>
    </>
  );
}
