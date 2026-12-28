import { tr } from '@/lib/i18n';
import { useState, type ReactNode } from 'react';
import { Menu } from 'lucide-react';
import { formatLongDateVi } from '@/features/dashboard/format';
import type { DashboardData, DemoNotification } from '@/features/dashboard/types';
import { HeaderControls } from './HeaderControls';
import { HeroBanner } from './HeroBanner';
import { Sidebar } from './Sidebar';

interface AppShellProps {
  profile: DashboardData['profile'];
  asOfDate: string;
  notifications: DemoNotification[];
  notify: (message: string) => void;
  /**
   * `full` is the Dashboard greeting. Every other page keeps its own h1 under a slim top `bar`;
   * `compact` is the same bar with tighter padding for full-height tools like `/assistant`.
   */
  heroMode?: 'full' | 'bar' | 'compact';
  children: ReactNode;
}

export function AppShell({
  profile,
  asOfDate,
  notifications,
  notify,
  heroMode = 'bar',
  children,
}: AppShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="app-canvas min-h-screen">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-control focus:bg-inverse focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-inverse-foreground"
      >
        {tr('Bỏ qua điều hướng')}
      </a>

      <div className="flex min-h-screen w-full">
        <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

        <div className="flex min-w-0 flex-1 flex-col">
          {heroMode === 'full' ? (
            <HeroBanner
              displayName={profile.displayName}
              asOfDate={asOfDate}
              notifications={notifications}
              onOpenSidebar={() => setSidebarOpen(true)}
              notify={notify}
            />
          ) : (
            <header className="border-b border-border bg-background">
              <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label={tr('Mở menu điều hướng')}
                    onClick={() => setSidebarOpen(true)}
                    className="inline-flex h-11 items-center gap-1.5 rounded-control border border-border bg-card px-3 text-[13px] font-semibold text-navy-900 transition-colors hover:bg-surface-hover lg:hidden"
                  >
                    <Menu className="size-[18px]" aria-hidden="true" />
                    <span className="hidden sm:inline">Menu</span>
                  </button>
                  <span className="hidden text-[13px] font-medium text-text-secondary lg:inline">
                    {formatLongDateVi(asOfDate)}
                  </span>
                </div>
                <HeaderControls
                  displayName={profile.displayName}
                  notifications={notifications}
                  notify={notify}
                />
              </div>
            </header>
          )}

          <main
            id="main-content"
            className={`enter-page mx-auto w-full max-w-[1440px] flex-1 px-4 sm:px-6 lg:px-8 ${
              heroMode === 'compact' ? 'pb-4 pt-4 lg:pt-5' : 'pb-24 pt-5'
            }`}
          >
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
