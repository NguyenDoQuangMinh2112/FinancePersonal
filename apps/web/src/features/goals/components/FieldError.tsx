import { CircleAlert } from 'lucide-react';

interface FieldErrorProps {
  id: string;
  message?: string;
}

/** Inline validation message shared by the goal and savings forms. */
export function FieldError({ id, message }: FieldErrorProps) {
  if (!message) return null;
  return (
    <p id={id} className="flex items-start gap-1.5 text-xs leading-4 text-danger-text">
      <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </p>
  );
}
