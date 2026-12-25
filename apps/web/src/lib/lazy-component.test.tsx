import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createLazyComponent,
  intentPrefetch,
  isLazyComponentLoaded,
  loadLazyComponent,
  preloadLazyComponent,
  registerLazyComponent,
  type ComponentLoader,
  type ComponentModule,
} from './lazy-component';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((settle, fail) => {
    resolve = settle;
    reject = fail;
  });
  return { promise, resolve, reject };
}

afterEach(() => {
  cleanup();
});

describe('lazy component loading', () => {
  it('dedupes concurrent loads and caches the resolved module', async () => {
    const pending = deferred<ComponentModule<{ label: string }>>();
    const loader = vi.fn(() => pending.promise);
    const first = loadLazyComponent(loader);
    const second = loadLazyComponent(loader);

    expect(loader).toHaveBeenCalledTimes(1);
    expect(isLazyComponentLoaded(loader)).toBe(false);

    const Component = ({ label }: { label: string }) => <span>{label}</span>;
    await act(async () => {
      pending.resolve({ default: Component });
      await first;
    });
    await expect(second).resolves.toEqual({ default: Component });
    expect(isLazyComponentLoaded(loader)).toBe(true);

    const third = await loadLazyComponent(loader);
    expect(third.default).toBe(Component);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('keeps the state of a component that was mounted before its chunk arrived', async () => {
    const Field = (_props: { version: number }) => <input aria-label="Ghi chú" />;
    const Page = createLazyComponent<{ version: number }>(() =>
      Promise.resolve({ default: Field }),
    );
    const { rerender } = render(<Page version={1} />);
    fireEvent.change(await screen.findByLabelText('Ghi chú'), { target: { value: 'đang nhập' } });

    rerender(<Page version={2} />);

    expect(screen.getByLabelText('Ghi chú')).toHaveValue('đang nhập');
  });

  it('clears a failed request so an explicit retry fetches the chunk again', async () => {
    const first = deferred<ComponentModule<object>>();
    const second = deferred<ComponentModule<object>>();
    const loader = vi
      .fn<() => Promise<ComponentModule<object>>>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const failed = loadLazyComponent(loader);
    const joined = loadLazyComponent(loader);
    expect(loader).toHaveBeenCalledTimes(1);

    await act(async () => {
      first.reject(new Error('network down'));
      await Promise.allSettled([failed, joined]);
    });
    expect(isLazyComponentLoaded(loader)).toBe(false);

    const retry = loadLazyComponent(loader);
    expect(loader).toHaveBeenCalledTimes(2);
    const Component = () => <span>Đã tải lại</span>;
    await act(async () => {
      second.resolve({ default: Component });
      await retry;
    });
    expect(isLazyComponentLoaded(loader)).toBe(true);
  });

  it('swallows prefetch failures without marking the loader as loaded', async () => {
    const pending = deferred<ComponentModule<object>>();
    const loader = vi.fn(() => pending.promise);
    const preload = preloadLazyComponent(loader);

    pending.reject(new Error('offline'));
    await expect(preload).resolves.toBeUndefined();
    expect(isLazyComponentLoaded(loader)).toBe(false);
  });

  it('renders synchronously when a component is pre-registered', () => {
    const loader: ComponentLoader<{ label: string }> = vi.fn(() =>
      Promise.reject(new Error('should not load')),
    );
    registerLazyComponent(loader, ({ label }) => <p>{label}</p>);
    const Lazy = createLazyComponent<{ label: string }>(loader);

    render(<Lazy label="Nội dung đồng bộ" />);

    expect(screen.getByText('Nội dung đồng bộ')).toBeInTheDocument();
    expect(loader).not.toHaveBeenCalled();
  });
});

describe('createLazyComponent', () => {
  it('shows the fallback while pending and then renders the component', async () => {
    const pending = deferred<ComponentModule<{ label: string }>>();
    const loader = () => pending.promise;
    const Lazy = createLazyComponent(loader, {
      fallback: (
        <div role="status" aria-label="Đang tải thử">
          Đang tải…
        </div>
      ),
    });

    render(<Lazy label="Nội dung đã tải" />);
    expect(screen.getByRole('status', { name: 'Đang tải thử' })).toBeInTheDocument();

    await act(async () => {
      pending.resolve({ default: ({ label }) => <p>{label}</p> });
      await pending.promise;
    });

    await waitFor(() => expect(screen.getByText('Nội dung đã tải')).toBeInTheDocument());
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows the error fallback after a rejected chunk and recovers on retry', async () => {
    const first = deferred<ComponentModule<object>>();
    const second = deferred<ComponentModule<object>>();
    let attempt = 0;
    const loader = vi.fn(() => {
      attempt += 1;
      return attempt === 1 ? first.promise : second.promise;
    });
    const Lazy = createLazyComponent(loader, {
      fallback: <p>Đang tải…</p>,
      errorFallback: (retry) => (
        <div role="alert">
          <p>Không thể tải nội dung</p>
          <button type="button" onClick={retry}>
            Thử lại
          </button>
        </div>
      ),
    });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    try {
      render(<Lazy />);
      await act(async () => {
        first.reject(new Error('chunk failed'));
        await first.promise.catch(() => undefined);
      });

      const retryButton = await screen.findByRole('button', { name: 'Thử lại' });
      expect(screen.getByText('Không thể tải nội dung')).toBeInTheDocument();
      expect(loader).toHaveBeenCalledTimes(1);

      fireEvent.click(retryButton);
      await waitFor(() => expect(loader).toHaveBeenCalledTimes(2));
      expect(screen.getByText('Đang tải…')).toBeInTheDocument();

      await act(async () => {
        second.resolve({ default: () => <p>Nội dung sau khi thử lại</p> });
        await second.promise;
      });

      await waitFor(() => expect(screen.getByText('Nội dung sau khi thử lại')).toBeInTheDocument());
      expect(screen.queryByText('Không thể tải nội dung')).not.toBeInTheDocument();
    } finally {
      consoleError.mockRestore();
    }
  });
});

describe('intentPrefetch', () => {
  it('triggers preload on pointer, focus and touch intent', () => {
    const preload = vi.fn();
    const handlers = intentPrefetch(preload);

    handlers.onPointerEnter();
    handlers.onFocus();
    handlers.onTouchStart();

    expect(preload).toHaveBeenCalledTimes(3);
  });
});
