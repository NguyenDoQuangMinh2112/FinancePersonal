import { act, cleanup, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { lazyPage, preloadPage, type PageLoader } from './lazy-page';

function deferredPage() {
  let resolve!: (module: { default: () => ReactElement }) => void;
  const promise = new Promise<{ default: () => ReactElement }>((settle) => {
    resolve = settle;
  });
  const loader: PageLoader = () => promise;
  return { loader, resolve, promise };
}

afterEach(() => {
  cleanup();
});

describe('lazyPage', () => {
  it('renders the shared skeleton while the page chunk is loading, then the page', async () => {
    const { loader, resolve, promise } = deferredPage();
    const Lazy = lazyPage(loader);

    render(<Lazy />);

    const status = screen.getByRole('status', { name: 'Đang tải trang' });
    expect(status).toBeInTheDocument();
    expect(status).toHaveTextContent('Đang tải trang…');
    expect(screen.queryByRole('heading', { name: 'Trang đã tải' })).not.toBeInTheDocument();

    await act(async () => {
      resolve({
        default: () => <h1>Trang đã tải</h1>,
      });
      await promise;
    });

    expect(screen.getByRole('heading', { name: 'Trang đã tải' })).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Đang tải trang' })).not.toBeInTheDocument();
  });

  it('renders synchronously when a page component was pre-registered', () => {
    const { loader } = deferredPage();
    preloadPage(loader, () => <h1>Trang nạp sẵn</h1>);
    const Lazy = lazyPage(loader);

    render(<Lazy />);

    expect(screen.getByRole('heading', { name: 'Trang nạp sẵn' })).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Đang tải trang' })).not.toBeInTheDocument();
  });
});
