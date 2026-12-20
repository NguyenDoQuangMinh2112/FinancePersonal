import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Skeleton, SkeletonText } from '@/components/ui/skeleton';
import {
  AssistantPageSkeleton,
  AssistantPanelSkeleton,
  AuthPageSkeleton,
  CalendarPageSkeleton,
  DashboardPageSkeleton,
  DialogSkeleton,
  EventDetailSkeleton,
  FinanceChartSkeleton,
  ListPageSkeleton,
  PageSkeleton,
  ShoppingPageSkeleton,
} from './PageSkeleton';

afterEach(() => {
  cleanup();
});

describe('route skeleton variants', () => {
  const variants = [
    ['page', PageSkeleton],
    ['dashboard', DashboardPageSkeleton],
    ['calendar', CalendarPageSkeleton],
    ['event-detail', EventDetailSkeleton],
    ['shopping', ShoppingPageSkeleton],
    ['list', ListPageSkeleton],
    ['auth', AuthPageSkeleton],
    ['assistant', AssistantPageSkeleton],
  ] as const;

  for (const [variant, SkeletonComponent] of variants) {
    it(`renders the ${variant} skeleton as a single loading status`, () => {
      const { container } = render(<SkeletonComponent />);
      const status = screen.getByRole('status', { name: 'Đang tải trang' });

      expect(status).toHaveAttribute('data-skeleton', variant);
      expect(status).toHaveTextContent('Đang tải trang…');
      expect(container.querySelectorAll('[role="status"]')).toHaveLength(1);
      expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
    });
  }
});

describe('component skeleton variants', () => {
  it('announces the dialog skeleton and accepts a custom label', () => {
    const { rerender } = render(<DialogSkeleton />);
    expect(screen.getByRole('status', { name: 'Đang tải biểu mẫu' })).toHaveAttribute(
      'data-skeleton',
      'dialog',
    );

    rerender(<DialogSkeleton label="Đang tải biểu mẫu sự kiện" />);
    expect(screen.getByRole('status', { name: 'Đang tải biểu mẫu sự kiện' })).toBeInTheDocument();
  });

  it('announces the assistant panel and finance chart skeletons', () => {
    render(
      <>
        <AssistantPanelSkeleton />
        <FinanceChartSkeleton />
      </>,
    );

    expect(screen.getByRole('status', { name: 'Đang tải trợ lý' })).toHaveAttribute(
      'data-skeleton',
      'assistant-panel',
    );
    expect(screen.getByRole('status', { name: 'Đang tải biểu đồ tài chính' })).toHaveAttribute(
      'data-skeleton',
      'chart',
    );
  });

  it('keeps skeleton primitives decorative and motion-safe', () => {
    render(
      <>
        <Skeleton className="h-4 w-10" />
        <SkeletonText lines={2} />
      </>,
    );

    const primitives = document.querySelectorAll('[data-slot="skeleton"]');
    expect(primitives).toHaveLength(3);
    for (const primitive of primitives) {
      expect(primitive).toHaveAttribute('aria-hidden', 'true');
      expect(primitive).toHaveClass('bg-skeleton', 'motion-safe:animate-pulse');
    }
  });
});
