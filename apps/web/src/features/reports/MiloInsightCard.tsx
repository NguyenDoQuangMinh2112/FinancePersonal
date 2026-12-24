import { useState } from 'react';
import { Sparkles } from 'lucide-react';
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
 * "✨ Milo phân tích" block: a button the user presses (never auto-runs, so no
 * background LLM calls). The server caches by dataHash, so pressing again on
 * unchanged data costs 0 LLM calls.
 */
export function MiloInsightCard({
  month,
  label = 'Milo phân tích tháng này',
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
      setError(getApiErrorMessage(err, 'Milo chưa phân tích được tháng này. Bạn thử lại sau nhé!'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <section
      aria-label="Milo phân tích"
      className="rounded-card border border-[#72CDB1]/40 bg-[#FFF8EC] p-4 shadow-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="flex size-8 items-center justify-center rounded-full bg-[#72CDB1]/20 text-[#172541]"
          >
            <Sparkles className="size-4" />
          </span>
          <div>
            <p className="text-[13px] font-semibold text-[#172541]">Milo phân tích</p>
            <p className="text-[11.5px] text-[#172541]/70">
              Nhận xét tháng {month} từ số liệu thật, có cache theo dữ liệu.
            </p>
          </div>
        </div>
        <Button type="button" size="sm" onClick={() => void run()} disabled={loading}>
          <Sparkles className="size-4" aria-hidden="true" />
          {loading ? 'Đang phân tích...' : label}
        </Button>
      </div>

      {loading ? (
        <div className="mt-3">
          <MiloLoader variant="chat" message="Milo đang phân tích dòng tiền..." />
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="mt-3 text-[12px] text-danger-text">
          {error}
        </p>
      ) : null}

      {data && !loading ? (
        <div className="mt-3 flex items-start gap-3">
          <MiloMascot mood={data.miloMood} size="sm" />
          <div className="min-w-0 flex-1 space-y-2">
            <p className="text-[13px] font-semibold text-[#172541]">{data.headline}</p>
            <ul className="list-disc space-y-1 pl-4 text-[12px] leading-5 text-[#172541]/85">
              {data.highlights.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
            <div className="rounded-inner bg-white/70 p-2">
              <p className="text-[11px] font-semibold text-[#172541]/70">Gợi ý điều chỉnh</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[12px] leading-5 text-[#172541]/85">
                {data.actionableTips.map((tip, index) => (
                  <li key={index}>{tip}</li>
                ))}
              </ul>
            </div>
            {data.cached ? (
              <p className="text-[10.5px] text-[#172541]/55">
                Kết quả đã lưu cho dữ liệu này (không tốn lượt AI mới).
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
