import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useAuth } from '@/features/auth/auth-context';
import { shellData } from '@/features/dashboard/shell-data';
import { LazyMiloChatWorkspace } from '@/features/milo-chat/MiloChatWorkspace.lazy';

interface ToastState {
  id: number;
  message: string;
}

/**
 * `/assistant` — full-page Milo chat workspace reachable from the sidebar
 * “Trợ lý AI” item. Streams real replies/proposals from `POST
 * /ai/chat/stream`; approving a proposal writes a real transaction.
 */
export function AssistantPage() {
  const { user } = useAuth();
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    document.title = 'Trợ lý AI · FinMate';
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const notify = (message: string) => {
    setToast((current) => ({ id: (current?.id ?? 0) + 1, message }));
  };

  const displayName = user?.displayName ?? shellData.fallbackName;

  return (
    <AppShell
      profile={{ displayName }}
      asOfDate={shellData.asOfDate}
      notifications={shellData.notifications}
      notify={notify}
      heroMode="compact"
    >
      <div className="flex h-[calc(100dvh-150px)] min-h-[460px] flex-col gap-3">
        <section
          aria-labelledby="assistant-page-heading"
          className="relative shrink-0 overflow-hidden rounded-card border border-[#3c3b86] p-4 shadow-card sm:px-5"
          style={{
            backgroundImage:
              'radial-gradient(320px 180px at 90% 0%, rgba(167, 139, 250, 0.5), transparent 70%), radial-gradient(260px 160px at 8% 100%, rgba(53, 185, 151, 0.32), transparent 70%), linear-gradient(120deg, #172541 0%, #2b2b6b 55%, #4c3ba8 100%)',
          }}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 200 200"
            className="pointer-events-none absolute -right-10 -top-12 size-56 opacity-45"
          >
            <circle cx="100" cy="100" r="88" fill="none" stroke="#c4b5fd" strokeWidth="1.5" />
            <circle cx="100" cy="100" r="62" fill="none" stroke="#a5f3e0" strokeWidth="1.5" />
            <circle cx="100" cy="100" r="36" fill="none" stroke="#f0abfc" strokeWidth="1.5" />
          </svg>

          <div className="relative flex items-start gap-3">
            <span
              aria-hidden="true"
              className="flex size-11 shrink-0 items-center justify-center rounded-inner border border-white/20 bg-white/12 text-white shadow-[0_8px_20px_rgba(12,18,48,0.3)]"
            >
              <Sparkles className="size-5" strokeWidth={2} />
            </span>
            <div className="min-w-0">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#c4b5fd]">
                Trợ lý FinMate
              </p>
              <h2
                id="assistant-page-heading"
                className="mt-0.5 font-display text-[20px] font-bold leading-7 tracking-[-0.02em] text-white sm:text-[23px]"
              >
                Báo cáo chi tiêu bằng chat với Milo
              </h2>
              <p className="mt-1 max-w-[720px] text-[12.5px] leading-5 text-white/78">
                Nhắn tự nhiên — Milo sẽ đề xuất khoản thu/chi để bạn xem lại và bấm Lưu trước khi
                ghi vào sổ thật.
              </p>
            </div>
          </div>
        </section>

        <div className="min-h-0 flex-1">
          <LazyMiloChatWorkspace variant="page" displayName={displayName} />
        </div>
      </div>

      {toast && (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4 sm:bottom-6"
        >
          <p className="flex max-w-md items-center gap-2 rounded-pill bg-navy-950 px-4 py-2.5 text-[12.5px] font-medium leading-5 text-white shadow-popover">
            <Sparkles className="size-4 shrink-0 text-mint-400" aria-hidden="true" />
            {toast.message}
          </p>
        </div>
      )}
    </AppShell>
  );
}
