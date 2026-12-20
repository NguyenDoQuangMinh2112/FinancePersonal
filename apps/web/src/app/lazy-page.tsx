import type { ComponentType, ReactNode } from 'react';
import { PageSkeleton } from '@/components/layout/PageSkeleton';
import { PageLoadError } from '@/lib/lazy-error-boundary';
import {
  createLazyComponent,
  preloadLazyComponent,
  registerLazyComponent,
} from '@/lib/lazy-component';

export interface PageModule {
  default: ComponentType;
}

export type PageLoader = () => Promise<PageModule>;

export interface LazyPageOptions {
  /** Route-specific skeleton shown while the page chunk is fetched. */
  fallback?: ReactNode;
  displayName?: string;
}

/**
 * Modules pre-registered through `preloadPage` render synchronously. The test
 * setup uses this to keep existing synchronous assertions while production
 * still code-splits every route behind `React.lazy`.
 */
export function preloadPage(loader: PageLoader, component: ComponentType): void {
  registerLazyComponent(loader, component);
}

/**
 * Trigger the route chunk fetch without rendering. Single-flight with the
 * render path so hover/focus/idle prefetch requests are shared and deduped.
 */
export function preloadPageLoader(loader: PageLoader): Promise<void> {
  return preloadLazyComponent(loader);
}

export function lazyPage(loader: PageLoader, options: LazyPageOptions = {}): ComponentType {
  return createLazyComponent(loader, {
    fallback: options.fallback ?? <PageSkeleton />,
    errorFallback: (retry) => <PageLoadError onRetry={retry} />,
    displayName: options.displayName ?? `LazyPage(${loader.name || 'page'})`,
  });
}
