import type * as React from 'react';
import { cn } from '@/lib/utils';
import { formatVndDigits, normalizeVndDigits } from '@/lib/vnd-input';

interface MoneyInputProps extends Omit<
  React.ComponentProps<'input'>,
  'value' | 'onChange' | 'type'
> {
  /** Raw whole-VND digits, e.g. "5000000" (empty string when blank). */
  value: string;
  onValueChange: (digits: string) => void;
}

/**
 * MoneyInput — docs/DESIGN_SYSTEM.md §6: whole-VND digits right-aligned with
 * thousands separators while typing and a trailing "đ" suffix.
 */
function MoneyInput({ value, onValueChange, className, ...props }: MoneyInputProps) {
  return (
    <div className="relative">
      <input
        {...props}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        data-slot="money-input"
        value={formatVndDigits(value)}
        onChange={(event) => onValueChange(normalizeVndDigits(event.target.value))}
        className={cn(
          'flex h-11 w-full rounded-control border border-input bg-card px-3 py-2 pr-9 text-right text-sm font-medium text-text-primary tabular-nums shadow-[0_1px_2px_rgba(23,37,65,0.03)] transition-colors duration-150 placeholder:font-normal placeholder:text-text-tertiary',
          'focus-visible:border-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[rgba(79,125,243,0.22)]',
          'aria-invalid:border-danger aria-invalid:focus-visible:ring-[rgba(241,107,120,0.24)]',
          'disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-text-disabled',
          'lg:h-10',
          className,
        )}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm font-medium text-text-secondary"
      >
        đ
      </span>
    </div>
  );
}

export { MoneyInput };
