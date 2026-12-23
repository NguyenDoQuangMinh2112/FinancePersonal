import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FormField } from './form-field';
import { InfoTooltip } from './info-tooltip';
import { Input } from './input';
import { PageGuide } from './page-guide';

describe('FormField', () => {
  it('labels the control and describes it with the hint, then the error', () => {
    const { rerender } = render(
      <FormField id="goal-name" label="Tên mục tiêu" required hint="Tên hiện trong danh sách.">
        {(field) => <Input {...field} />}
      </FormField>,
    );
    const input = screen.getByRole('textbox', { name: /Tên mục tiêu/ });
    expect(input).toHaveAttribute('aria-required', 'true');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).toHaveAccessibleDescription('Tên hiện trong danh sách.');

    rerender(
      <FormField
        id="goal-name"
        label="Tên mục tiêu"
        required
        hint="Tên hiện trong danh sách."
        error="Nhập tên mục tiêu."
      >
        {(field) => <Input {...field} />}
      </FormField>,
    );
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Tên hiện trong danh sách. Nhập tên mục tiêu.');
  });

  it('explains the field in a tooltip reachable by keyboard, and Escape closes only the tooltip', async () => {
    const user = userEvent.setup();
    let escapesSeenByDocument = 0;
    const onDocumentKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') escapesSeenByDocument += 1;
    };
    document.addEventListener('keydown', onDocumentKeyDown);
    try {
      render(
        <FormField id="goal-target" label="Số tiền mục tiêu" info="Dùng để tính tiến độ.">
          {(field) => <Input {...field} />}
        </FormField>,
      );
      const trigger = screen.getByRole('button', { name: 'Giải thích: Số tiền mục tiêu' });
      expect(trigger).toHaveAccessibleDescription('Dùng để tính tiến độ.');
      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

      await user.tab();
      expect(trigger).toHaveFocus();
      expect(screen.getByRole('tooltip')).toHaveTextContent('Dùng để tính tiến độ.');

      await user.keyboard('{Escape}');
      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
      expect(escapesSeenByDocument).toBe(0);
      await user.keyboard('{Escape}');
      expect(escapesSeenByDocument).toBe(1);
    } finally {
      document.removeEventListener('keydown', onDocumentKeyDown);
    }
  });
});

describe('InfoTooltip', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shifts its bubble back inside a narrow screen when it would overflow the right edge', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(375);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      // The bubble opens 200px from the left and is 256px wide: 89px past 375 - 8.
      const left = this.getAttribute('role') === 'tooltip' ? 200 : 0;
      const width = this.getAttribute('role') === 'tooltip' ? 256 : 0;
      return { left, right: left + width, top: 0, bottom: 40, width, height: 40 } as DOMRect;
    });
    render(<InfoTooltip label="Giải thích: Tổng chi">Tổng các khoản chi trong tháng.</InfoTooltip>);

    await user.tab();
    expect(screen.getByRole('tooltip')).toHaveStyle({ transform: 'translateX(-89px)' });
  });
});

describe('PageGuide', () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  const renderGuide = () =>
    render(
      <PageGuide
        id="budget"
        summary="Ngân sách giúp bạn đặt hạn mức chi."
        steps={['Chọn tháng.', 'Đặt hạn mức cho từng danh mục.']}
      />,
    );

  it('shows the summary and reveals the steps on demand', async () => {
    const user = userEvent.setup();
    renderGuide();
    expect(screen.getByText('Ngân sách giúp bạn đặt hạn mức chi.')).toBeVisible();
    expect(screen.queryByText('Chọn tháng.')).not.toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Xem cách dùng' }));
    expect(screen.getByText('Chọn tháng.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Thu gọn' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('remembers that it was hidden and can be reopened', async () => {
    const user = userEvent.setup();
    const { unmount } = renderGuide();
    await user.click(screen.getByRole('button', { name: 'Ẩn hướng dẫn trang' }));
    expect(screen.queryByText('Ngân sách giúp bạn đặt hạn mức chi.')).not.toBeInTheDocument();
    unmount();

    renderGuide();
    expect(screen.queryByText('Ngân sách giúp bạn đặt hạn mức chi.')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Xem hướng dẫn trang' }));
    expect(screen.getByText('Ngân sách giúp bạn đặt hạn mức chi.')).toBeVisible();
  });
});
