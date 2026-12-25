/* eslint-disable react-refresh/only-export-components -- shadcn/ui convention exports variants */
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from '@radix-ui/react-slot';
import * as React from 'react';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-control text-sm font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary-hover',
        secondary:
          'border border-border bg-secondary text-secondary-foreground hover:bg-surface-hover',
        outline: 'border border-input bg-card text-text-primary hover:bg-surface-hover',
        ghost: 'text-text-primary hover:bg-surface-hover',
        destructive: 'bg-danger text-danger-foreground hover:bg-danger/90',
        brand: 'bg-primary text-primary-foreground hover:bg-primary-hover',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-11 px-4 py-2 lg:h-10',
        sm: 'h-11 px-3 lg:h-9',
        lg: 'h-12 px-6 text-[15px] lg:h-11',
        icon: 'size-11 lg:size-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ComponentProps<'button'>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : 'button';

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
