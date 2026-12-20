/**
 * Route-level loading placeholder shown while a lazy page chunk is fetched.
 * Mirrors the AppShell frame (sidebar, hero banner, content cards) so the
 * layout stays stable and screen readers hear a single loading status.
 */
export function PageSkeleton() {
  return (
    <div
      className="app-canvas min-h-screen"
      role="status"
      aria-live="polite"
      aria-label="Đang tải trang"
    >
      <span className="sr-only">Đang tải trang…</span>
      <div className="flex min-h-screen w-full" aria-hidden="true">
        <div className="hidden w-[264px] shrink-0 flex-col bg-[linear-gradient(180deg,#172541_0%,#1d2f52_100%)] px-3.5 py-6 lg:flex">
          <div className="mx-auto size-10 animate-pulse rounded-inner bg-white/15" />
          <div className="mx-auto mt-2.5 h-5 w-24 animate-pulse rounded-pill bg-white/15" />
          <div className="mx-auto mt-2 h-3 w-32 animate-pulse rounded-pill bg-white/10" />
          <div className="mt-8 space-y-2">
            {Array.from({ length: 8 }, (_, index) => (
              <div
                key={index}
                className="h-9 animate-pulse rounded-inner bg-white/10"
                style={{ animationDelay: `${index * 80}ms` }}
              />
            ))}
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <div className="px-3 pt-3 sm:px-6 sm:pt-5 lg:px-7 lg:pt-6">
            <div className="h-[132px] animate-pulse rounded-card bg-[#e7ecf9]" />
          </div>
          <div className="space-y-5 px-3 pb-24 pt-5 sm:px-6 lg:px-7">
            <div className="h-[150px] animate-pulse rounded-card border border-border bg-white shadow-card" />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {Array.from({ length: 4 }, (_, index) => (
                <div
                  key={index}
                  className="h-[112px] animate-pulse rounded-card border border-border bg-white shadow-card"
                />
              ))}
            </div>
            <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(280px,330px)]">
              <div className="h-[360px] animate-pulse rounded-card border border-border bg-white shadow-card" />
              <div className="h-[280px] animate-pulse rounded-card border border-border bg-white shadow-card" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
