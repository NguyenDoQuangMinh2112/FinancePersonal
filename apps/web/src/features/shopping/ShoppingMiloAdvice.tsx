import { useState, type ReactNode } from 'react';
import { MessageCircle } from 'lucide-react';
import type { ShoppingAiEvaluateResponse } from '@finmate/contracts';
import { MiloLoader } from '@/components/milo/MiloLoader';
import { MiloMascot } from '@/components/milo/MiloMascot';
import { Button } from '@/components/ui/button';
import { apiRequest, getApiErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { formatVndMoney } from '@/features/transactions/format';

const VERDICT_META: Record<
  ShoppingAiEvaluateResponse['verdict'],
  { label: string; badge: string }
> = {
  BUY_NOW: { label: 'Mua được ngay', badge: 'bg-success-bg text-success-text' },
  WAIT_NEXT_MONTH: { label: 'Nên chờ tháng sau', badge: 'bg-warning-bg text-warning-text' },
  SAVE_WEEKLY: { label: 'Tích góp từng tuần', badge: 'bg-danger-bg text-danger-text' },
};

export interface ShoppingMiloAdviceProps {
  itemId: string;
  itemName: string;
  /** The item's other action buttons, kept in the same row as "Hỏi Milo". */
  children?: ReactNode;
}

/**
 * "Hỏi Milo" on one shopping item: a button the user presses, then a compact
 * card with the deterministic verdict (BUY_NOW / WAIT_NEXT_MONTH / SAVE_WEEKLY)
 * and Milo's 2-sentence advice. Never runs on its own.
 *
 * Renders two siblings for a wrapping flex row: the action row and, once asked,
 * the full-width answer below it.
 */
export function ShoppingMiloAdvice({ itemId, itemName, children }: ShoppingMiloAdviceProps) {
  const [data, setData] = useState<ShoppingAiEvaluateResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiRequest<ShoppingAiEvaluateResponse>(
        `/shopping-items/${itemId}/ai-evaluate`,
        { method: 'POST' },
      );
      setData(result);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Milo chưa đánh giá được món này lúc này.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <div className="flex shrink-0 items-center gap-1.5">
        {!data && !loading ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label={`Hỏi Milo về ${itemName}`}
            onClick={() => void run()}
            className="gap-1.5 px-2.5 text-[11.5px]"
          >
            <MessageCircle className="hidden size-3.5 sm:block" aria-hidden="true" />
            Hỏi Milo
          </Button>
        ) : null}
        {children}
      </div>

      {loading ? (
        <div className="basis-full">
          <MiloLoader variant="chat" message="Milo đang đánh giá món này..." />
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="basis-full text-[11.5px] text-danger-text">
          {error}
        </p>
      ) : null}

      {data && !loading ? (
        <div className="basis-full rounded-inner border border-border bg-surface-subtle p-2.5">
          <div className="flex items-start gap-2">
            <MiloMascot mood={data.miloMood} size="sm" />
            <div className="min-w-0 flex-1">
              <span
                className={cn(
                  'inline-flex rounded-control px-2 py-0.5 text-[11px] font-semibold',
                  VERDICT_META[data.verdict].badge,
                )}
              >
                {VERDICT_META[data.verdict].label}
              </span>
              <p className="mt-1 text-[11.5px] leading-4 text-navy-950">{data.miloAdvice}</p>
              <p className="mt-1 text-[11px] text-text-secondary">
                Giá {formatVndMoney(data.impactSummary.price)} · sau khi mua còn{' '}
                {formatVndMoney(data.impactSummary.balanceAfterPurchase)}
                {data.weeklySavingTarget
                  ? ` · tích ${formatVndMoney(data.weeklySavingTarget)}/tuần`
                  : ''}
              </p>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
