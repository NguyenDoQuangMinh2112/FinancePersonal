import type { ReactNode } from 'react';
import { InfoTooltip } from '@/components/ui/info-tooltip';
import { cn } from '@/lib/utils';

type SummaryTone = 'neutral' | 'goals' | 'savings' | 'calendar' | 'shopping';

interface SummaryTileProps {
  label: string;
  value: string;
  hint?: string;
  /** How the value is computed, behind an (i) button next to the label. */
  info?: ReactNode;
  progress?: { pct: number; label: string };
  /** Page-specific accent so the goals and savings overviews read differently. */
  tone?: SummaryTone;
}

const TONE_STYLES: Record<
  SummaryTone,
  { card: string; label: string; track: string; bar: string }
> = {
  neutral: {
    card: 'border-border bg-card',
    label: 'text-text-secondary',
    track: 'bg-surface-track',
    bar: 'bg-[linear-gradient(90deg,var(--mint-400)_0%,var(--success)_100%)]',
  },
  goals: {
    card: 'border-[#dcd6ff] bg-[linear-gradient(135deg,#ebe8ff_0%,#f8f6ff_100%)]',
    label: 'text-[#5b4bc4]',
    track: 'bg-white/70',
    bar: 'bg-[linear-gradient(90deg,var(--accent-purple)_0%,#f5a524_100%)]',
  },
  savings: {
    card: 'border-[#c2e9da] bg-[linear-gradient(135deg,#d9f5ea_0%,#f1fcf7_100%)]',
    label: 'text-success-text',
    track: 'bg-white/70',
    bar: 'bg-[linear-gradient(90deg,var(--mint-400)_0%,var(--success)_100%)]',
  },
  calendar: {
    card: 'border-[#f4d5bd] bg-[linear-gradient(135deg,#fff1df_0%,#fff9f2_100%)]',
    label: 'text-[#a55a08]',
    track: 'bg-white/70',
    bar: 'bg-[linear-gradient(90deg,#f6a524_0%,#e8763a_100%)]',
  },
  shopping: {
    card: 'border-[#f6c9c0] bg-[linear-gradient(135deg,#ffe5dd_0%,#fff5ef_100%)]',
    label: 'text-[#b4442f]',
    track: 'bg-white/70',
    bar: 'bg-[linear-gradient(90deg,#fb8b72_0%,#e2533f_100%)]',
  },
};

/** Compact overview tile used by the annual-goal and savings summary strips. */
export function SummaryTile({
  label,
  value,
  hint,
  info,
  progress,
  tone = 'neutral',
}: SummaryTileProps) {
  const barPct = progress ? Math.min(100, Math.max(0, progress.pct)) : 0;
  const styles = TONE_STYLES[tone];
  const labelText = (
    <p
      className={cn(
        'text-[11px] font-semibold uppercase leading-4 tracking-[0.05em]',
        styles.label,
      )}
    >
      {label}
    </p>
  );
  return (
    <div className={cn('rounded-card border p-4 shadow-card', styles.card)}>
      {info ? (
        <div className="flex items-center gap-1">
          {labelText}
          {/* -my-1: the 24px button must not make this tile taller than its neighbours. */}
          <InfoTooltip label={`Giải thích: ${label}`} className="-my-1">
            {info}
          </InfoTooltip>
        </div>
      ) : (
        labelText
      )}
      <p className="mt-1 font-display text-[20px] font-extrabold leading-7 tracking-[-0.015em] text-navy-950 tabular-nums">
        {value}
      </p>
      {progress ? (
        <div
          role="progressbar"
          aria-label={progress.label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={barPct}
          className={cn('mt-2 h-2 w-full overflow-hidden rounded-pill', styles.track)}
        >
          <div className={cn('h-full rounded-pill', styles.bar)} style={{ width: `${barPct}%` }} />
        </div>
      ) : null}
      {hint ? <p className="mt-1.5 text-[11.5px] leading-4 text-text-secondary">{hint}</p> : null}
    </div>
  );
}
