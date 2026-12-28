import { tr } from '@/lib/i18n';
import { CalendarDays, Menu } from 'lucide-react';
import type { DemoNotification } from '@/features/dashboard/types';
import { formatLongDateVi } from '@/features/dashboard/format';
import { HeaderControls } from './HeaderControls';

interface HeroBannerProps {
  displayName: string;
  asOfDate: string;
  notifications: DemoNotification[];
  onOpenSidebar: () => void;
  notify: (message: string) => void;
}

/**
 * Dashboard header. Below `lg` the menu and controls take the first row and the greeting the
 * second; from `lg` the greeting and the controls share one row.
 */
export function HeroBanner({
  displayName,
  asOfDate,
  notifications,
  onOpenSidebar,
  notify,
}: HeroBannerProps) {
  const longDate = formatLongDateVi(asOfDate);

  return (
    <header className="border-b border-border bg-background">
      <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-x-3 gap-y-4 px-4 pb-4 pt-3 sm:px-6 lg:flex-nowrap lg:px-8 lg:py-4">
        <button
          type="button"
          aria-label={tr('Mở menu điều hướng')}
          onClick={onOpenSidebar}
          className="inline-flex h-11 items-center gap-1.5 rounded-control border border-border bg-card px-3 text-[13px] font-semibold text-navy-900 transition-colors hover:bg-surface-hover lg:hidden"
        >
          <Menu className="size-[18px]" aria-hidden="true" />
          <span className="hidden sm:inline">Menu</span>
        </button>

        <div className="order-last w-full min-w-0 lg:order-none lg:w-auto">
          <p className="flex items-center gap-1.5 text-[12.5px] font-medium leading-5 text-text-secondary">
            <CalendarDays className="size-4 shrink-0" aria-hidden="true" />
            {longDate}
          </p>
          <h1 className="mt-0.5 font-display text-[26px] font-bold leading-tight tracking-[-0.02em] text-navy-950 sm:text-[32px]">
            {tr('Xin chào {0}', displayName)}
          </h1>
          <p className="mt-0.5 text-[13.5px] leading-5 text-text-secondary">
            {tr('“Hiểu rõ chi tiêu, chủ động chạm tới mọi mục tiêu!”')}
          </p>
        </div>

        <div className="shrink-0">
          <HeaderControls displayName={displayName} notifications={notifications} notify={notify} />
        </div>
      </div>
    </header>
  );
}
