import { tr } from '@/lib/i18n';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { trapTabKey } from '@/lib/focus-trap';
import { cn } from '@/lib/utils';

interface ModalProps {
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  size?: 'md' | 'lg';
  /** `alertdialog` for confirmations that interrupt the user. */
  role?: 'dialog' | 'alertdialog';
}

/**
 * Lightweight accessible dialog for preview forms. Closes on Escape or a
 * backdrop click; the panel itself stops propagation so inputs stay usable.
 * Focus moves into the panel (unless a field autofocused), Tab cycles inside
 * it, and focus returns to the opener on close.
 */
export function Modal({
  title,
  description,
  onClose,
  children,
  size = 'md',
  role = 'dialog',
}: ModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  // Captured during the first render, before an autoFocus field steals focus.
  const [opener] = useState(() =>
    typeof document === 'undefined' ? null : document.activeElement,
  );

  useEffect(() => {
    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) panel.focus();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [opener]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-[var(--scrim)] p-0 sm:items-center sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="presentation"
    >
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        onKeyDown={(event) => trapTabKey(event, panelRef.current)}
        className={cn(
          'enter-panel flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-modal bg-card shadow-popover sm:rounded-modal',
          size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-lg',
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="font-display text-[19px] font-bold leading-7 tracking-[-0.015em] text-navy-950"
            >
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="mt-0.5 text-[12.5px] leading-5 text-text-secondary">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Đóng')}
            className="-my-1.5 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-control text-text-secondary transition-colors hover:bg-surface-hover hover:text-navy-950 lg:size-10"
          >
            <X className="size-[18px]" aria-hidden="true" />
          </button>
        </div>

        {/* scroll-pb: a focused field must not stop underneath the sticky ModalActions bar. */}
        <div className="min-h-0 flex-1 scroll-pb-20 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
          {children}
        </div>
      </div>
    </div>
  );
}

/** Form buttons that stay visible at the bottom of the dialog while its fields scroll. */
export function ModalActions({ children }: { children: ReactNode }) {
  return (
    // Negative offsets cancel the dialog body's padding, so nothing shows below or beside the bar.
    <div className="sticky -bottom-4 z-10 -mx-4 -mb-4 flex justify-end gap-2 border-t border-border bg-card px-4 py-3 *:flex-1 sm:-mx-6 sm:px-6 sm:*:flex-none">
      {children}
    </div>
  );
}
