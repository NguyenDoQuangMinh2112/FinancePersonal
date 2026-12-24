import { useState } from 'react';
import { Sparkles } from 'lucide-react';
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
}

/**
 * "Hỏi Milo" on one shopping item: a button the user presses, then a compact
 * card with the deterministic verdict (BUY_NOW / WAIT_NEXT_MONTH / SAVE_WEEKLY)
 * and Milo's 2-sentence advice. Never runs on its own.
 */
export function ShoppingMiloAdvice({ itemId, itemName }: ShoppingMiloAdviceProps) {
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
    <div className="mt-2">
      {!data && !loading ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-label={`Hỏi Milo về ${itemName}`}
          onClick={() => void run()}
          className="h-8 gap-1.5 px-2.5 text-[11.5px]"
        >
          <Sparkles className="size-3.5" aria-hidden="true" />
          Hỏi Milo
        </Button>
      ) : null}

      {loading ? <MiloLoader variant="chat" message="Milo đang đánh giá món này..." /> : null}

      {error ? (
        <p role="alert" className="mt-1 text-[11.5px] text-danger-text">
          {error}
        </p>
      ) : null}

      {data && !loading ? (
        <div className="mt-1 rounded-inner border border-[#72CDB1]/40 bg-[#FFF8EC] p-2.5">
          <div className="flex items-start gap-2">
            <MiloMascot mood={data.miloMood} size="sm" />
            <div className="min-w-0 flex-1">
              <span
                className={cn(
                  'inline-flex rounded-pill px-2 py-0.5 text-[10.5px] font-semibold',
                  VERDICT_META[data.verdict].badge,
                )}
              >
                {VERDICT_META[data.verdict].label}
              </span>
              <p className="mt-1 text-[11.5px] leading-4 text-[#172541]">{data.miloAdvice}</p>
              <p className="mt-1 text-[10.5px] text-[#172541]/65">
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
    </div>
  );
}
