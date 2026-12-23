import { CalendarDays, Menu } from 'lucide-react';
import type { DemoNotification } from '@/features/dashboard/types';
import { formatLongDateVi } from '@/features/dashboard/format';
import { HeaderControls } from './HeaderControls';
import { PersonalSunriseIllustration } from './PersonalSunriseIllustration';

interface HeroBannerProps {
  displayName: string;
  asOfDate: string;
  notifications: DemoNotification[];
  onOpenSidebar: () => void;
  notify: (message: string) => void;
}

export function HeroBanner({
  displayName,
  asOfDate,
  notifications,
  onOpenSidebar,
  notify,
}: HeroBannerProps) {
  const longDate = formatLongDateVi(asOfDate);

  return (
    <header className="hero-surface relative rounded-modal shadow-card">
      {/* Art is clipped on its own layer so header popovers (bell, menus) can overflow the banner. */}
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-modal"
        aria-hidden="true"
      >
        <PersonalSunriseIllustration className="absolute inset-0 h-full w-full opacity-80 sm:opacity-100" />
        <div className="hero-scrim absolute inset-0" />
      </div>

      <div className="relative z-10 flex min-h-[236px] flex-col px-4 pb-6 pt-4 sm:min-h-[248px] sm:px-7 sm:pb-7 sm:pt-5 lg:min-h-[256px] lg:px-9 lg:pt-6">
        <div className="flex items-start justify-between gap-3">
          <button
            type="button"
            aria-label="Mở menu điều hướng"
            onClick={onOpenSidebar}
            className="flex size-10 items-center justify-center rounded-full bg-white/85 text-navy-900 shadow-card backdrop-blur-sm transition-colors hover:bg-white lg:hidden"
          >
            <Menu className="size-[19px]" aria-hidden="true" />
          </button>
          <div className="hidden lg:block" aria-hidden="true" />
          <HeaderControls displayName={displayName} notifications={notifications} notify={notify} />
        </div>

        <div className="mt-4 max-w-[580px] sm:mt-2 lg:mt-1">
          <h1 className="font-display text-[27px] font-extrabold leading-tight tracking-[-0.025em] text-navy-950 sm:text-[34px] lg:text-[39px]">
            Xin chào {displayName}{' '}
            <span aria-hidden="true" className="inline-block">
              👋
            </span>
          </h1>
          <p className="mt-1.5 font-display text-[13px] font-medium italic leading-5 text-navy-800/85 sm:text-[15px]">
            “Hiểu rõ chi tiêu, chủ động chạm tới mọi mục tiêu!”
          </p>
          <p className="mt-4 inline-flex items-center gap-2 rounded-pill bg-white/85 px-4 py-2 text-[12px] font-semibold text-navy-900 shadow-card backdrop-blur-sm sm:mt-5 sm:text-[13px]">
            <CalendarDays className="size-4 text-navy-800" aria-hidden="true" />
            {longDate}
          </p>
        </div>
      </div>
    </header>
  );
}
