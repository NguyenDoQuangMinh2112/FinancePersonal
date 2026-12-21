import { CircleAlert, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface DataLoadStateProps {
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  label?: string;
}

/** Full-width loading / error panel used while API-backed pages fetch their first snapshot. */
export function DataLoadState({
  loading = false,
  error = null,
  onRetry,
  label = 'Đang tải dữ liệu…',
}: DataLoadStateProps) {
  if (!loading && !error) return null;

  return (
    <div className="mx-auto max-w-6xl">
      <div
        role="status"
        aria-live="polite"
        aria-busy={loading ? true : undefined}
        className="rounded-card border border-border bg-card px-5 py-10 text-center shadow-card"
      >
        {loading ? (
          <div className="flex items-center justify-center gap-2.5 text-sm text-text-secondary">
            <span
              aria-hidden="true"
              className="size-4 animate-spin rounded-full border-2 border-border border-t-primary"
            />
            {label}
          </div>
        ) : (
          <>
            <span
              aria-hidden="true"
              className="mx-auto flex size-11 items-center justify-center rounded-inner bg-danger-bg text-danger-text"
            >
              <CircleAlert className="size-5" strokeWidth={2} />
            </span>
            <p className="mt-3 text-sm font-semibold text-navy-950">Không thể tải dữ liệu</p>
            <p className="mx-auto mt-1 max-w-md text-[12.5px] leading-5 text-text-secondary">
              {error}
            </p>
            {onRetry ? (
              <Button type="button" variant="secondary" className="mt-4" onClick={onRetry}>
                <RefreshCw className="size-4" aria-hidden="true" />
                Thử lại
              </Button>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
