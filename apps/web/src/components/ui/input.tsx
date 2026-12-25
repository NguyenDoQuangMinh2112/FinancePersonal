import type * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Form text input: 44px control on mobile, 40px from lg; `aria-invalid` switches the
 * border to danger. Focus uses the global 3px outline token.
 */
function Input({ className, type = 'text', ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'flex h-11 w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-text-primary transition-colors duration-150',
        'placeholder:text-text-tertiary',
        'focus-visible:border-primary',
        'aria-invalid:border-danger',
        'disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-text-disabled',
        'lg:h-10',
        className,
      )}
      {...props}
    />
  );
}

export { Input };
