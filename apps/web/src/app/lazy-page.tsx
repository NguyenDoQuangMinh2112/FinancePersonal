import { lazy, Suspense, type ComponentType, type LazyExoticComponent } from 'react';
import { PageSkeleton } from '@/components/layout/PageSkeleton';

export interface PageModule {
  default: ComponentType;
}

export type PageLoader = () => Promise<PageModule>;

/**
 * Modules pre-registered through `preloadPage` render synchronously. The test
 * setup uses this to keep existing synchronous assertions while production
 * still code-splits every route behind `React.lazy`.
 */
const loadedPages = new Map<PageLoader, ComponentType>();
const lazyPages = new Map<PageLoader, LazyExoticComponent<ComponentType>>();

export function preloadPage(loader: PageLoader, component: ComponentType): void {
  loadedPages.set(loader, component);
}

export function lazyPage(loader: PageLoader): ComponentType {
  let LazyComponent = lazyPages.get(loader);
  if (!LazyComponent) {
    LazyComponent = lazy(async () => {
      const module = await loader();
      loadedPages.set(loader, module.default);
      return module;
    });
    lazyPages.set(loader, LazyComponent);
  }
  const Lazy = LazyComponent;

  function LazyPage() {
    const LoadedPage = loadedPages.get(loader);
    if (LoadedPage) return <LoadedPage />;
    return (
      <Suspense fallback={<PageSkeleton />}>
        <Lazy />
      </Suspense>
    );
  }

  LazyPage.displayName = `LazyPage(${loader.name || 'page'})`;
  return LazyPage;
}
