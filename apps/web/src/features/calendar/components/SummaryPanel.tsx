import { cn } from '@/lib/utils';

interface SummaryFigure {
  label: string;
  value: string;
  hint: string;
  progress?: { pct: number; label: string; over?: boolean };
}

interface SummaryPanelProps {
  label: string;
  /** Four figures; the first one is the figure the page is about and is set larger. */
  figures: readonly [SummaryFigure, SummaryFigure, SummaryFigure, SummaryFigure];
}

/** One ledger panel for a page's figures. The 1px grid gaps draw the rules, so none stray on wrap. */
export function SummaryPanel({ label, figures }: SummaryPanelProps) {
  return (
    <section
      aria-label={label}
      className="overflow-hidden rounded-card border border-border bg-card"
    >
      <dl className="grid grid-cols-2 gap-px bg-border lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        {figures.map((figure, index) => (
          <div key={figure.label} className="min-w-0 bg-card p-3.5 sm:p-4">
            <dt className="text-[12px] font-medium leading-4 text-text-secondary">
              {figure.label}
            </dt>
            <dd
              className={cn(
                'mt-1 break-words font-display font-bold tracking-[-0.015em] text-navy-950 tabular-nums',
                index === 0
                  ? 'text-[20px] leading-7 sm:text-[26px] sm:leading-8'
                  : 'text-[16px] leading-7 sm:leading-8',
              )}
            >
              {figure.value}
            </dd>
            <dd className="mt-0.5 text-[12px] leading-4 text-text-secondary">{figure.hint}</dd>
            {figure.progress ? (
              <dd className="mt-2">
                <div
                  role="progressbar"
                  aria-label={figure.progress.label}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.min(100, figure.progress.pct)}
                  className="h-1.5 overflow-hidden rounded-full bg-surface-track"
                >
                  <div
                    className={cn(
                      'h-full rounded-full',
                      figure.progress.over ? 'bg-danger' : 'bg-success',
                    )}
                    style={{ width: `${Math.min(100, figure.progress.pct)}%` }}
                  />
                </div>
              </dd>
            ) : null}
          </div>
        ))}
      </dl>
    </section>
  );
}
