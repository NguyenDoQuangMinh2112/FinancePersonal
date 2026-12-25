import type * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Static placeholder block matching the final geometry. Decorative (`aria-hidden`)
 * because the enclosing loading region announces status once.
 */
export function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn('bg-skeleton', className)}
      {...props}
    />
  );
}

interface SkeletonTextProps {
  lines?: number;
  className?: string;
  lineClassName?: string;
}

/** Stacked text-line placeholders with a shorter last line. */
export function SkeletonText({ lines = 3, className, lineClassName }: SkeletonTextProps) {
  return (
    <div className={cn('space-y-2', className)}>
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton
          key={index}
          className={cn(
            'h-3 rounded-control',
            index === lines - 1 ? 'w-3/5' : 'w-full',
            lineClassName,
          )}
        />
      ))}
    </div>
  );
}
