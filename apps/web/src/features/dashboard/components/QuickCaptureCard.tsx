import { Sparkles } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';

/**
 * "Ghi chi tiêu nhanh" entry point. The multi-item capture pipeline is not built
 * (report_next_phase §5.3 option 1), so the card hands off to Milo in `/assistant`,
 * where every proposed transaction still needs the user's confirmation.
 */
export function QuickCaptureCard() {
  return (
    <section className="flex flex-col gap-3 rounded-card bg-card p-4 shadow-card sm:flex-row sm:items-center sm:justify-between sm:p-5">
      <div className="flex min-w-0 items-start gap-3">
        <span
          className="flex size-10 shrink-0 items-center justify-center rounded-inner bg-info-bg text-primary"
          aria-hidden="true"
        >
          <Sparkles className="size-5" strokeWidth={2} />
        </span>
        <div className="min-w-0">
          <h2 className="font-display text-[16px] font-bold leading-6 tracking-[-0.015em] text-navy-950">
            Ghi chi tiêu nhanh
          </h2>
          <p className="text-[12.5px] leading-5 text-text-secondary">
            Hôm nay bạn đã chi gì? Kể cho Milo, ví dụ “sáng nay ăn phở 45k” — Milo chuẩn bị giao
            dịch để bạn kiểm tra rồi mới lưu.
          </p>
        </div>
      </div>
      <Button asChild variant="brand" className="sm:min-w-[150px]">
        <Link to="/assistant">
          <Sparkles className="size-4" aria-hidden="true" />
          Ghi với Milo
        </Link>
      </Button>
    </section>
  );
}
