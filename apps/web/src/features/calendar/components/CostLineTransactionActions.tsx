import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Link2, Link2Off, Plus } from 'lucide-react';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { InfoTooltip } from '@/components/ui/info-tooltip';
import { Modal } from '@/features/goals/components/Modal';
import { invalidateTransactionQueries } from '@/features/transactions/api';
import { formatDateDisplay, formatVndMoney } from '@/features/transactions/format';
import { apiRequest, getApiErrorMessage } from '@/lib/api-client';
import type { EventCostLine } from '../types';
import {
  CostLineCreateTransactionDialog,
  CostLineLinkTransactionDialog,
} from './CostLineTransactionDialogs';

interface CostLineTransactionActionsProps {
  line: EventCostLine;
  timeZone: string;
  /** Shows the page toast after a successful ledger action. */
  onDone: (message: string) => void;
}

/**
 * API-mode ledger actions for one event cost line: record a new transaction,
 * link an existing expense, or unlink (with confirmation). Nothing touches the
 * ledger without an explicit click.
 */
export function CostLineTransactionActions({
  line,
  timeZone,
  onDone,
}: CostLineTransactionActionsProps) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState<'create' | 'link' | 'unlink' | null>(null);
  const [unlinking, setUnlinking] = useState(false);
  const [unlinkError, setUnlinkError] = useState<string | null>(null);
  const transaction = line.transaction;

  // Cost actuals, balances and the ledger all derive from the linked transaction.
  const finish = (message: string) => {
    setOpen(null);
    void invalidateTransactionQueries(queryClient);
    onDone(message);
  };

  const unlink = async () => {
    setUnlinking(true);
    setUnlinkError(null);
    try {
      await apiRequest(`/event-expenses/${line.id}/link`, { method: 'DELETE' });
      finish(`Đã bỏ liên kết giao dịch khỏi “${line.title}”.`);
    } catch (error) {
      setUnlinkError(getApiErrorMessage(error, 'Không thể bỏ liên kết. Vui lòng thử lại.'));
    } finally {
      setUnlinking(false);
    }
  };

  return (
    <div className="w-full basis-full pl-12">
      {transaction ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-inner bg-surface-subtle px-3 py-2 text-[11.5px] text-text-secondary">
          <Link2 className="size-3.5 shrink-0 text-success-text" aria-hidden="true" />
          <span>Đã liên kết:</span>
          <Link
            to={`/transactions/${transaction.id}`}
            className="font-semibold text-primary hover:underline"
          >
            {transaction.description}
          </Link>
          <span className="tabular-nums">
            {formatVndMoney(transaction.amount)} · {formatDateDisplay(transaction.transactionDate)}{' '}
            · {transaction.account.name}
          </span>
          <button
            type="button"
            onClick={() => {
              setUnlinkError(null);
              setOpen('unlink');
            }}
            aria-label={`Bỏ liên kết giao dịch của ${line.title}`}
            className="ml-auto inline-flex items-center gap-1 rounded-control px-1.5 py-0.5 font-semibold text-text-secondary transition-colors hover:bg-danger-bg hover:text-danger-text"
          >
            <Link2Off className="size-3.5" aria-hidden="true" />
            Bỏ liên kết
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setOpen('create')}
            aria-label={`Tạo giao dịch cho ${line.title}`}
          >
            <Plus className="size-4" aria-hidden="true" />
            Tạo giao dịch
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setOpen('link')}
            aria-label={`Liên kết giao dịch có sẵn cho ${line.title}`}
          >
            <Link2 className="size-4" aria-hidden="true" />
            Liên kết giao dịch có sẵn
          </Button>
          <InfoTooltip
            label={`Giải thích: ghi chi thực tế cho ${line.title}`}
            className="self-center"
          >
            “Tạo giao dịch” ghi một khoản chi mới và trừ vào số dư tài khoản. “Liên kết giao dịch có
            sẵn” dùng khoản chi bạn đã ghi trước đó nên số dư không đổi. Cách nào cũng được tính vào
            chi phí thực tế của khoản này.
          </InfoTooltip>
        </div>
      )}

      {open === 'create' ? (
        <CostLineCreateTransactionDialog
          line={line}
          timeZone={timeZone}
          onClose={() => setOpen(null)}
          onCreated={finish}
        />
      ) : null}
      {open === 'link' ? (
        <CostLineLinkTransactionDialog
          line={line}
          onClose={() => setOpen(null)}
          onLinked={finish}
        />
      ) : null}
      {open === 'unlink' && transaction ? (
        <Modal title="Bỏ liên kết giao dịch?" onClose={() => setOpen(null)}>
          <p className="text-sm leading-6 text-text-secondary">
            Giao dịch{' '}
            <span className="font-semibold text-navy-950">“{transaction.description}”</span> vẫn
            được giữ trong sổ giao dịch; khoản chi “{line.title}” sẽ không còn tính chi phí thực tế
            từ giao dịch này.
          </p>
          {unlinkError ? (
            <AlertBanner tone="danger" role="alert" className="mt-4">
              {unlinkError}
            </AlertBanner>
          ) : null}
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={() => setOpen(null)}>
              Giữ liên kết
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={unlinking}
              onClick={() => void unlink()}
            >
              {unlinking ? 'Đang bỏ liên kết…' : 'Bỏ liên kết'}
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
