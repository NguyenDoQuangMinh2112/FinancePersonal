/* eslint-disable react-refresh/only-export-components -- shadcn/ui convention exports variants */
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from '@radix-ui/react-slot';
import * as React from 'react';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-control text-sm font-medium transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground shadow-card hover:bg-primary-hover',
        secondary:
          'border border-border bg-secondary text-secondary-foreground hover:bg-surface-hover',
        outline: 'border border-input bg-card text-text-primary hover:bg-surface-hover',
        ghost: 'text-text-primary hover:bg-surface-hover',
        destructive: 'bg-danger text-white hover:bg-danger/90',
        brand:
          'bg-[linear-gradient(100deg,#a78bfa_0%,#7c8cf8_48%,#4f7df3_100%)] text-white shadow-[0_10px_24px_rgba(79,125,243,0.32)] hover:brightness-[1.04] active:brightness-95',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-9 px-3',
        lg: 'h-11 px-6 text-[15px]',
        icon: 'size-10',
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
