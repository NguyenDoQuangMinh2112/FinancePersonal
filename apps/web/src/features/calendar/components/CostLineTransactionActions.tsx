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
    // One line with the row's delete button: under the figures on small screens, beside them from lg.
    <div className="min-w-0 basis-[calc(100%-56px)] lg:max-w-[52%] lg:basis-auto">
      {transaction ? (
        <div className="flex items-center gap-2 rounded-inner bg-surface-subtle py-1 pl-3 pr-1 text-[11.5px] text-text-secondary">
          <Link2 className="size-3.5 shrink-0 text-success-text" aria-hidden="true" />
          <div className="flex min-w-0 flex-1 flex-wrap gap-x-2">
            <span className="max-sm:sr-only">Đã liên kết:</span>
            <Link
              to={`/transactions/${transaction.id}`}
              className="font-semibold text-primary hover:underline"
            >
              {transaction.description}
            </Link>
            <span className="tabular-nums">
              {formatVndMoney(transaction.amount)} ·{' '}
              {formatDateDisplay(transaction.transactionDate)} · {transaction.account.name}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setUnlinkError(null);
              setOpen('unlink');
            }}
            aria-label={`Bỏ liên kết giao dịch của ${line.title}`}
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-control px-2 font-semibold text-text-secondary transition-colors hover:bg-danger-bg hover:text-danger-text lg:min-h-10"
          >
            <Link2Off className="size-3.5" aria-hidden="true" />
            <span className="max-sm:sr-only">Bỏ liên kết</span>
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-1 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setOpen('create')}
            aria-label={`Tạo giao dịch cho ${line.title}`}
          >
            <Plus className="size-4 max-sm:hidden" aria-hidden="true" />
            Tạo giao dịch
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setOpen('link')}
            aria-label={`Liên kết giao dịch có sẵn cho ${line.title}`}
          >
            <Link2 className="size-4 max-sm:hidden" aria-hidden="true" />
            <span>
              Liên kết<span className="max-sm:hidden"> giao dịch có sẵn</span>
            </span>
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
