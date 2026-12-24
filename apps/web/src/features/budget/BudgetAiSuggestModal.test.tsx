import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAccessToken } from '@/lib/api-client';
import { BudgetAiSuggestModal } from './BudgetAiSuggestModal';

const SUGGESTION = {
  month: '2026-12',
  cached: false,
  items: [
    {
      categoryId: 'c1',
      categoryName: 'Ăn uống',
      averageSpend: '3000000.00',
      suggestedAmount: '3000000.00',
      reason: 'Bạn ăn uống đều 3 triệu mỗi tháng.',
    },
    {
      categoryId: 'c2',
      categoryName: 'Di chuyển',
      averageSpend: '800000.00',
      suggestedAmount: '800000.00',
      reason: 'Chi di chuyển ổn định.',
    },
  ],
  summary: 'Tổng hạn mức gợi ý vừa phải.',
  miloMood: 'happy',
  context: {
    monthsUsed: ['2026-12', '2026-11', '2026-10'],
    totalIncome: '20000000.00',
    totalSuggested: '3800000.00',
    trimmed: false,
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
  setAccessToken(null);
});

describe('BudgetAiSuggestModal', () => {
  it('fetches on demand, lets the user edit/deselect and applies the chosen items', async () => {
    const fetchMock = vi.fn(async () => Response.json(SUGGESTION));
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('jwt-1');
    const onApply = vi.fn();
    const onClose = vi.fn();

    render(
      <BudgetAiSuggestModal open year={2026} month={12} onApply={onApply} onClose={onClose} />,
    );
    expect(fetchMock).not.toHaveBeenCalled();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Milo gợi ý ngân sách/ }));

    expect(await screen.findByText('Tổng hạn mức gợi ý vừa phải.')).toBeInTheDocument();
    expect(screen.getByText('Bạn ăn uống đều 3 triệu mỗi tháng.')).toBeInTheDocument();

    // Deselect "Di chuyển", edit "Ăn uống" to 2,500,000.
    await user.click(screen.getByRole('checkbox', { name: 'Chọn Di chuyển' }));
    const amountInput = screen.getByLabelText('Hạn mức Ăn uống');
    await user.clear(amountInput);
    await user.type(amountInput, '2500000');

    await user.click(screen.getByRole('button', { name: 'Áp dụng' }));
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith([{ categoryId: 'c1', amountDigits: '2500000' }]);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows the empty-history message without crashing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          ...SUGGESTION,
          items: [],
          summary: 'Chưa có dữ liệu chi tiêu 3 tháng gần đây để gợi ý ngân sách.',
          miloMood: 'encouragement',
        }),
      ),
    );
    setAccessToken('jwt-1');

    render(
      <BudgetAiSuggestModal open year={2026} month={12} onApply={vi.fn()} onClose={vi.fn()} />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Milo gợi ý ngân sách/ }));
    expect(await screen.findByText(/Chưa có dữ liệu chi tiêu/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Áp dụng' })).not.toBeInTheDocument();
  });
});
