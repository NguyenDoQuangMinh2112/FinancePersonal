import { tr } from '@/lib/i18n';
import type { ReactNode } from 'react';
import { MiloEmptyState } from '@/components/milo/MiloEmptyState';

export interface TransactionsEmptyStateProps {
  title?: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

/**
 * Example integration #1: empty state for a transaction list with no entries.
 * Milo is curled up asleep until the first transaction arrives.
 */
export function TransactionsEmptyState({
  title = tr('Chưa có giao dịch nào'),
  description = tr(
    'Khi bạn thêm khoản chi, khoản thu hoặc khoản nạp tiết kiệm đầu tiên, lịch sử giao dịch sẽ hiện ở đây.',
  ),
  action,
  className,
}: TransactionsEmptyStateProps) {
  return (
    <MiloEmptyState
      mood="sleeping"
      title={title}
      description={description}
      action={action}
      className={className}
    />
  );
}
