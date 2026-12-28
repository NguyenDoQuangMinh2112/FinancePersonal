import { tr } from '@/lib/i18n';
import { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import type { AiInsightsResponse } from '@finmate/contracts';
import { MiloLoader } from '@/components/milo/MiloLoader';
import { MiloMascot } from '@/components/milo/MiloMascot';
import { Button } from '@/components/ui/button';
import { apiRequest, getApiErrorMessage } from '@/lib/api-client';

export interface MiloInsightCardProps {
  /** Month in `YYYY-MM`; omitted = the current month on the server. */
  month: string;
  /** Button label, e.g. "Milo phân tích tháng này". */
  label?: string;
}

/**
 * "Milo phân tích" block: a button the user presses (never auto-runs, so no
 * background LLM calls). The server caches by dataHash, so pressing again on
 * unchanged data costs 0 LLM calls.
 */
export function MiloInsightCard({
  month,
  label = tr('Milo phân tích tháng này'),
}: MiloInsightCardProps) {
  const [data, setData] = useState<AiInsightsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiRequest<AiInsightsResponse>('/reports/ai-insights', {
        method: 'POST',
        body: { month },
      });
      setData(result);
    } catch (err) {
      setError(
        getApiErrorMessage(err, tr('Milo chưa phân tích được tháng này. Bạn thử lại sau nhé!')),
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <section
      aria-label={tr('Milo phân tích')}
      className="rounded-card border border-border bg-card p-4 sm:px-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-[15px] font-bold leading-6 text-navy-950">
            {tr('Milo phân tích')}
          </h2>
          <p className="text-[12px] leading-[18px] text-text-secondary">
            {tr('Nhận xét tháng {0} từ số liệu thật, có cache theo dữ liệu.', month)}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void run()}
          disabled={loading}
        >
          <MessageCircle className="size-4" aria-hidden="true" />
          {loading ? tr('Đang phân tích...') : label}
        </Button>
      </div>

      {loading ? (
        <div className="mt-3">
          <MiloLoader variant="chat" message={tr('Milo đang phân tích dòng tiền...')} />
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="mt-3 text-[12px] text-danger-text">
          {error}
        </p>
      ) : null}

      {data && !loading ? (
        <div className="mt-3 flex items-start gap-3 border-t border-border pt-3">
          <MiloMascot mood={data.miloMood} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold leading-5 text-navy-950">{data.headline}</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[12.5px] leading-5 text-text-secondary">
              {data.highlights.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
            <p className="mt-3 text-[12.5px] font-semibold text-navy-950">
              {tr('Gợi ý điều chỉnh')}
            </p>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-[12.5px] leading-5 text-text-secondary">
              {data.actionableTips.map((tip, index) => (
                <li key={index}>{tip}</li>
              ))}
            </ul>
            {data.cached ? (
              <p className="mt-2 text-[11px] text-text-tertiary">
                {tr('Kết quả đã lưu cho dữ liệu này (không tốn lượt AI mới).')}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
