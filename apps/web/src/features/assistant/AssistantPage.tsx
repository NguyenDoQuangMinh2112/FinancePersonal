import { tr } from '@/lib/i18n';
import { useEffect, useState } from 'react';
import { CalendarPlus, Wallet } from 'lucide-react';
import { useSearchParams } from 'react-router';
import type { AgentEventDraftDto } from '@finmate/contracts';
import { AppShell } from '@/components/layout/AppShell';
import { useAuth } from '@/features/auth/auth-context';
import { shellData } from '@/features/dashboard/shell-data';
import { Toast } from '@/features/goals/components/Toast';
import { LazyMiloChatWorkspace } from '@/features/milo-chat/MiloChatWorkspace.lazy';
import { cn } from '@/lib/utils';
import { EventDraftHistory } from './components/EventDraftHistory';
import { EventDraftPanel } from './components/EventDraftPanel';

interface ToastState {
  id: number;
  message: string;
}

const MODE_OPTIONS = [
  { event: false, label: tr('Chi tiêu'), Icon: Wallet },
  { event: true, label: tr('Sự kiện'), Icon: CalendarPlus },
] as const;

/**
 * `/assistant`: full-page Milo chat workspace reachable from the sidebar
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
    document.title = tr('Trợ lý AI · FinMate');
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
        // 102px is the shell around the page: the 65-69px top bar plus the padding of `main`.
        className={cn('flex flex-col gap-3', !eventMode && 'h-[calc(100dvh-102px)] min-h-[460px]')}
      >
        <section aria-labelledby="assistant-page-heading" className="ledger-rule shrink-0">
          <div className="grid gap-x-6 gap-y-1 sm:grid-cols-[minmax(0,1fr)_auto]">
            <h1
              id="assistant-page-heading"
              className="font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[28px]"
            >
              {eventMode ? tr('Soạn sự kiện với Milo') : tr('Trò chuyện với Milo về tài chính')}
            </h1>
            {/* On a phone the chat needs the height, and Milo's greeting says the same thing. */}
            <p
              className={cn(
                'text-sm leading-5 text-text-secondary sm:col-span-2 sm:row-start-2',
                !eventMode && 'max-sm:hidden',
              )}
            >
              {eventMode
                ? tr(
                    'Mô tả sự kiện, Milo soạn bản nháp để bạn kiểm tra và bấm xác nhận trước khi thêm vào lịch.',
                  )
                : tr(
                    'Nhắn tự nhiên: Milo ghi khoản thu/chi, lập báo cáo tài chính và thêm sự kiện vào lịch. Mọi thay đổi đều chờ bạn bấm Lưu trước khi ghi thật.',
                  )}
            </p>
            <div
              role="group"
              aria-label={tr('Chế độ trợ lý')}
              className="mt-1 inline-flex shrink-0 justify-self-start rounded-inner border border-border bg-surface-subtle p-1 sm:col-start-2 sm:row-start-1 sm:mt-0"
            >
              {MODE_OPTIONS.map(({ event, label, Icon }) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={eventMode === event}
                  onClick={() => setMode(event)}
                  className={cn(
                    'inline-flex h-11 items-center gap-1.5 rounded-control px-3.5 text-[12.5px] font-semibold transition-colors lg:h-10',
                    eventMode === event
                      ? 'bg-primary text-primary-foreground'
                      : 'text-text-secondary hover:bg-surface-hover hover:text-navy-950',
                  )}
                >
                  <Icon className="size-4" aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {eventMode ? (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
            <section
              aria-labelledby="event-composer-heading"
              className="rounded-card border border-border bg-card p-4"
            >
              <h2
                id="event-composer-heading"
                className="font-display text-[15px] font-bold text-navy-950"
              >
                {tr('Soạn sự kiện')}
              </h2>
              <div className="mt-3">
                <EventDraftPanel
                  draft={draft}
                  onDraftChange={setDraft}
                  onConfirmed={() => notify(tr('Đã tạo sự kiện'))}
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

      <Toast message={toast?.message ?? null} />
    </AppShell>
  );
}
