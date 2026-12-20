import { useId } from 'react';
import { cn } from '@/lib/utils';

interface BrandMarkProps {
  className?: string;
}

/**
 * FinMate personal mark — rounded coin/wallet with a leaf notch, filled with
 * the brand blue → purple → mint gradient (docs/DESIGN_SYSTEM.md §2.3, §5.1).
 */
export function BrandMark({ className }: BrandMarkProps) {
  const gradientId = `finmate-mark-${useId().replace(/:/g, '')}`;

  return (
    <svg
      viewBox="0 0 40 40"
      className={cn('size-10 shrink-0', className)}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#4f7df3" />
          <stop offset="55%" stopColor="#7c8cf8" />
          <stop offset="100%" stopColor="#35b997" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="36" height="36" rx="12" fill={`url(#${gradientId})`} />
      <path
        d="M13 28V13.5C13 12.67 13.67 12 14.5 12H26"
        fill="none"
        stroke="#ffffff"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M15 20.2H23.5"
        fill="none"
        stroke="#ffffff"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <circle cx="27.2" cy="26.6" r="3.1" fill="#e8f8f2" />
    </svg>
  );
}
