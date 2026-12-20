import type * as React from 'react';
import { CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export type AlertBannerTone = 'info' | 'warning' | 'danger' | 'success';

const TONE_STYLES: Record<AlertBannerTone, { container: string; icon: LucideIcon }> = {
  info: { container: 'border-info/25 bg-info-bg text-info-text', icon: Info },
  warning: { container: 'border-warning/30 bg-warning-bg text-warning-text', icon: TriangleAlert },
  danger: { container: 'border-danger/25 bg-danger-bg text-danger-text', icon: CircleAlert },
  success: { container: 'border-success/25 bg-success-bg text-success-text', icon: CircleCheck },
};

interface AlertBannerProps extends Omit<React.ComponentProps<'div'>, 'title'> {
  tone?: AlertBannerTone;
  title?: string;
}

/**
 * AlertBanner — docs/DESIGN_SYSTEM.md §6: tinted banner with icon, title and
 * body, used for inline server errors, notices and warnings.
 */
export function AlertBanner({
  tone = 'info',
  title,
  className,
  children,
  ...props
}: AlertBannerProps) {
  const { container, icon: Icon } = TONE_STYLES[tone];

  return (
    <div
      data-slot="alert-banner"
      className={cn(
        'flex items-start gap-2.5 rounded-inner border px-3 py-2.5 text-[12.5px] leading-[18px]',
        container,
        className,
      )}
      {...props}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title ? <p className="font-semibold">{title}</p> : null}
        <div className={cn(title && 'mt-0.5', 'text-[12px] leading-[18px] opacity-90')}>
          {children}
        </div>
      </div>
    </div>
  );
}
