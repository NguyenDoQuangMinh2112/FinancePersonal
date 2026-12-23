import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SavingsContributionDto } from '@finmate/contracts';
import { setAccessToken } from '@/lib/api-client';
import { SavingsEntryDialog } from './SavingsEntryDialog';

const GOAL = {
  id: 'sg-1',
  name: 'Quỹ khẩn cấp',
  currentBalance: '30000000.00',
  account: { id: 'acc-fund', name: 'Tiết kiệm - Quỹ khẩn cấp', type: 'SAVINGS', isArchived: false },
};

const CONTRIBUTION: SavingsContributionDto = {
  id: 'sc-1',
  goalId: 'sg-1',
  direction: 'CONTRIBUTE',
  amount: '5000000.00',
  contributionDate: '2026-12-01',
  note: null,
  fromAccount: { id: 'acc-old', name: 'Ví cũ', type: 'CASH' },
  toAccount: { id: 'acc-fund', name: 'Tiết kiệm - Quỹ khẩn cấp', type: 'SAVINGS' },
  transferId: 'tr-1',
  runningBalance: '30000000.00',
  createdAt: '2026-12-01T00:00:00.000Z',
};

afterEach(() => {
  vi.unstubAllGlobals();
  setAccessToken(null);
});

describe('SavingsEntryDialog', () => {
  it('keeps an archived source account when editing other fields', async () => {
    const user = userEvent.setup();
    let patchBody: unknown;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('/accounts')) {
          // `/accounts` omits archived accounts, so "Ví cũ" is not listed.
          return Response.json({
            data: [
              { id: 'acc-bank', name: 'Vietcombank', balance: '1000000.00', isArchived: false },
            ],
          });
        }
        patchBody = JSON.parse(String(init?.body));
        return Response.json({ contribution: CONTRIBUTION });
      }),
    );
    setAccessToken('jwt-1');
    const onSaved = vi.fn();

    render(
      <QueryClientProvider client={new QueryClient()}>
        <SavingsEntryDialog
          goal={GOAL as never}
          direction="CONTRIBUTE"
          contribution={CONTRIBUTION}
          onClose={vi.fn()}
          onSaved={onSaved}
        />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole('option', { name: 'Ví cũ (đã lưu trữ)' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Từ tài khoản/)).toHaveValue('acc-old');
    await user.type(screen.getByLabelText(/Ghi chú/), 'Điều chỉnh');
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(patchBody).toEqual({
      amount: '5000000.00',
      contributionDate: '2026-12-01',
      note: 'Điều chỉnh',
    });
  });
});
