import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LazyDialogError, LazyErrorFallback, PageLoadError } from './lazy-error-boundary';

afterEach(() => {
  cleanup();
});

describe('LazyErrorFallback', () => {
  it('renders retry and reload actions', () => {
    const onRetry = vi.fn();
    const onReload = vi.fn();
    render(<LazyErrorFallback onRetry={onRetry} onReload={onReload} />);

    expect(screen.getByRole('alert')).toHaveTextContent('Không thể tải nội dung');
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tải lại trang' }));

    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onReload).toHaveBeenCalledTimes(1);
  });
});

describe('LazyDialogError', () => {
  it('supports retry, close button and Escape', () => {
    const onRetry = vi.fn();
    const onClose = vi.fn();
    render(
      <LazyDialogError
        title="Không thể tải biểu mẫu"
        description="Thử lại sau."
        onRetry={onRetry}
        onClose={onClose}
      />,
    );

    const dialog = screen.getByRole('alertdialog', { name: 'Không thể tải biểu mẫu' });
    expect(dialog).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe('PageLoadError', () => {
  it('renders the full-page error and retries', () => {
    const onRetry = vi.fn();
    render(<PageLoadError onRetry={onRetry} />);

    expect(screen.getByText('Không thể tải trang')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
