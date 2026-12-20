import type * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Form text input — docs/DESIGN_SYSTEM.md §6.2: 44px control on mobile,
 * 40px from lg; `aria-invalid` switches the border and focus ring to danger.
 */
function Input({ className, type = 'text', ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'flex h-11 w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-text-primary shadow-[0_1px_2px_rgba(23,37,65,0.03)] transition-colors duration-150',
        'placeholder:text-text-tertiary',
        'focus-visible:border-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[rgba(79,125,243,0.22)]',
        'aria-invalid:border-danger aria-invalid:focus-visible:ring-[rgba(241,107,120,0.24)]',
        'disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-text-disabled',
        'lg:h-10',
        className,
      )}
      {...props}
    />
  );
}

export { Input };
