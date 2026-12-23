import { useEffect, useState } from 'react';
import { CalendarPlus, Sparkles, Wallet } from 'lucide-react';
import { useSearchParams } from 'react-router';
import type { AgentEventDraftDto } from '@finmate/contracts';
import { AppShell } from '@/components/layout/AppShell';
import { useAuth } from '@/features/auth/auth-context';
import { shellData } from '@/features/dashboard/shell-data';
import { LazyMiloChatWorkspace } from '@/features/milo-chat/MiloChatWorkspace.lazy';
import { cn } from '@/lib/utils';
import { EventDraftHistory } from './components/EventDraftHistory';
import { EventDraftPanel } from './components/EventDraftPanel';

interface ToastState {
  id: number;
  message: string;
}

const MODE_OPTIONS = [
  { event: false, label: 'Chi tiêu', Icon: Wallet },
  { event: true, label: 'Sự kiện', Icon: CalendarPlus },
] as const;

/**
 * `/assistant` — full-page Milo chat workspace reachable from the sidebar
 * “Trợ lý AI” item. Streams real replies/proposals from `POST
 * /ai/chat/stream`; approving a proposal writes a real transaction.
 * `?mode=event` (D20) switches to event drafting: a PENDING draft becomes an
 * event only when the user confirms it.
 */
export function AssistantPage() {
  const { user } = useAuth();
  const [toast, setToast] = useState<ToastState | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const eventMode = searchParams.get('mode') === 'event';
  const [draft, setDraft] = useState<AgentEventDraftDto | null>(null);

  const setMode = (event: boolean) => {
    const next = new URLSearchParams(searchParams);
    if (event) next.set('mode', 'event');
    else next.delete('mode');
    setSearchParams(next, { replace: true });
  };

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
      <div
        className={cn('flex flex-col gap-3', !eventMode && 'h-[calc(100dvh-150px)] min-h-[460px]')}
      >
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
                {eventMode ? 'Soạn sự kiện với Milo' : 'Trò chuyện với Milo về tài chính'}
              </h2>
              <p className="mt-1 max-w-[720px] text-[12.5px] leading-5 text-white/78">
                {eventMode
                  ? 'Mô tả sự kiện — Milo soạn bản nháp để bạn kiểm tra và bấm xác nhận trước khi thêm vào lịch.'
                  : 'Nhắn tự nhiên — Milo ghi khoản thu/chi, lập báo cáo tài chính và thêm sự kiện vào lịch. Mọi thay đổi đều chờ bạn bấm Lưu trước khi ghi thật.'}
              </p>
            </div>
          </div>
        </section>

        <div
          role="group"
          aria-label="Chế độ trợ lý"
          className="inline-flex shrink-0 self-start rounded-pill bg-surface-track p-1"
        >
          {MODE_OPTIONS.map(({ event, label, Icon }) => (
            <button
              key={label}
              type="button"
              aria-pressed={eventMode === event}
              onClick={() => setMode(event)}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-pill px-3.5 text-[12px] font-semibold transition-colors',
                eventMode === event
                  ? 'bg-navy-950 text-white shadow-sm'
                  : 'text-text-secondary hover:text-navy-900',
              )}
            >
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>

        {eventMode ? (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
            <section
              aria-labelledby="event-composer-heading"
              className="rounded-card border border-border bg-card p-4 shadow-card"
            >
              <h3
                id="event-composer-heading"
                className="font-display text-[15px] font-bold text-navy-950"
              >
                Soạn sự kiện
              </h3>
              <div className="mt-3">
                <EventDraftPanel
                  draft={draft}
                  onDraftChange={setDraft}
                  onConfirmed={() => notify('Đã tạo sự kiện')}
                />
              </div>
            </section>
            <EventDraftHistory activeId={draft?.id ?? null} onOpen={setDraft} />
          </div>
        ) : (
          <div className="min-h-0 flex-1">
            <LazyMiloChatWorkspace variant="page" displayName={displayName} />
          </div>
        )}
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
