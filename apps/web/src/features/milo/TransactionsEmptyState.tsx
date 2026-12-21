import type { ReactNode } from 'react';
import { MiloMascot } from '@/components/milo/MiloMascot';
import { cn } from '@/lib/utils';

export interface TransactionsEmptyStateProps {
  title?: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

/**
 * Example integration #1 — empty state for a transaction list with no entries.
 * Milo is curled up asleep until the first transaction arrives.
 */
export function TransactionsEmptyState({
  title = 'Chưa có giao dịch nào',
  description = 'Khi bạn thêm khoản chi, khoản thu hoặc khoản nạp tiết kiệm đầu tiên, lịch sử giao dịch sẽ hiện ở đây.',
  action,
  className,
}: TransactionsEmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-4 rounded-inner border border-dashed border-border-strong bg-surface-subtle px-5 py-8 text-center sm:flex-row sm:gap-5 sm:text-left',
        className,
      )}
    >
      <MiloMascot mood="sleeping" size="md" className="shrink-0" />
      <div className="min-w-0 max-w-md">
        <p className="font-display text-[16px] font-bold leading-6 tracking-[-0.01em] text-navy-950">
          {title}
        </p>
        <p className="mt-1 text-[12.5px] leading-5 text-text-secondary">{description}</p>
        {action ? <div className="mt-3">{action}</div> : null}
      </div>
    </div>
  );
}
