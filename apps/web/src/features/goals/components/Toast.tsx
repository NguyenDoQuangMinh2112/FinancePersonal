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
      <p className="enter-message max-w-md rounded-inner border border-border bg-card px-4 py-3 text-[13px] font-medium leading-5 text-text-primary shadow-popover">
        {message}
      </p>
    </div>
  );
}
