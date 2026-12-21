import type { ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';
import { MiloMascot } from '@/components/milo/MiloMascot';
import { cn } from '@/lib/utils';

export interface BudgetOverrunBannerProps {
  title?: string;
  message?: string;
  speechBubble?: string;
  action?: ReactNode;
  children?: ReactNode;
  ariaLabel?: string;
  className?: string;
}

/**
 * Example integration #2 — budget overrun warning banner. Milo shakes gently
 * and speaks through the CoupleOS speech bubble (#FFF8EC / #172541 / #72CDB1).
 */
export function BudgetOverrunBanner({
  title = 'Bạn đã vượt ngân sách tháng này',
  message = 'Đừng lo quá — cùng xem lại các khoản chi không cần thiết để đưa kế hoạch về đúng nhịp nhé.',
  speechBubble = 'Ối, hạn mức hơi căng rồi! Mình cùng siết lại chi tiêu nhé.',
  action,
  children,
  ariaLabel = 'Cảnh báo vượt ngân sách',
  className,
}: BudgetOverrunBannerProps) {
  return (
    <section
      aria-label={ariaLabel}
      className={cn(
        'rounded-card border border-warning/30 bg-warning-bg/75 p-4 shadow-card sm:p-5',
        className,
      )}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <MiloMascot mood="warning" size="md" speechBubble={speechBubble} className="shrink-0" />

        <div className="min-w-0 flex-1">
          <p className="flex items-start gap-2 font-display text-[15px] font-bold leading-6 tracking-[-0.01em] text-navy-950">
            <TriangleAlert className="mt-1 size-4 shrink-0 text-warning" aria-hidden="true" />
            <span>{title}</span>
          </p>
          <p className="mt-1 text-[12.5px] leading-5 text-text-secondary">{message}</p>
          {children ? <div className="mt-2">{children}</div> : null}
          {action ? <div className="mt-3">{action}</div> : null}
        </div>
      </div>
    </section>
  );
}
