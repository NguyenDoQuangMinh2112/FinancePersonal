import type { ReactNode } from 'react';
import { MiloMascot } from '@/components/milo/MiloMascot';
import type { MiloMood } from '@/components/milo/milo-images';
import { cn } from '@/lib/utils';

export interface MiloEmptyStateProps {
  title: string;
  /** Explain the concept and what to do first (docs/DESIGN_SYSTEM.md §6 EmptyState). */
  description: ReactNode;
  /** The next step, usually the primary create button. */
  action?: ReactNode;
  mood?: MiloMood;
  className?: string;
}

/**
 * "Nothing here yet" state with Milo: for first-run moments only. A filter that matches nothing
 * is not a first run — show a plain message with "Xoá bộ lọc" there instead.
 */
export function MiloEmptyState({
  title,
  description,
  action,
  mood = 'sleeping',
  className,
}: MiloEmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-4 rounded-inner border border-dashed border-border-strong bg-surface-subtle px-5 py-8 text-center sm:flex-row sm:gap-5 sm:text-left',
        className,
      )}
    >
      <MiloMascot mood={mood} size="md" className="shrink-0" />
      <div className="min-w-0 max-w-md">
        <p className="font-display text-[16px] font-bold leading-6 tracking-[-0.01em] text-navy-950">
          {title}
        </p>
        <div className="mt-1 text-[12.5px] leading-5 text-text-secondary">{description}</div>
        {action ? <div className="mt-3">{action}</div> : null}
      </div>
    </div>
  );
}
