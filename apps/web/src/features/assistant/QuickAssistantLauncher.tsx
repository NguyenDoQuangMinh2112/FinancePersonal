import { useCallback, useEffect, useRef, useState } from 'react';
import { MessageCircle, Mic } from 'lucide-react';
import { useLocation } from 'react-router';
import { useAuth } from '@/features/auth/auth-context';
import { LazyAssistantWorkspace, preloadAssistantWorkspace } from './AssistantWorkspace.lazy';

type LauncherMode = 'chat' | 'voice';

/**
 * Global quick-entry dock for the FinMate Assistant, present on every
 * authenticated screen except `/assistant` itself. Two clearly labelled
 * actions: “Chat AI” opens the chat panel; “Báo cáo bằng giọng nối” opens the
 * same panel and starts browser voice capture immediately. The panel is an
 * accessible slide-over dialog that keeps the user on their current page.
 */
export function QuickAssistantLauncher() {
  const { user } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<LauncherMode>('chat');
  const chatButtonRef = useRef<HTMLButtonElement>(null);
  const voiceButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  const displayName = user?.displayName ?? 'bạn';
  const hidden = location.pathname === '/assistant';

  const openPanel = (nextMode: LauncherMode) => {
    void preloadAssistantWorkspace();
    setMode(nextMode);
    setOpen(true);
  };

  const prefetchWorkspaceHandlers = {
    onPointerEnter: () => {
      void preloadAssistantWorkspace();
    },
    onFocus: () => {
      void preloadAssistantWorkspace();
    },
    onTouchStart: () => {
      void preloadAssistantWorkspace();
    },
  };

  const closePanel = useCallback(() => {
    setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      return;
    }
    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      const trigger = mode === 'voice' ? voiceButtonRef.current : chatButtonRef.current;
      trigger?.focus();
    }
  }, [mode, open]);

  if (hidden) return null;

  return (
    <>
      <div className="fixed bottom-4 right-4 z-40 flex items-center gap-2 sm:bottom-6 sm:right-6">
        <button
          ref={chatButtonRef}
          type="button"
          onClick={() => openPanel('chat')}
          {...prefetchWorkspaceHandlers}
          aria-haspopup="dialog"
          aria-expanded={open && mode === 'chat'}
          aria-label="Chat AI — hỏi và báo cáo nhanh"
          className="group flex h-12 items-center gap-2 rounded-full border border-white/80 bg-white/95 pl-2 pr-3.5 text-left text-navy-950 shadow-[0_14px_34px_rgba(23,37,65,0.24)] backdrop-blur-md transition-all hover:-translate-y-0.5 hover:bg-white active:translate-y-0 sm:h-[52px] sm:pl-2.5 sm:pr-4"
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(135deg,#7c8cf8_0%,#a78bfa_100%)] text-white shadow-[0_6px_14px_rgba(124,140,248,0.36)] sm:size-9">
            <MessageCircle className="size-[17px]" aria-hidden="true" />
          </span>
          <span className="flex flex-col items-start leading-none">
            <span className="text-[12.5px] font-bold">Chat AI</span>
            <span className="mt-1 hidden text-[10px] font-medium text-text-secondary sm:block">
              Hỏi &amp; báo cáo nhanh
            </span>
          </span>
        </button>

        <button
          ref={voiceButtonRef}
          type="button"
          onClick={() => openPanel('voice')}
          {...prefetchWorkspaceHandlers}
          aria-haspopup="dialog"
          aria-expanded={open && mode === 'voice'}
          aria-label="Báo cáo bằng giọng nói"
          className="flex h-12 items-center gap-2 rounded-full bg-[linear-gradient(100deg,#a78bfa_0%,#7c8cf8_46%,#4f7df3_100%)] px-3.5 text-left text-white shadow-[0_14px_34px_rgba(79,125,243,0.42)] transition-all hover:-translate-y-0.5 hover:brightness-105 active:translate-y-0 sm:h-[52px] sm:px-4"
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/20 sm:size-9">
            <Mic className="size-[18px]" aria-hidden="true" />
          </span>
          <span className="flex flex-col items-start leading-none">
            <span className="text-[12.5px] font-bold">Báo cáo</span>
            <span className="mt-1 text-[10px] font-medium text-white/90">Bằng giọng nói</span>
          </span>
        </button>
      </div>

      {open && (
        <div className="fixed inset-0 z-50">
          <div
            className="absolute inset-0 bg-navy-950/45 backdrop-blur-[2px]"
            onClick={closePanel}
            aria-hidden="true"
          />
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Trợ lý FinMate"
            className="absolute inset-y-0 right-0 flex w-full max-w-[460px] flex-col overflow-hidden bg-[#fafbff] shadow-[-24px_0_60px_rgba(13,19,58,0.28)] sm:inset-y-3 sm:right-3 sm:rounded-[26px] sm:border sm:border-white/70"
          >
            <LazyAssistantWorkspace
              variant="panel"
              displayName={displayName}
              onClose={closePanel}
              autoStartVoice={mode === 'voice'}
            />
          </section>
        </div>
      )}
    </>
  );
}
