import type { CSSProperties, ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface ProgressRingProps {
  pct: number;
  /** When provided, the ring exposes `role="progressbar"` with this accessible name. */
  label?: string;
  size?: number;
  strokeWidth?: number;
  /** Solid colour of the progress arc. */
  from?: string;
  /** Unused since the arc is one flat colour; kept until EventDetailPage stops passing it. */
  to?: string;
  trackColor?: string;
  className?: string;
  children?: ReactNode;
}

/** Circular progress indicator with arbitrary center content. */
export function ProgressRing({
  pct,
  label,
  size = 112,
  strokeWidth = 9,
  from = 'var(--success)',
  trackColor = 'var(--surface-track)',
  className,
  children,
}: ProgressRingProps) {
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
      <svg viewBox="0 0 100 100" className="size-full" aria-hidden="true">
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
          stroke={from}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform="rotate(-90 50 50)"
          className="progress-ring-arc"
          style={{ '--ring-length': circumference } as CSSProperties}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center leading-tight">
        {children}
      </div>
    </div>
  );
}
