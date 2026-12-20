import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/App';
import { SESSION_STORAGE_KEY } from '@/features/auth/return-to';
import { assistantStorageKey, previewTransactionsKey } from './assistant-storage';
import type { SpeechRecognitionConstructor, SpeechRecognitionEventLike } from './speech';

const MINH_SESSION = {
  id: 'preview-minh@example.com',
  email: 'minh@example.com',
  displayName: 'Minh',
};

function renderApp(initialPath = '/dashboard') {
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(MINH_SESSION));
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <App />
    </MemoryRouter>,
  );
}

function speechEvent(transcript: string, isFinal: boolean): SpeechRecognitionEventLike {
  return {
    resultIndex: 0,
    results: {
      length: 1,
      0: { isFinal, length: 1, 0: { transcript } },
    },
  } as unknown as SpeechRecognitionEventLike;
}

class MockSpeechRecognition {
  static instances: MockSpeechRecognition[] = [];

  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  onstart: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
  abort = vi.fn();

  constructor() {
    MockSpeechRecognition.instances.push(this);
  }
}

function installMockSpeech(): typeof MockSpeechRecognition {
  MockSpeechRecognition.instances = [];
  const speechWindow = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  speechWindow.SpeechRecognition = MockSpeechRecognition as unknown as SpeechRecognitionConstructor;
  return MockSpeechRecognition;
}

afterEach(() => {
  window.localStorage.clear();
  const speechWindow = window as unknown as {
    SpeechRecognition?: unknown;
    webkitSpeechRecognition?: unknown;
  };
  delete speechWindow.SpeechRecognition;
  delete speechWindow.webkitSpeechRecognition;
  vi.restoreAllMocks();
});

describe('Quick Assistant launcher', () => {
  it('shows the quick-entry dock on the dashboard and opens/closes the chat panel', async () => {
    const user = userEvent.setup();
    renderApp();

    const chatButton = screen.getByRole('button', { name: /Chat AI/ });
    const voiceButton = screen.getByRole('button', { name: 'Báo cáo bằng giọng nói' });
    expect(chatButton).toBeInTheDocument();
    expect(voiceButton).toBeInTheDocument();

    await user.click(chatButton);

    const dialog = screen.getByRole('dialog', { name: 'Trợ lý FinMate' });
    expect(within(dialog).getByText(/Chào Minh!/)).toBeInTheDocument();
    expect(
      within(dialog).getByRole('textbox', { name: 'Tin nhắn cho Trợ lý FinMate' }),
    ).toHaveFocus();

    await user.click(within(dialog).getByRole('button', { name: 'Đóng trợ lý' }));
    expect(screen.queryByRole('dialog', { name: 'Trợ lý FinMate' })).not.toBeInTheDocument();
    expect(chatButton).toHaveFocus();
  });

  it('fills the composer from quick suggestion chips without auto-sending', async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole('button', { name: /Chat AI/ }));
    const dialog = screen.getByRole('dialog', { name: 'Trợ lý FinMate' });

    await user.click(within(dialog).getByRole('button', { name: 'Cà phê 30 nghìn' }));

    const composer = within(dialog).getByRole('textbox', {
      name: 'Tin nhắn cho Trợ lý FinMate',
    });
    expect(composer).toHaveValue('cà phê 30 nghìn');
    expect(composer).toHaveFocus();
    expect(
      within(dialog).queryByRole('region', { name: 'Bản nháp chờ xác nhận' }),
    ).not.toBeInTheDocument();
  });

  it('creates reviewable drafts from text and writes the preview ledger only after confirm', async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole('button', { name: /Chat AI/ }));
    const dialog = screen.getByRole('dialog', { name: 'Trợ lý FinMate' });
    const composer = within(dialog).getByRole('textbox', {
      name: 'Tin nhắn cho Trợ lý FinMate',
    });

    await user.type(composer, 'sáng nay ăn phở 45k, cà phê 30 nghìn, chiều grab 52k');
    await user.click(within(dialog).getByRole('button', { name: 'Gửi báo cáo' }));

    expect(within(dialog).getByText(/Mình đã tách được 3 khoản/)).toBeInTheDocument();
    const draft = within(dialog).getByRole('region', { name: 'Bản nháp chờ xác nhận' });
    expect(
      within(draft).getByText('3 khoản · Tổng 127.000đ · Chưa ghi vào sổ'),
    ).toBeInTheDocument();
    expect(within(draft).getByLabelText('Diễn giải khoản 1')).toHaveValue('Ăn phở');
    expect(within(draft).getByLabelText('Số tiền khoản 1')).toHaveValue('45.000');
    expect(within(draft).getByLabelText('Danh mục khoản 1')).toHaveValue('food');
    expect(within(draft).getByLabelText('Tài khoản khoản 1')).toHaveValue('cash');
    expect((within(draft).getByLabelText('Ngày khoản 1') as HTMLInputElement).value).toMatch(
      /^\d{4}-\d{2}-\d{2}$/,
    );
    expect(window.localStorage.getItem(previewTransactionsKey(MINH_SESSION.id))).toBeNull();

    const amount2 = within(draft).getByLabelText('Số tiền khoản 2');
    await user.clear(amount2);
    await user.type(amount2, '35000');
    expect(amount2).toHaveValue('35.000');
    await user.selectOptions(within(draft).getByLabelText('Danh mục khoản 2'), 'fun');
    await user.selectOptions(within(draft).getByLabelText('Tài khoản khoản 2'), 'ewallet');
    await user.click(within(draft).getByRole('button', { name: /Xóa khoản 3/ }));

    expect(within(draft).getByText('2 khoản · Tổng 80.000đ · Chưa ghi vào sổ')).toBeInTheDocument();
    expect(within(draft).queryByLabelText('Diễn giải khoản 3')).not.toBeInTheDocument();
    expect(window.localStorage.getItem(previewTransactionsKey(MINH_SESSION.id))).toBeNull();

    await user.click(within(draft).getByRole('button', { name: /Xác nhận ghi sổ/ }));

    expect(
      within(dialog).queryByRole('region', { name: 'Bản nháp chờ xác nhận' }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).getByText(/Đã lưu 2 khoản vào sổ xem trước trên trình duyệt này/),
    ).toBeInTheDocument();

    const stored = JSON.parse(
      window.localStorage.getItem(previewTransactionsKey(MINH_SESSION.id)) ?? '[]',
    ) as Array<Record<string, unknown>>;
    expect(stored).toHaveLength(2);
    expect(stored.map((entry) => entry.amount)).toEqual([45000, 35000]);
    expect(stored[1]).toMatchObject({
      type: 'EXPENSE',
      description: 'Cà phê',
      categoryId: 'fun',
      accountId: 'ewallet',
      transactionDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });

    const state = JSON.parse(
      window.localStorage.getItem(assistantStorageKey(MINH_SESSION.id)) ?? '{}',
    ) as {
      draft?: unknown;
      history?: Array<{ status?: string; itemCount?: number; totalAmount?: number }>;
    };
    expect(state.draft).toBeNull();
    expect(state.history?.[0]).toMatchObject({
      status: 'CONFIRMED',
      itemCount: 2,
      totalAmount: 80000,
    });
    expect(composer).toBeEnabled();
  });

  it('blocks invalid confirmation, supports discarding and never writes a discarded capture', async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole('button', { name: /Chat AI/ }));
    const dialog = screen.getByRole('dialog', { name: 'Trợ lý FinMate' });
    const composer = within(dialog).getByRole('textbox', {
      name: 'Tin nhắn cho Trợ lý FinMate',
    });
    await user.type(composer, 'cà phê 30 nghìn');
    await user.click(within(dialog).getByRole('button', { name: 'Gửi báo cáo' }));

    const draft = within(dialog).getByRole('region', { name: 'Bản nháp chờ xác nhận' });
    const amount1 = within(draft).getByLabelText('Số tiền khoản 1');
    await user.clear(amount1);
    await user.click(within(draft).getByRole('button', { name: /Xác nhận ghi sổ/ }));

    expect(within(draft).getByRole('alert')).toHaveTextContent('Khoản 1: số tiền phải lớn hơn 0.');
    expect(window.localStorage.getItem(previewTransactionsKey(MINH_SESSION.id))).toBeNull();

    await user.click(within(draft).getByRole('button', { name: /Xóa khoản 1/ }));
    expect(within(draft).getByText(/Không còn khoản nào trong bản nháp/)).toBeInTheDocument();
    expect(within(draft).getByRole('button', { name: /Xác nhận ghi sổ/ })).toBeDisabled();

    await user.click(within(draft).getByRole('button', { name: 'Hủy bản nháp' }));

    expect(
      within(dialog).queryByRole('region', { name: 'Bản nháp chờ xác nhận' }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).getByText('Mình đã hủy bản nháp. Chưa có khoản nào được ghi vào sổ.'),
    ).toBeInTheDocument();
    expect(window.localStorage.getItem(previewTransactionsKey(MINH_SESSION.id))).toBeNull();
    expect(composer).toBeEnabled();
  });
});

describe('Voice reporting', () => {
  it('shows an explicit unsupported-browser fallback when opening voice mode', async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole('button', { name: 'Báo cáo bằng giọng nói' }));
    const dialog = screen.getByRole('dialog', { name: 'Trợ lý FinMate' });

    expect(
      within(dialog).getByText(
        'Trình duyệt của bạn không hỗ trợ nhập giọng nói. Bạn vẫn có thể nhập bằng bàn phím.',
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', {
        name: 'Nhập giọng nói không được hỗ trợ trên trình duyệt này',
      }),
    ).toBeDisabled();
    expect(
      within(dialog).getByRole('textbox', { name: 'Tin nhắn cho Trợ lý FinMate' }),
    ).toHaveFocus();
  });

  it('fills an editable transcript from mocked browser speech and tags voice captures', async () => {
    const user = userEvent.setup();
    const mockSpeech = installMockSpeech();
    renderApp();

    await user.click(screen.getByRole('button', { name: 'Báo cáo bằng giọng nói' }));
    const dialog = screen.getByRole('dialog', { name: 'Trợ lý FinMate' });

    expect(mockSpeech.instances).toHaveLength(1);
    const recognition = mockSpeech.instances[0] as MockSpeechRecognition;
    expect(recognition.lang).toBe('vi-VN');
    expect(recognition.start).toHaveBeenCalledTimes(1);
    expect(within(dialog).getByRole('status')).toHaveTextContent(/Đang nghe/);

    act(() => {
      recognition.onresult?.(speechEvent('sáng nay ăn phở', false));
    });
    const composer = within(dialog).getByRole('textbox', {
      name: 'Tin nhắn cho Trợ lý FinMate',
    });
    expect(composer).toHaveValue('sáng nay ăn phở');

    act(() => {
      recognition.onresult?.(speechEvent('sáng nay ăn phở 45k', true));
      recognition.onend?.();
    });
    expect(composer).toHaveValue('sáng nay ăn phở 45k');
    expect(within(dialog).queryByRole('status')).not.toBeInTheDocument();

    await user.type(composer, ', cà phê 30 nghìn');
    await user.click(within(dialog).getByRole('button', { name: 'Gửi báo cáo' }));

    expect(within(dialog).getByText(/từ giọng nói của bạn/)).toBeInTheDocument();
    const draftRegion = within(dialog).getByRole('region', { name: 'Bản nháp chờ xác nhận' });
    expect(within(draftRegion).getAllByLabelText(/Diễn giải khoản/)).toHaveLength(2);
    expect(window.localStorage.getItem(previewTransactionsKey(MINH_SESSION.id))).toBeNull();

    const state = JSON.parse(
      window.localStorage.getItem(assistantStorageKey(MINH_SESSION.id)) ?? '{}',
    ) as { draft?: { inputType?: string; items?: unknown[] } };
    expect(state.draft?.inputType).toBe('VOICE');
    expect(state.draft?.items).toHaveLength(2);
  });
});

describe('Assistant page route', () => {
  it('opens the full page workspace from the sidebar link and hides the floating dock there', async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole('link', { name: /Trợ lý AI/ }));

    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'Báo cáo chi tiêu bằng chat hoặc giọng nói',
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Trợ lý AI/ })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('button', { name: /Chat AI/ })).not.toBeInTheDocument();
    expect(
      screen.getByRole('textbox', { name: 'Tin nhắn cho Trợ lý FinMate' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('Trợ lý AI · FinMate');
  });
});
