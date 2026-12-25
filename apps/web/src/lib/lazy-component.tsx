import { lazy, Suspense, useMemo, useState, type ComponentType, type ReactNode } from 'react';
import { LazyErrorFallback, LazyLoadErrorBoundary } from './lazy-error-boundary';

export interface ComponentModule<P extends object> {
  default: ComponentType<P>;
}

export type ComponentLoader<P extends object> = () => Promise<ComponentModule<P>>;

interface LazyRegistryEntry {
  loaded?: ComponentType<never>;
  promise?: Promise<ComponentModule<never>>;
}

/**
 * Single-flight module cache keyed by the loader function reference. Keeping
 * loaders as stable references lets hover prefetch, idle prefetch and the
 * eventual render share one network request, and lets the test setup register
 * modules for synchronous rendering.
 */
const registry = new WeakMap<object, LazyRegistryEntry>();

function entryFor(loader: object): LazyRegistryEntry {
  let entry = registry.get(loader);
  if (!entry) {
    entry = {};
    registry.set(loader, entry);
  }
  return entry;
}

/** Register a component synchronously (used by tests to keep sync assertions). */
export function registerLazyComponent<P extends object>(
  loader: ComponentLoader<P>,
  component: ComponentType<P>,
): void {
  const entry = entryFor(loader);
  entry.loaded = component as unknown as ComponentType<never>;
  entry.promise = Promise.resolve({
    default: component as unknown as ComponentType<never>,
  });
}

export function isLazyComponentLoaded<P extends object>(loader: ComponentLoader<P>): boolean {
  return registry.get(loader)?.loaded !== undefined;
}

/**
 * Load a module once. Rejected attempts clear the cached promise so an
 * explicit retry can fetch the chunk again instead of replaying the failure.
 */
export function loadLazyComponent<P extends object>(
  loader: ComponentLoader<P>,
): Promise<ComponentModule<P>> {
  const entry = entryFor(loader);
  if (entry.loaded) {
    return Promise.resolve({
      default: entry.loaded as unknown as ComponentType<P>,
    });
  }
  if (entry.promise) {
    return entry.promise as unknown as Promise<ComponentModule<P>>;
  }
  const promise = loader().then(
    (module) => {
      entry.loaded = module.default as unknown as ComponentType<never>;
      return module;
    },
    (error: unknown) => {
      entry.promise = undefined;
      throw error;
    },
  );
  entry.promise = promise as unknown as Promise<ComponentModule<never>>;
  return promise;
}

/**
 * Warm a lazy chunk without throwing. Used by hover/focus/intent prefetching
 * and idle prefetch so a failed background request never surfaces as an
 * unhandled rejection; the real render will retry or show the error boundary.
 */
export function preloadLazyComponent<P extends object>(loader: ComponentLoader<P>): Promise<void> {
  if (registry.get(loader)?.loaded) return Promise.resolve();
  return loadLazyComponent(loader).then(
    () => undefined,
    () => undefined,
  );
}

export interface IntentPrefetchHandlers {
  onPointerEnter: () => void;
  onFocus: () => void;
  onTouchStart: () => void;
}

/**
 * Build pointer/focus/touch handlers that warm a loader on user intent. Safe
 * to spread on buttons and links; repeated triggers hit the single-flight cache.
 */
export function intentPrefetch(preload: () => unknown): IntentPrefetchHandlers {
  const run = () => {
    void preload();
  };
  return { onPointerEnter: run, onFocus: run, onTouchStart: run };
}

export interface LazyComponentOptions<P extends object> {
  fallback?: ReactNode;
  /** Receives a retry callback and the component props (e.g. dialog `onClose`). */
  errorFallback?: (retry: () => void, props: P) => ReactNode;
  displayName?: string;
}

/**
 * Wrap a component loader with Suspense, a matching skeleton fallback and an
 * error boundary that can retry a failed chunk fetch.
 */
export function createLazyComponent<P extends object>(
  loader: ComponentLoader<P>,
  options: LazyComponentOptions<P> = {},
): ComponentType<P> {
  const { fallback = null, errorFallback } = options;

  function LazyComponent(props: P) {
    const [attempt, setAttempt] = useState(0);
    // Decided once per mount: switching branches after the chunk arrives would remount the page
    // and drop its state (an open form, a pending save).
    const [Preloaded] = useState(
      () => registry.get(loader)?.loaded as unknown as ComponentType<P> | undefined,
    );

    const Lazy = useMemo(() => {
      if (Preloaded) return null;
      return lazy(() => {
        // Capture the attempt so each retry creates a fresh `React.lazy`
        // instance instead of replaying the rejected promise.
        void attempt;
        return loadLazyComponent(loader);
      });
    }, [Preloaded, attempt]);

    if (Preloaded) {
      return <Preloaded {...props} />;
    }

    return (
      <LazyLoadErrorBoundary
        key={attempt}
        fallback={(reset) => {
          const handleRetry = () => {
            reset();
            setAttempt((value) => value + 1);
          };
          return errorFallback ? (
            errorFallback(handleRetry, props)
          ) : (
            <LazyErrorFallback onRetry={handleRetry} compact />
          );
        }}
      >
        <Suspense fallback={fallback}>{Lazy ? <Lazy {...props} /> : null}</Suspense>
      </LazyLoadErrorBoundary>
    );
  }

  LazyComponent.displayName = options.displayName ?? loader.name ?? 'LazyComponent';
  return LazyComponent;
}
