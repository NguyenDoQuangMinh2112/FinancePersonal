import brandLogoUrl from '@/assets/brand/finmate-logo.webp';
import brandMarkUrl from '@/assets/brand/finmate-mark.webp';
import { cn } from '@/lib/utils';

interface BrandAssetProps {
  className?: string;
}

/**
 * FinMate icon mark — cropped from the official logo asset in `/logo` and
 * optimized to WebP. Used next to visible brand text, so it stays decorative.
 */
export function BrandMark({ className }: BrandAssetProps) {
  return (
    <img
      src={brandMarkUrl}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={cn('size-10 shrink-0 select-none object-contain', className)}
    />
  );
}

/**
 * Full FinMate lockup (icon + wordmark + tagline) for light surfaces such as
 * the auth card and onboarding header.
 */
export function BrandLogo({ className }: BrandAssetProps) {
  return (
    <img
      src={brandLogoUrl}
      alt="FinMate — Tài chính cá nhân"
      draggable={false}
      className={cn('h-auto w-auto max-w-full select-none object-contain', className)}
    />
  );
}
