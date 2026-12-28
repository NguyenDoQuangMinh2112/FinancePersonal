import { tr } from '@/lib/i18n';
import { MessageCircle } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';

/**
 * "Ghi chi tiêu nhanh" entry point. The multi-item capture pipeline is not built,
 * so the card hands off to Milo in `/assistant`, where every proposed transaction
 * still needs the user's confirmation.
 */
export function QuickCaptureCard() {
  return (
    <section className="flex flex-col gap-3 rounded-card border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
      <div className="min-w-0">
        <h2 className="font-display text-[16px] font-bold leading-6 tracking-[-0.015em] text-navy-950">
          {tr('Ghi chi tiêu nhanh')}
        </h2>
        <p className="max-w-[68ch] text-[12.5px] leading-5 text-text-secondary">
          {tr(
            'Kể cho Milo, ví dụ “sáng nay ăn phở 45k”. Milo chuẩn bị giao dịch để bạn kiểm tra rồi mới lưu.',
          )}
        </p>
      </div>
      <Button asChild className="sm:min-w-[150px]">
        <Link to="/assistant">
          <MessageCircle className="size-4" aria-hidden="true" />
          {tr('Ghi với Milo')}
        </Link>
      </Button>
    </section>
  );
}
