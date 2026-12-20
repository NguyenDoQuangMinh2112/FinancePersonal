import { useState, type ReactNode } from 'react';
import { Menu, Sparkles } from 'lucide-react';
import { QuickAssistantLauncher } from '@/features/assistant/QuickAssistantLauncher';
import type { DashboardData, DemoNotification } from '@/features/dashboard/types';
import { HeaderControls } from './HeaderControls';
import { HeroBanner } from './HeroBanner';
import { Sidebar } from './Sidebar';

interface AppShellProps {
  profile: DashboardData['profile'];
  asOfDate: string;
  notifications: DemoNotification[];
  notify: (message: string) => void;
  /** `compact` swaps the tall greeting banner for a slim top bar on full-height tools like `/assistant`. */
  heroMode?: 'full' | 'compact';
  children: ReactNode;
}

export function AppShell({
  profile,
  asOfDate,
  notifications,
  notify,
  heroMode = 'full',
  children,
}: AppShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="app-canvas min-h-screen">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-control focus:bg-navy-950 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Bỏ qua điều hướng
      </a>

      <div className="flex min-h-screen w-full">
        <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} notify={notify} />

        <div className="flex min-w-0 flex-1 flex-col">
          {heroMode === 'full' ? (
            <div className="px-3 pt-3 sm:px-6 sm:pt-5 lg:px-7 lg:pt-6">
              <HeroBanner
                displayName={profile.displayName}
                asOfDate={asOfDate}
                notifications={notifications}
                onOpenSidebar={() => setSidebarOpen(true)}
                notify={notify}
              />
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 px-3 pt-3 sm:px-6 sm:pt-5 lg:px-7 lg:pt-6">
              <button
                type="button"
                aria-label="Mở menu điều hướng"
                onClick={() => setSidebarOpen(true)}
                className="flex size-10 items-center justify-center rounded-full border border-border bg-white text-navy-900 shadow-card transition-colors hover:bg-surface-hover lg:hidden"
              >
                <Menu className="size-[19px]" aria-hidden="true" />
              </button>
              <div className="hidden items-center gap-2 lg:flex">
                <span className="flex size-7 items-center justify-center rounded-[9px] bg-[linear-gradient(135deg,#a78bfa_0%,#4f7df3_100%)] text-white">
                  <Sparkles className="size-3.5" aria-hidden="true" />
                </span>
                <span className="text-[12.5px] font-semibold text-text-secondary">
                  FinMate · Trợ lý AI
                </span>
              </div>
              <HeaderControls
                displayName={profile.displayName}
                notifications={notifications}
                notify={notify}
              />
            </div>
          )}

          <main
            id="main-content"
            className={`flex-1 px-3 sm:px-6 lg:px-7 ${
              heroMode === 'compact' ? 'pb-4 pt-4 lg:pt-5' : 'pb-24 pt-5'
            }`}
          >
            {children}
          </main>
        </div>
      </div>

      <QuickAssistantLauncher />
    </div>
  );
}
