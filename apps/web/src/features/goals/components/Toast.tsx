import { Sparkles } from 'lucide-react';

interface ToastProps {
  message: string | null;
}

/** Fixed bottom toast matching the Budget/Settings pages; only rendered when visible. */
export function Toast({ message }: ToastProps) {
  if (!message) return null;
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-28 z-50 flex justify-center px-4 lg:bottom-8"
    >
      <p className="flex max-w-md items-center gap-2 rounded-pill bg-navy-950 px-4 py-2.5 text-[12.5px] font-medium leading-5 text-white shadow-popover">
        <Sparkles className="size-4 shrink-0 text-mint-400" aria-hidden="true" />
        {message}
      </p>
    </div>
  );
}
