import { tr } from '@/lib/i18n';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { InfoTooltip } from '@/components/ui/info-tooltip';
import { cn } from '@/lib/utils';
import { formatVnd } from '../format';
import type { DashboardKpis } from '../types';

/** How each figure is computed, shown behind the (i) button next to it. */
export type KpiInfo = Record<'income' | 'expense' | 'savings' | 'budget' | 'noBudget', string>;

interface MonthSummaryProps {
  kpis: DashboardKpis;
  info: KpiInfo;
}

function Delta({ value, goodWhenUp }: { value: number; goodWhenUp: boolean }) {
  const good = value === 0 || value > 0 === goodWhenUp;
  return (
    <span className="text-[12px] leading-4 text-text-secondary">
      <span
        className={cn(
          'font-semibold tabular-nums',
          good ? 'text-success-text' : 'text-warning-text',
        )}
      >
        {value < 0 ? '−' : '+'}
        {Math.abs(value)}%
      </span>{' '}
      <span>{tr('so với tháng trước')}</span>
    </span>
  );
}

interface LedgerRowProps {
  label: string;
  amount: number;
  to: string;
  info: string;
  deltaPct?: number;
  goodWhenUp?: boolean;
  tone?: string;
  /** The bottom line of the sum: closed with an ink rule, like a ledger total. */
  total?: boolean;
}

function LedgerRow({
  label,
  amount,
  to,
  info,
  deltaPct,
  goodWhenUp = true,
  tone = 'text-navy-950',
  total = false,
}: LedgerRowProps) {
  return (
    <div
      className={cn(
        'flex items-center gap-1 pr-3 sm:pr-4',
        total ? 'border-t-2 border-navy-950' : 'border-t border-border first:border-t-0',
      )}
    >
      <Link
        to={to}
        className="flex min-h-[60px] min-w-0 flex-1 items-center justify-between gap-3 py-2 pl-4 transition-colors hover:bg-surface-subtle sm:pl-5"
      >
        <span className="flex min-w-0 flex-col">
          <span
            className={cn(
              'text-[13.5px] leading-5 text-navy-950',
              total ? 'font-semibold' : 'font-medium',
            )}
          >
            {label}
          </span>
          {deltaPct !== undefined ? <Delta value={deltaPct} goodWhenUp={goodWhenUp} /> : null}
        </span>
        <span
          className={cn(
            'shrink-0 font-display font-bold tabular-nums tracking-[-0.015em]',
            total ? 'text-[20px]' : 'text-[17px]',
            total && amount < 0 ? 'text-danger-text' : tone,
          )}
        >
          {formatVnd(amount)}
        </span>
      </Link>
      <InfoTooltip label={tr('Giải thích: {0}', label)}>{info}</InfoTooltip>
    </div>
  );
}

/**
 * The Dashboard's one lead panel. What is left to spend leads; income, spending and what
 * remains sit beside it as a three-line sum, because that is how the last figure is made.
 */
export function MonthSummary({ kpis, info }: MonthSummaryProps) {
  const { budget } = kpis;
  const overspent = budget !== null && budget.remaining < 0;

  let budgetNote: ReactNode;
  if (!budget) {
    budgetNote = tr('Đặt mức chi cho từng danh mục để biết tháng này còn được chi bao nhiêu.');
  } else if (overspent) {
    budgetNote = tr('Đã dùng {0}% và chi vượt ngân sách tháng này.', budget.usedPct);
  } else {
    budgetNote = tr('Đã dùng {0}% ngân sách tháng này.', budget.usedPct);
  }

  return (
    <section
      aria-label={tr('Tóm tắt tài chính tháng này')}
      className="grid rounded-card border border-border bg-card lg:grid-cols-2"
    >
      <div className="relative border-b border-border lg:border-b-0 lg:border-r">
        <Link
          to="/budgets"
          className="flex h-full flex-col justify-center rounded-t-card px-4 py-5 transition-colors hover:bg-surface-subtle sm:px-5 lg:rounded-l-card lg:rounded-tr-none"
        >
          <span className="text-[13.5px] font-medium leading-5 text-text-secondary">
            {tr('Ngân sách còn lại')}
          </span>
          <span
            className={cn(
              'mt-1 font-display text-[34px] font-bold leading-[42px] tracking-[-0.03em] tabular-nums sm:text-[42px] sm:leading-[50px]',
              overspent ? 'text-danger-text' : 'text-navy-950',
            )}
          >
            {budget ? formatVnd(budget.remaining) : tr('Chưa đặt')}
          </span>
          {budget ? (
            <span
              role="progressbar"
              aria-label={tr('Đã dùng {0}% ngân sách tháng', budget.usedPct)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={budget.usedPct}
              className="mt-3 block h-2 max-w-[420px] overflow-hidden rounded-full bg-surface-track"
            >
              <span
                className={cn('block h-full rounded-full', overspent ? 'bg-danger' : 'bg-primary')}
                style={{ width: `${budget.usedPct}%` }}
              />
            </span>
          ) : null}
          <span className="mt-2 max-w-[420px] text-[12.5px] leading-5 text-text-secondary">
            {budgetNote}
          </span>
        </Link>
        <InfoTooltip
          label={tr('Giải thích: Ngân sách còn lại')}
          className="absolute right-3 top-3 z-10 sm:right-4"
        >
          {budget ? info.budget : info.noBudget}
        </InfoTooltip>
      </div>

      <div className="flex flex-col justify-center">
        <LedgerRow
          label={tr('Thu nhập')}
          amount={kpis.income.amount}
          deltaPct={kpis.income.deltaPct}
          to="/transactions?type=INCOME"
          info={info.income}
          tone="text-income"
        />
        <LedgerRow
          label={tr('Chi tiêu')}
          amount={kpis.expense.amount}
          deltaPct={kpis.expense.deltaPct}
          goodWhenUp={false}
          to="/transactions?type=EXPENSE"
          info={info.expense}
          tone="text-expense"
        />
        <LedgerRow
          label={tr('Tiết kiệm')}
          amount={kpis.savings.amount}
          deltaPct={kpis.savings.deltaPct}
          to="/financial"
          info={info.savings}
          total
        />
      </div>
    </section>
  );
}
