import type * as React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

interface SelectProps extends React.ComponentProps<'select'> {
  wrapperClassName?: string;
}

/** Native select styled like Input, used for profile, timezone and account type pickers. */
function Select({ className, wrapperClassName, children, ...props }: SelectProps) {
  return (
    <div className={cn('relative', wrapperClassName)}>
      <select
        data-slot="select"
        className={cn(
          'flex h-11 w-full appearance-none rounded-control border border-input bg-card px-3 py-2 pr-9 text-sm text-text-primary transition-colors duration-150',
          'focus-visible:border-primary',
          'aria-invalid:border-danger',
          'disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-text-disabled',
          'lg:h-10',
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-text-tertiary"
        aria-hidden="true"
      />
    </div>
  );
}

export { Select };
