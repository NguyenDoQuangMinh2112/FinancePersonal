import { tr } from '@/lib/i18n';
import type { ReactNode } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/* ---------------------------------------------------------------------------
 * Shared skeleton building blocks
 * ------------------------------------------------------------------------- */

function SkeletonSidebar() {
  return (
    <div className="hidden w-[264px] shrink-0 flex-col bg-[var(--sidebar-bg)] px-3 py-4 lg:flex">
      <div className="flex items-center gap-2.5 px-2">
        <Skeleton className="size-9 rounded-inner bg-sidebar-strong/15" />
        <Skeleton className="h-5 w-24 rounded-control bg-sidebar-strong/15" />
      </div>
      <div className="mt-4 space-y-2">
        {Array.from({ length: 8 }, (_, index) => (
          <Skeleton key={index} className="h-9 rounded-inner bg-sidebar-strong/10" />
        ))}
      </div>
    </div>
  );
}

interface SkeletonFrameProps {
  children: ReactNode;
  variant: string;
  /** Only the Dashboard has the greeting under the top bar. */
  greeting?: boolean;
}

function SkeletonFrame({ children, variant, greeting = false }: SkeletonFrameProps) {
  return (
    <div
      className="app-canvas min-h-screen"
      role="status"
      aria-live="polite"
      aria-label={tr('Đang tải trang')}
      data-skeleton={variant}
    >
      <span className="sr-only">{tr('Đang tải trang…')}</span>
      <div className="flex min-h-screen w-full" aria-hidden="true">
        <SkeletonSidebar />
        <div className="min-w-0 flex-1">
          <div className="border-b border-border">
            <div className="mx-auto w-full max-w-[1440px] px-4 py-3 sm:px-6 lg:px-8">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-4">
                <Skeleton
                  className={cn(
                    'h-11 w-11 rounded-control sm:w-24 lg:h-4 lg:w-44',
                    greeting && 'lg:hidden',
                  )}
                />
                {greeting ? (
                  <div className="order-last w-full space-y-2.5 pb-1 lg:order-none lg:w-auto lg:py-1">
                    <Skeleton className="h-4 w-44 rounded-control" />
                    <Skeleton className="h-8 w-60 rounded-control" />
                    <Skeleton className="h-4 w-72 max-w-full rounded-control" />
                  </div>
                ) : null}
                <Skeleton className="h-10 w-48 rounded-control" />
              </div>
            </div>
          </div>
          <div className="mx-auto w-full max-w-[1440px] space-y-5 px-4 pb-24 pt-5 sm:px-6 lg:px-8">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

function SkeletonTile() {
  return (
    <div className="rounded-card border border-border bg-card p-4">
      <Skeleton className="h-3 w-20 rounded-control" />
      <Skeleton className="mt-2.5 h-6 w-28 rounded-control" />
      <Skeleton className="mt-2.5 h-3 w-24 rounded-control" />
    </div>
  );
}

function SkeletonTiles({ count = 4, className }: { count?: number; className?: string }) {
  return (
    <div className={cn('grid gap-4 sm:grid-cols-2 xl:grid-cols-4', className)}>
      {Array.from({ length: count }, (_, index) => (
        <SkeletonTile key={index} />
      ))}
    </div>
  );
}

function SkeletonCard({ className, children }: { className?: string; children?: ReactNode }) {
  return (
    <div className={cn('rounded-card border border-border bg-card p-4 sm:p-5', className)}>
      {children}
    </div>
  );
}

function SkeletonCardHeader({ withIcon = true }: { withIcon?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      {withIcon ? <Skeleton className="size-9 shrink-0 rounded-inner" /> : null}
      <div className="min-w-0 space-y-1.5">
        <Skeleton className="h-4 w-36 rounded-control" />
        <Skeleton className="h-3 w-48 rounded-control" />
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Route-level variants
 * ------------------------------------------------------------------------- */

/**
 * Generic route fallback: mirrors the AppShell frame (sidebar, hero banner,
 * summary tiles and content cards) so the layout stays stable and screen
 * readers hear a single loading status.
 */
export function PageSkeleton() {
  return (
    <SkeletonFrame variant="page">
      <SkeletonCard className="h-[150px]" />
      <SkeletonTiles />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(280px,330px)]">
        <SkeletonCard className="h-[360px]" />
        <SkeletonCard className="h-[280px]" />
      </div>
    </SkeletonFrame>
  );
}

export function DashboardPageSkeleton() {
  return (
    <SkeletonFrame variant="dashboard" greeting>
      <div className="grid rounded-card border border-border bg-card lg:grid-cols-2">
        <div className="space-y-3 border-b border-border p-5 lg:border-b-0 lg:border-r">
          <Skeleton className="h-4 w-32 rounded-control" />
          <Skeleton className="h-11 w-56 rounded-control" />
          <Skeleton className="h-2 w-full max-w-[420px] rounded-full" />
          <Skeleton className="h-4 w-52 rounded-control" />
        </div>
        <div className="divide-y divide-border">
          {Array.from({ length: 3 }, (_, index) => (
            <div key={index} className="flex h-[60px] items-center justify-between px-5">
              <Skeleton className="h-4 w-24 rounded-control" />
              <Skeleton className="h-5 w-32 rounded-control" />
            </div>
          ))}
        </div>
      </div>
      <SkeletonCard className="h-[88px]" />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(290px,360px)]">
        <SkeletonCard>
          <SkeletonCardHeader withIcon={false} />
          <Skeleton className="mt-4 h-[250px] rounded-inner sm:h-[268px] xl:h-[282px]" />
          <div className="mt-3 flex justify-end">
            <Skeleton className="h-6 w-28 rounded-control" />
          </div>
        </SkeletonCard>
        <SkeletonCard>
          <SkeletonCardHeader />
          <div className="mt-4 space-y-3">
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="flex items-center gap-3">
                <Skeleton className="size-10 shrink-0 rounded-inner" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-3/4 rounded-control" />
                  <Skeleton className="h-3 w-1/2 rounded-control" />
                </div>
              </div>
            ))}
          </div>
        </SkeletonCard>
      </div>
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        <SkeletonCard className="h-[190px] xl:col-span-3" />
        {Array.from({ length: 3 }, (_, index) => (
          <SkeletonCard key={index}>
            <SkeletonCardHeader withIcon={false} />
            <Skeleton className="mt-5 h-3 w-full rounded-full" />
            <Skeleton className="mt-4 h-28 w-full rounded-control" />
          </SkeletonCard>
        ))}
      </div>
    </SkeletonFrame>
  );
}

export function CalendarPageSkeleton() {
  return (
    <SkeletonFrame variant="calendar">
      <SkeletonTiles />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(280px,330px)]">
        <SkeletonCard>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Skeleton className="h-10 w-60 rounded-inner" />
            <Skeleton className="h-8 w-28 rounded-control" />
          </div>
          <div className="mt-4 flex items-center justify-between gap-2">
            <Skeleton className="h-5 w-36 rounded-control" />
            <div className="flex gap-2">
              <Skeleton className="h-9 w-32 rounded-control" />
              <Skeleton className="h-9 w-32 rounded-control" />
            </div>
          </div>
          <div className="mt-4 grid grid-cols-7 gap-1.5">
            {Array.from({ length: 7 }, (_, index) => (
              <Skeleton key={`head-${index}`} className="mx-auto h-3 w-6 rounded-control" />
            ))}
            {Array.from({ length: 35 }, (_, index) => (
              <Skeleton
                key={`cell-${index}`}
                className={cn(
                  'h-14 rounded-card bg-skeleton lg:h-[76px]',
                  index % 7 >= 5 && 'bg-surface-subtle/70',
                )}
              />
            ))}
          </div>
        </SkeletonCard>
        <div className="space-y-4">
          {Array.from({ length: 2 }, (_, cardIndex) => (
            <SkeletonCard key={cardIndex}>
              <SkeletonCardHeader />
              <div className="mt-4 space-y-2.5">
                {Array.from({ length: 4 }, (_, rowIndex) => (
                  <div key={rowIndex} className="flex items-center gap-2.5">
                    <Skeleton className="size-9 shrink-0 rounded-inner" />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <Skeleton className="h-3.5 w-4/5 rounded-control" />
                      <Skeleton className="h-3 w-3/5 rounded-control" />
                    </div>
                  </div>
                ))}
              </div>
            </SkeletonCard>
          ))}
        </div>
      </div>
    </SkeletonFrame>
  );
}

export function EventDetailSkeleton() {
  return (
    <SkeletonFrame variant="event-detail">
      <Skeleton className="h-4 w-44 rounded-control" />
      <div className="rounded-card border border-border bg-card p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex gap-1.5">
              <Skeleton className="h-5 w-20 rounded-control" />
              <Skeleton className="h-5 w-24 rounded-control" />
              <Skeleton className="h-5 w-28 rounded-control" />
            </div>
            <div className="flex items-center gap-2.5">
              <Skeleton className="size-10 shrink-0 rounded-inner" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-6 w-56 max-w-full rounded-control" />
                <Skeleton className="h-3.5 w-48 rounded-control" />
              </div>
            </div>
            <Skeleton className="h-3.5 w-2/3 rounded-control" />
          </div>
          <div className="flex gap-1.5">
            <Skeleton className="h-9 w-20 rounded-control" />
            <Skeleton className="size-9 rounded-control" />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Skeleton className="h-9 w-40 rounded-control" />
          <Skeleton className="h-9 w-24 rounded-control" />
          <Skeleton className="h-7 w-28 rounded-control" />
        </div>
      </div>
      <SkeletonTiles />
      <div className="grid gap-5 lg:grid-cols-2">
        <SkeletonCard className="lg:col-span-2">
          <SkeletonCardHeader />
          <div className="mt-4 space-y-3">
            {Array.from({ length: 3 }, (_, index) => (
              <div key={index} className="flex items-center gap-3">
                <Skeleton className="size-9 shrink-0 rounded-inner" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-1/3 rounded-control" />
                  <Skeleton className="h-3 w-1/5 rounded-control" />
                </div>
                <Skeleton className="h-5 w-20 rounded-control" />
              </div>
            ))}
          </div>
          <Skeleton className="mt-4 h-[86px] rounded-inner bg-surface-subtle" />
        </SkeletonCard>
        {Array.from({ length: 4 }, (_, index) => (
          <SkeletonCard key={index}>
            <SkeletonCardHeader />
            <div className="mt-4 space-y-2.5">
              <Skeleton className="h-12 rounded-inner" />
              <Skeleton className="h-12 rounded-inner" />
              <Skeleton className="h-3.5 w-2/3 rounded-control" />
            </div>
          </SkeletonCard>
        ))}
      </div>
    </SkeletonFrame>
  );
}

export function ShoppingPageSkeleton() {
  return (
    <SkeletonFrame variant="shopping">
      <SkeletonTiles />
      <SkeletonCard>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SkeletonCardHeader />
          <div className="flex items-center gap-2">
            <Skeleton className="h-4 w-14 rounded-control" />
            <Skeleton className="h-9 w-[186px] rounded-control" />
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-10 w-full rounded-control" />
          ))}
        </div>
        <div className="mt-4 divide-y divide-border border-t border-border">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="space-y-3 py-3">
              <div className="flex items-center justify-between gap-3">
                <Skeleton className="h-4 w-2/5 rounded-control" />
                <Skeleton className="h-4 w-24 rounded-control" />
              </div>
              <div className="flex items-center justify-between gap-3">
                <Skeleton className="h-3 w-24 rounded-control" />
                <Skeleton className="h-9 w-48 rounded-control" />
              </div>
            </div>
          ))}
        </div>
      </SkeletonCard>
    </SkeletonFrame>
  );
}

/** Shared skeleton for list/detail screens (budgets, goals, savings, settings). */
export function ListPageSkeleton() {
  return (
    <SkeletonFrame variant="list">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-6 w-48 rounded-control" />
          <Skeleton className="h-3.5 w-64 rounded-control" />
        </div>
        <Skeleton className="h-10 w-32 rounded-control" />
      </div>
      <SkeletonTiles />
      <SkeletonCard>
        <SkeletonCardHeader />
        <div className="mt-4 space-y-3">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="rounded-inner border border-border bg-card p-3.5">
              <div className="flex items-center gap-3">
                <Skeleton className="size-10 shrink-0 rounded-inner" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-1/3 rounded-control" />
                  <Skeleton className="h-3 w-1/2 rounded-control" />
                </div>
                <Skeleton className="h-4 w-24 rounded-control" />
              </div>
              <Skeleton className="mt-3 h-2 w-full rounded-control" />
            </div>
          ))}
        </div>
      </SkeletonCard>
    </SkeletonFrame>
  );
}

export function AuthPageSkeleton() {
  return (
    <div
      className="app-canvas flex min-h-screen flex-col lg:grid lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]"
      role="status"
      aria-live="polite"
      aria-label={tr('Đang tải trang')}
      data-skeleton="auth"
    >
      <span className="sr-only">{tr('Đang tải trang…')}</span>
      <div
        className="sidebar-surface hidden flex-col justify-between p-10 text-sidebar-strong lg:flex"
        aria-hidden="true"
      >
        <div className="flex items-center gap-2.5">
          <Skeleton className="size-10 rounded-inner bg-sidebar-strong/15" />
          <Skeleton className="h-6 w-24 rounded-control bg-sidebar-strong/15" />
        </div>
        <div className="space-y-3">
          <Skeleton className="h-8 w-3/4 rounded-control bg-sidebar-strong/15" />
          <Skeleton className="h-8 w-1/2 rounded-control bg-sidebar-strong/15" />
          <Skeleton className="h-4 w-2/3 rounded-control bg-sidebar-strong/10" />
        </div>
        <Skeleton className="h-4 w-1/2 rounded-control bg-sidebar-strong/10" />
      </div>
      <div
        className="flex flex-1 items-center justify-center px-4 py-10 sm:px-8"
        aria-hidden="true"
      >
        <div className="w-full max-w-[460px] rounded-card border border-border bg-card p-6 sm:p-8">
          <div className="flex items-center gap-2.5 lg:hidden">
            <Skeleton className="size-9 rounded-inner" />
            <Skeleton className="h-5 w-20 rounded-control" />
          </div>
          <Skeleton className="mt-4 h-7 w-48 rounded-control lg:mt-0" />
          <Skeleton className="mt-2 h-4 w-64 max-w-full rounded-control" />
          <div className="mt-6 space-y-4">
            {Array.from({ length: 3 }, (_, index) => (
              <div key={index} className="space-y-1.5">
                <Skeleton className="h-3.5 w-20 rounded-control" />
                <Skeleton className="h-12 w-full rounded-control" />
              </div>
            ))}
            <Skeleton className="h-12 w-full rounded-control" />
            <Skeleton className="mx-auto h-3.5 w-40 rounded-control" />
          </div>
        </div>
      </div>
    </div>
  );
}

function AssistantWorkspaceVisual() {
  return (
    <div className="flex h-full min-h-[420px] gap-3" aria-hidden="true">
      <div className="hidden w-56 shrink-0 flex-col gap-3 rounded-card border border-border bg-card p-3 lg:flex">
        <Skeleton className="h-4 w-28 rounded-control" />
        <div className="space-y-2">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-10 w-full rounded-inner" />
          ))}
        </div>
        <Skeleton className="mt-auto h-20 w-full rounded-inner" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col rounded-card border border-border bg-card p-4">
        <div className="flex items-center gap-2.5">
          <Skeleton className="size-8 rounded-full" />
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-36 rounded-control" />
            <Skeleton className="h-3 w-24 rounded-control" />
          </div>
        </div>
        <div className="mt-4 flex-1 space-y-3">
          <div className="flex items-start gap-2.5">
            <Skeleton className="size-7 shrink-0 rounded-full" />
            <Skeleton className="h-16 w-2/3 rounded-inner" />
          </div>
          <div className="flex justify-end">
            <Skeleton className="h-12 w-1/2 rounded-inner" />
          </div>
          <div className="flex items-start gap-2.5">
            <Skeleton className="size-7 shrink-0 rounded-full" />
            <Skeleton className="h-20 w-3/4 rounded-inner" />
          </div>
        </div>
        <div className="mt-4 space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton key={index} className="h-7 w-24 rounded-control" />
            ))}
          </div>
          <Skeleton className="h-20 w-full rounded-inner" />
        </div>
      </div>
    </div>
  );
}

export function AssistantPageSkeleton() {
  return (
    <SkeletonFrame variant="assistant">
      <div className="flex h-[calc(100dvh-102px)] min-h-[460px] flex-col gap-3">
        <Skeleton className="h-[116px] shrink-0 rounded-card sm:h-[84px]" />
        <div className="min-h-0 flex-1">
          <AssistantWorkspaceVisual />
        </div>
      </div>
    </SkeletonFrame>
  );
}

/** Loading state for the quick-assistant slide-over panel. */
export function AssistantPanelSkeleton() {
  return (
    <div
      className="flex h-full flex-col bg-card"
      role="status"
      aria-live="polite"
      aria-label={tr('Đang tải trợ lý')}
      data-skeleton="assistant-panel"
    >
      <span className="sr-only">{tr('Đang tải trợ lý…')}</span>
      <div
        className="flex items-center justify-between gap-3 border-b border-border px-4 py-3.5"
        aria-hidden="true"
      >
        <div className="flex items-center gap-2.5">
          <Skeleton className="size-9 rounded-full" />
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-32 rounded-control" />
            <Skeleton className="h-3 w-24 rounded-control" />
          </div>
        </div>
        <Skeleton className="size-9 rounded-control" />
      </div>
      <div className="flex-1 space-y-3 overflow-hidden px-4 py-4" aria-hidden="true">
        <div className="flex items-start gap-2.5">
          <Skeleton className="size-7 shrink-0 rounded-full" />
          <Skeleton className="h-16 w-2/3 rounded-inner" />
        </div>
        <div className="flex justify-end">
          <Skeleton className="h-10 w-1/2 rounded-inner" />
        </div>
        <div className="flex items-start gap-2.5">
          <Skeleton className="size-7 shrink-0 rounded-full" />
          <Skeleton className="h-20 w-3/4 rounded-inner" />
        </div>
      </div>
      <div className="space-y-2 border-t border-border px-4 py-3.5" aria-hidden="true">
        <div className="flex flex-wrap gap-1.5">
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-7 w-24 rounded-control" />
          ))}
        </div>
        <Skeleton className="h-24 w-full rounded-inner" />
        <div className="flex justify-end">
          <Skeleton className="h-10 w-28 rounded-control" />
        </div>
      </div>
    </div>
  );
}

/** Fixed-position fallback while a lazy dialog module is fetched. */
export function DialogSkeleton({ label = tr('Đang tải biểu mẫu') }: { label?: string }) {
  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-[var(--scrim)] p-0 sm:items-center sm:p-4"
      role="status"
      aria-live="polite"
      aria-label={label}
      data-skeleton="dialog"
    >
      <span className="sr-only">{label}…</span>
      <div
        className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-modal bg-card p-4 shadow-popover sm:max-w-2xl sm:rounded-modal sm:p-6"
        aria-hidden="true"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className="h-5 w-40 rounded-control" />
            <Skeleton className="h-3.5 w-64 max-w-full rounded-control" />
          </div>
          <Skeleton className="size-9 shrink-0 rounded-control" />
        </div>
        <div className="mt-5 space-y-4">
          <div className="space-y-1.5">
            <Skeleton className="h-3.5 w-24 rounded-control" />
            <Skeleton className="h-10 w-full rounded-control" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="space-y-1.5">
                <Skeleton className="h-3.5 w-20 rounded-control" />
                <Skeleton className="h-10 w-full rounded-control" />
              </div>
            ))}
          </div>
          <div className="space-y-1.5">
            <Skeleton className="h-3.5 w-24 rounded-control" />
            <Skeleton className="h-16 w-full rounded-inner" />
          </div>
        </div>
        <div className="mt-5 flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Skeleton className="h-10 w-full rounded-control sm:w-20" />
          <Skeleton className="h-10 w-full rounded-control sm:w-36" />
        </div>
      </div>
    </div>
  );
}

/** Same-height placeholder for the lazy Recharts finance chart. */
export function FinanceChartSkeleton() {
  const heights = [46, 38, 58, 44, 62, 50, 72, 56, 68, 60, 78, 64];
  return (
    <div
      className="mt-1 flex h-[250px] w-full flex-col justify-end sm:h-[268px] xl:h-[282px]"
      role="status"
      aria-live="polite"
      aria-label={tr('Đang tải biểu đồ tài chính')}
      data-skeleton="chart"
    >
      <span className="sr-only">{tr('Đang tải biểu đồ tài chính…')}</span>
      <div className="flex flex-1 items-end gap-2 px-6 pb-7" aria-hidden="true">
        {heights.map((height, index) => (
          <Skeleton
            key={index}
            className="flex-1 rounded-t-[5px]"
            style={{ height: `${height}%`, animationDelay: `${index * 45}ms` }}
          />
        ))}
      </div>
      <div className="flex justify-between px-2" aria-hidden="true">
        {Array.from({ length: 12 }, (_, index) => (
          <Skeleton key={index} className="h-3 w-6 rounded-control" />
        ))}
      </div>
    </div>
  );
}
