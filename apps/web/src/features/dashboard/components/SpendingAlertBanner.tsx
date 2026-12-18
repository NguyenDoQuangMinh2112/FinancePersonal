import { ArrowRight, Bell } from 'lucide-react';
import type { SpendingAlert } from '../types';

interface SpendingAlertBannerProps {
  alert: SpendingAlert;
  onViewDetail: () => void;
}

export function SpendingAlertBanner({ alert, onViewDetail }: SpendingAlertBannerProps) {
  return (
    <section
      aria-label="Cảnh báo chi tiêu"
      className="spending-alert flex flex-wrap items-center gap-x-4 gap-y-3 rounded-card px-4 py-4 shadow-card sm:px-5"
    >
      <span
        className="flex size-11 shrink-0 items-center justify-center rounded-inner bg-white text-warning shadow-sm"
        aria-hidden="true"
      >
        <Bell className="size-[21px]" strokeWidth={2} />
      </span>

      <div className="min-w-0 flex-1 basis-[260px]">
        <p className="font-display text-[14.5px] font-bold leading-5 tracking-[-0.01em] text-navy-950 sm:text-[15.5px]">
          {alert.title}
        </p>
        <p className="mt-0.5 text-[12px] leading-[18px] text-navy-900/75">{alert.body}</p>
      </div>

      <button
        type="button"
        onClick={onViewDetail}
        className="inline-flex h-10 shrink-0 items-center gap-2 rounded-pill bg-navy-950 px-5 text-[12.5px] font-semibold text-white shadow-card transition-colors hover:bg-navy-900"
      >
        Xem chi tiết
        <ArrowRight className="size-4" aria-hidden="true" />
      </button>
    </section>
  );
}
