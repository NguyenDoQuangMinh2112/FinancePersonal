import { Component, useEffect, type ReactNode } from 'react';
import { CircleAlert, RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';

interface LazyLoadErrorBoundaryProps {
  children: ReactNode;
  /** Render the error UI; call `reset` to clear the boundary before retrying. */
  fallback: (reset: () => void) => ReactNode;
}

interface LazyLoadErrorBoundaryState {
  error: Error | null;
}

/**
 * Catches rejected dynamic imports or render errors from lazy components and
 * lets the caller offer a retry that recreates the `React.lazy` instance.
 */
export class LazyLoadErrorBoundary extends Component<
  LazyLoadErrorBoundaryProps,
  LazyLoadErrorBoundaryState
> {
  override state: LazyLoadErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): LazyLoadErrorBoundaryState {
    return { error: error instanceof Error ? error : new Error('Lazy load failed') };
  }

  reset = () => {
    this.setState({ error: null });
  };

  override render() {
    if (this.state.error) {
      return this.props.fallback(this.reset);
    }
    return this.props.children;
  }
}

interface LazyErrorFallbackProps {
  onRetry: () => void;
  onReload?: () => void;
  title?: string;
  description?: string;
  /** Compact inline card for cards, charts, dialogs and panels. */
  compact?: boolean;
  className?: string;
}

/** Friendly retry UI shown when a lazy chunk fails to load. */
export function LazyErrorFallback({
  onRetry,
  onReload,
  title = 'Không thể tải nội dung',
  description = 'Đã xảy ra lỗi khi tải nội dung. Vui lòng kiểm tra kết nối và thử lại.',
  compact = false,
  className,
}: LazyErrorFallbackProps) {
  return (
    <div
      role="alert"
      data-skeleton-error="true"
      className={cn(
        'flex flex-col items-center justify-center rounded-card border border-dashed border-border-strong bg-surface-subtle px-4 text-center',
        compact ? 'gap-2 py-6' : 'gap-2.5 px-6 py-10',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'flex items-center justify-center rounded-inner bg-danger-bg text-danger-text',
          compact ? 'size-9' : 'size-11',
        )}
      >
        <CircleAlert className={compact ? 'size-4' : 'size-5'} aria-hidden="true" />
      </span>
      <p
        className={cn(
          'font-display font-bold text-navy-950',
          compact ? 'text-[13.5px]' : 'text-[16px]',
        )}
      >
        {title}
      </p>
      <p className="max-w-sm text-[12px] leading-5 text-text-secondary">{description}</p>
      <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-control bg-primary px-3.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-primary-hover"
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          Thử lại
        </button>
        {onReload ? (
          <button
            type="button"
            onClick={onReload}
            className="inline-flex h-9 items-center justify-center rounded-control border border-border bg-card px-3.5 text-[12.5px] font-semibold text-text-secondary transition-colors hover:bg-surface-hover hover:text-navy-950"
          >
            Tải lại trang
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** Full-page error state shown when a route chunk fails to load. */
export function PageLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="app-canvas flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <LazyErrorFallback
          title="Không thể tải trang"
          description="Trang chưa tải được. Kiểm tra kết nối mạng rồi thử lại."
          onRetry={onRetry}
          onReload={() => window.location.reload()}
          className="bg-card shadow-card"
        />
      </div>
    </div>
  );
}

interface LazyDialogErrorProps {
  onRetry: () => void;
  onClose?: () => void;
  title?: string;
  description?: string;
}

/**
 * Modal-shaped error state for a lazy dialog chunk. Keeps the overlay and a
 * close path so users are never trapped behind a failed form module.
 */
export function LazyDialogError({ onRetry, onClose, title, description }: LazyDialogErrorProps) {
  useEffect(() => {
    if (!onClose) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-navy-950/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="presentation"
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={title ?? 'Không thể tải biểu mẫu'}
        className="w-full rounded-t-modal bg-card p-4 shadow-popover sm:max-w-md sm:rounded-modal sm:p-5"
      >
        <LazyErrorFallback
          compact
          title={title}
          description={description}
          onRetry={onRetry}
          className="border-0 bg-transparent px-0 py-2"
        />
        {onClose ? (
          <div className="mt-2 flex justify-center">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 items-center justify-center rounded-control border border-border bg-card px-3.5 text-[12.5px] font-semibold text-text-secondary transition-colors hover:bg-surface-hover hover:text-navy-950"
            >
              Đóng
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
