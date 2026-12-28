import { tr } from '@/lib/i18n';
import type { ReactNode } from 'react';
import { CircleAlert } from 'lucide-react';
import { InfoTooltip } from '@/components/ui/info-tooltip';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

/** Props a FormField hands to its control (spread them onto Input, MoneyInput, Select, …). */
export interface FormControlProps {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
  'aria-required'?: true;
}

interface FormFieldProps {
  id: string;
  label: string;
  required?: boolean;
  /** Under the control: what to enter, why it is needed, and the format when it is not obvious. */
  hint?: ReactNode;
  /** Longer explanation behind an (i) button next to the label, e.g. how the value is used. */
  info?: ReactNode;
  error?: string;
  className?: string;
  children: (control: FormControlProps) => ReactNode;
}

/**
 * Label + control + helper text + error (docs/DESIGN_SYSTEM.md §6.2) with the accessibility
 * wiring done once: the label targets the control, and the control is described by the hint
 * and the error.
 */
export function FormField({
  id,
  label,
  required = false,
  hint,
  info,
  error,
  className,
  children,
}: FormFieldProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={cn('space-y-1.5', className)}>
      <div className="flex items-center gap-1">
        <Label htmlFor={id}>
          {label}
          {required ? (
            <>
              {' '}
              <span aria-hidden="true" className="text-danger">
                *
              </span>
            </>
          ) : null}
        </Label>
        {info ? <InfoTooltip label={tr('Giải thích: {0}', label)}>{info}</InfoTooltip> : null}
      </div>
      {children({
        id,
        'aria-describedby': describedBy,
        'aria-invalid': error ? true : undefined,
        'aria-required': required ? true : undefined,
      })}
      {hint ? (
        <p id={hintId} className="text-xs leading-[18px] text-text-secondary">
          {hint}
        </p>
      ) : null}
      <FieldMessage id={`${id}-error`} message={error} />
    </div>
  );
}

/** Inline validation message (danger text + icon); also usable for errors shared by two fields. */
export function FieldMessage({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="flex items-start gap-1.5 text-xs leading-4 text-danger-text">
      <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </p>
  );
}
