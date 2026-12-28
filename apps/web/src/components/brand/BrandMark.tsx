import { tr } from '@/lib/i18n';
import brandLogoUrl from '@/assets/brand/finmate-logo.webp';
import brandMarkUrl from '@/assets/brand/finmate-mark.webp';
import { cn } from '@/lib/utils';

interface BrandAssetProps {
  className?: string;
}

/**
 * FinMate icon mark - cropped from the official logo asset in `/logo` and
 * optimized to WebP. Used next to visible brand text, so it stays decorative.
 */
export function BrandMark({ className }: BrandAssetProps) {
  return (
    <img
      src={brandMarkUrl}
      alt=""
      width={256}
      height={256}
      aria-hidden="true"
      draggable={false}
      decoding="async"
      className={cn('size-10 shrink-0 select-none object-contain', className)}
    />
  );
}

/**
 * Full FinMate lockup (icon + wordmark + tagline) for light surfaces such as
 * the auth card and onboarding header. It is the only above-the-fold image on
 * those screens, so it asks for high fetch priority.
 */
export function BrandLogo({ className }: BrandAssetProps) {
  return (
    <img
      src={brandLogoUrl}
      alt={tr('FinMate - Tài chính cá nhân')}
      width={768}
      height={241}
      draggable={false}
      fetchPriority="high"
      decoding="async"
      className={cn('h-auto w-auto max-w-full select-none object-contain', className)}
    />
  );
}
