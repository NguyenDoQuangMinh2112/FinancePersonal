import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type MiloLoaderVariant = 'page' | 'section' | 'chat';

export interface MiloLoaderProps {
  variant?: MiloLoaderVariant;
  message?: string;
  className?: string;
}

const DEFAULT_MESSAGE = tr('Milo đang tải dữ liệu...');

function ChatLoader({ message, className }: { message: string; className?: string }) {
  return (
    <div className={cn('inline-flex items-center gap-2.5', className)} role="status">
      <span className="relative inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-subtle">
        <span className="absolute inset-0 animate-spin rounded-full border-2 border-primary border-t-transparent motion-reduce:animate-none" />
        <img
          src="/milo/AVATAR.webp"
          alt="Milo"
          width={512}
          height={512}
          draggable={false}
          decoding="async"
          className="size-7 rounded-full object-contain"
        />
      </span>
      <p className="flex items-center gap-1.5 rounded-card border border-primary/40 bg-surface-subtle px-3.5 py-2.5 text-[12.5px] font-medium leading-5 text-navy-950">
        {message}
        <span className="inline-flex gap-0.5" aria-hidden="true">
          <span className="milo-dot size-1 rounded-full bg-text-secondary" />
          <span className="milo-dot size-1 rounded-full bg-text-secondary" />
          <span className="milo-dot size-1 rounded-full bg-text-secondary" />
        </span>
      </p>
    </div>
  );
}

function RunningLoader({
  variant,
  message,
  className,
}: {
  variant: 'page' | 'section';
  message: string;
  className?: string;
}) {
  const isPage = variant === 'page';
  return (
    <div
      className={cn('flex flex-col items-center justify-center gap-3 py-10 text-center', className)}
      role="status"
    >
      <img
        src="/milo/RUNNING.webp"
        alt="Milo"
        width={512}
        height={512}
        draggable={false}
        decoding="async"
        className={cn('milo-running object-contain', isPage ? 'size-24' : 'size-20')}
      />
      <div className="h-1 w-40 overflow-hidden rounded-full bg-primary/20">
        <div className="milo-loader-bar h-full w-1/3 rounded-full bg-primary motion-reduce:animate-none" />
      </div>
      <p className="text-[13px] text-text-secondary">{message}</p>
    </div>
  );
}

/** Milo-branded loading indicator; use in place of a bare spinner while data or an AI reply is pending. */
export function MiloLoader({
  variant = 'section',
  message = DEFAULT_MESSAGE,
  className,
}: MiloLoaderProps) {
  if (variant === 'chat') {
    return <ChatLoader message={message} className={className} />;
  }
  return <RunningLoader variant={variant} message={message} className={className} />;
}
