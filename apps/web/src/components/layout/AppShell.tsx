import { useState, type ReactNode } from 'react';
import type { DemoNotification, DashboardData } from '@/features/dashboard/types';
import { HeroBanner } from './HeroBanner';
import { Sidebar } from './Sidebar';

interface AppShellProps {
  space: DashboardData['space'];
  asOfDate: string;
  notifications: DemoNotification[];
  notify: (message: string) => void;
  children: ReactNode;
}

export function AppShell({ space, asOfDate, notifications, notify, children }: AppShellProps) {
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
          <div className="px-3 pt-3 sm:px-6 sm:pt-5 lg:px-7 lg:pt-6">
            <HeroBanner
              memberNames={space.memberNames}
              asOfDate={asOfDate}
              notifications={notifications}
              onOpenSidebar={() => setSidebarOpen(true)}
              notify={notify}
            />
          </div>

          <main id="main-content" className="flex-1 px-3 pb-8 pt-5 sm:px-6 lg:px-7">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
