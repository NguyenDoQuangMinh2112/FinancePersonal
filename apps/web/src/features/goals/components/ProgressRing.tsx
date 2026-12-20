import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface ProgressRingProps {
  pct: number;
  /** When provided, the ring exposes `role="progressbar"` with this accessible name. */
  label?: string;
  size?: number;
  strokeWidth?: number;
  from?: string;
  to?: string;
  trackColor?: string;
  className?: string;
  children?: ReactNode;
}

/**
 * Circular progress indicator for the goals and savings page highlights.
 * Renders an SVG gradient arc with arbitrary center content.
 */
export function ProgressRing({
  pct,
  label,
  size = 112,
  strokeWidth = 9,
  from = 'var(--accent-purple)',
  to = '#f5a524',
  trackColor = 'rgba(255, 255, 255, 0.72)',
  className,
  children,
}: ProgressRingProps) {
  const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const clamped = Math.min(100, Math.max(0, Number.isFinite(pct) ? pct : 0));
  const radius = 50 - strokeWidth / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamped / 100);

  return (
    <div
      role={label ? 'progressbar' : undefined}
      aria-label={label}
      aria-valuemin={label ? 0 : undefined}
      aria-valuemax={label ? 100 : undefined}
      aria-valuenow={label ? clamped : undefined}
      className={cn('relative shrink-0', className)}
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 100 100" className="size-full -rotate-0" aria-hidden="true">
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={from} />
            <stop offset="100%" stopColor={to} />
          </linearGradient>
        </defs>
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform="rotate(-90 50 50)"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center leading-tight">
        {children}
      </div>
    </div>
  );
}
