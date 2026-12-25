import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface DashboardCardProps {
  title: string;
  /** Link or control on the title line. */
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** Flat Dashboard module: the title sits on a hairline ledger rule, content follows below it. */
export function DashboardCard({ title, action, className, children }: DashboardCardProps) {
  return (
    <section
      className={cn(
        'flex flex-col rounded-card border border-border bg-card p-4 sm:p-5',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border pb-2">
        <h2 className="min-w-0 font-display text-[16px] font-bold leading-6 tracking-[-0.015em] text-navy-950">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
