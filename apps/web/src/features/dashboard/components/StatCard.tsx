import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router';
import { InfoTooltip } from '@/components/ui/info-tooltip';
import { cn } from '@/lib/utils';
import type { KpiTone } from '../types';

const CARD_TONE: Record<KpiTone, string> = {
  income: 'kpi-income',
  expense: 'kpi-expense',
  savings: 'kpi-savings',
  budget: 'kpi-budget',
};

const ICON_TONE: Record<KpiTone, string> = {
  income: 'kpi-icon-income',
  expense: 'kpi-icon-expense',
  savings: 'kpi-icon-savings',
  budget: 'kpi-icon-budget',
};

export interface StatCardProps {
  tone: KpiTone;
  label: string;
  value: string;
  icon: LucideIcon;
  deltaPct?: number;
  budgetProgress?: { pct: number };
  /** Module the figure comes from; the whole card becomes a link to it. */
  to?: string;
  /** How the figure is computed, behind an (i) button in the card's corner. */
  info?: ReactNode;
}

export function StatCard({
  tone,
  label,
  value,
  icon: Icon,
  deltaPct,
  budgetProgress,
  to,
  info,
}: StatCardProps) {
  const className = cn(
    'relative flex h-full min-h-[126px] flex-col justify-center overflow-hidden rounded-card px-4 py-4 shadow-card sm:px-5',
    CARD_TONE[tone],
    to &&
      'transition-shadow hover:shadow-card-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[rgba(79,125,243,0.22)]',
  );
  const content = (
    <div className="flex items-start gap-3">
      <span
        className={cn(
          'flex size-11 shrink-0 items-center justify-center rounded-inner text-white sm:size-12',
          ICON_TONE[tone],
        )}
        aria-hidden="true"
      >
        <Icon className="size-[23px]" strokeWidth={1.9} />
      </span>

      <div className="min-w-0 flex-1">
        <p
          className={cn(
            'text-[12.5px] font-semibold leading-[18px] text-navy-900/85',
            info && 'pr-6',
          )}
        >
          {label}
        </p>
        <p className="mt-0.5 whitespace-nowrap font-display text-[20px] font-extrabold leading-7 tracking-[-0.015em] text-navy-950 tabular-nums 3xl:text-[23px]">
          {value}
        </p>

        {deltaPct !== undefined && (
          <p className="mt-1.5 flex items-center gap-1 whitespace-nowrap text-[11px] font-semibold leading-4 text-success-text">
            <ArrowUpRight className="size-3.5 shrink-0" strokeWidth={2.4} aria-hidden="true" />
            <span className="tabular-nums">+{deltaPct}%</span>
            <span className="font-medium text-navy-900/70">so với tháng trước</span>
          </p>
        )}

        {budgetProgress && (
          <div className="mt-3 flex items-center gap-2.5">
            <div
              role="progressbar"
              aria-label={`Đã dùng ${budgetProgress.pct}% ngân sách tháng`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={budgetProgress.pct}
              className="h-2 min-w-0 flex-1 overflow-hidden rounded-pill bg-white/70"
            >
              <div
                className="budget-progress h-full rounded-pill"
                style={{ width: `${budgetProgress.pct}%` }}
              />
            </div>
            <span className="shrink-0 font-display text-[13px] font-bold text-navy-950 tabular-nums">
              {budgetProgress.pct}%
            </span>
          </div>
        )}
      </div>
    </div>
  );

  const card = to ? (
    <Link to={to} className={className}>
      {content}
    </Link>
  ) : (
    <article className={className}>{content}</article>
  );
  if (!info) return card;

  // The (i) sits beside the card, not inside it: a button cannot live in a link, and the card clips.
  return (
    <div className="relative">
      {card}
      <InfoTooltip label={`Giải thích: ${label}`} className="absolute right-2 top-2 z-10">
        {info}
      </InfoTooltip>
    </div>
  );
}
