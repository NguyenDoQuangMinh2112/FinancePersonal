import { tr } from '@/lib/i18n';
import type { ReactNode } from 'react';
import { InfoTooltip } from '@/components/ui/info-tooltip';
import { cn } from '@/lib/utils';

interface SummaryTileProps {
  label: string;
  value: string;
  hint?: string;
  /** How the value is computed, behind an (i) button next to the label. */
  info?: ReactNode;
  progress?: { pct: number; label: string };
  /**
   * `card` stands alone. `cell` and `lead` have no border: put them in one bordered panel whose
   * dividers separate them, with `lead` for the figure the page is about.
   */
  variant?: 'card' | 'cell' | 'lead';
  /** Unused since every page shares one look; kept until calendar and shopping stop passing it. */
  tone?: 'calendar' | 'shopping';
}

const VARIANT_STYLES = {
  card: {
    box: 'rounded-card border border-border bg-card p-4',
    value: 'text-[20px] leading-7 tracking-[-0.015em]',
  },
  cell: { box: 'p-4 sm:px-5', value: 'text-[17px] leading-6 tracking-[-0.01em]' },
  lead: {
    box: 'p-4 sm:px-5',
    value: 'text-[28px] leading-9 tracking-[-0.02em] sm:text-[32px] sm:leading-10',
  },
};

/** One labelled figure in a page overview: a standalone card, or a cell of a shared panel. */
export function SummaryTile({
  label,
  value,
  hint,
  info,
  progress,
  variant = 'card',
}: SummaryTileProps) {
  const barPct = progress ? Math.min(100, Math.max(0, progress.pct)) : 0;
  const styles = VARIANT_STYLES[variant];
  const labelText = (
    <p className="text-[12px] font-medium leading-4 text-text-secondary">{label}</p>
  );
  return (
    <div className={cn('min-w-0', styles.box)}>
      {info ? (
        <div className="flex items-center gap-1">
          {labelText}
          {/* -my-1: the 24px button must not make this tile taller than its neighbours. */}
          <InfoTooltip label={tr('Giải thích: {0}', label)} className="-my-1">
            {info}
          </InfoTooltip>
        </div>
      ) : (
        labelText
      )}
      <p
        className={cn(
          'mt-1 break-words font-display font-bold text-navy-950 tabular-nums',
          styles.value,
        )}
      >
        {value}
      </p>
      {progress ? (
        <div
          role="progressbar"
          aria-label={progress.label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={barPct}
          className="mt-2 h-2 w-full overflow-hidden rounded-full bg-surface-track"
        >
          <div className="h-full rounded-full bg-success" style={{ width: `${barPct}%` }} />
        </div>
      ) : null}
      {hint ? <p className="mt-1.5 text-[11.5px] leading-4 text-text-secondary">{hint}</p> : null}
    </div>
  );
}
