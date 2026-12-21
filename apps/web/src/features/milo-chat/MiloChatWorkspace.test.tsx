import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAccessToken } from '@/lib/api-client';
import { MiloChatWorkspace } from './MiloChatWorkspace';

const PROPOSAL_ID = '22222222-2222-4222-8222-222222222222';
const CONVERSATION_ID = '11111111-1111-4111-8111-111111111111';

function sseResponse(): Response {
  const body = [
    'event: status\ndata: {"message":"Milo đang đọc..."}\n\n',
    'event: milo_mood\ndata: {"mood":"saving"}\n\n',
    'event: text_delta\ndata: {"delta":"Mình đã ghi nhận khoản chi 450.000đ."}\n\n',
    `event: proposal\ndata: {"proposalId":"${PROPOSAL_ID}","actionType":"create_transaction","summaryVi":"Chi 450.000đ — Ăn lẩu (2026-12-20)","payload":{"amount":"450000.00","description":"Ăn lẩu","transactionDate":"2026-12-20"},"expiresAt":"2026-12-21T13:00:00.000Z"}\n\n`,
    `event: done\ndata: {"conversationId":"${CONVERSATION_ID}"}\n\n`,
  ].join('');
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(body));
      controller.close();
    },
  });
  return new Response(stream, { status: 200 });
}

function renderWorkspace() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MiloChatWorkspace variant="page" displayName="Minh" />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  setAccessToken(null);
  sessionStorage.clear();
});

describe('MiloChatWorkspace', () => {
  it('sends a message, renders the streamed reply and an approval card, then approves it', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/ai/chat/stream')) return sseResponse();
      if (url.includes(`/ai/proposals/${PROPOSAL_ID}/approve`)) {
        return new Response(JSON.stringify({ transaction: { id: 'txn-1' } }), { status: 200 });
      }
      throw new Error(`Unexpected fetch to ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('jwt-1');

    const user = userEvent.setup();
    renderWorkspace();

    expect(screen.getByText(/Chào Minh/)).toBeInTheDocument();

    await user.type(screen.getByLabelText('Nhắn với Milo'), 'hôm qua ăn lẩu hết 450k');
    await user.click(screen.getByRole('button', { name: 'Gửi' }));

    expect(await screen.findByText('hôm qua ăn lẩu hết 450k')).toBeInTheDocument();
    expect(await screen.findByText(/Mình đã ghi nhận khoản chi/)).toBeInTheDocument();
    expect(await screen.findByText(/Chi 450.000đ — Ăn lẩu/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Lưu' }));

    expect(await screen.findByText('Đã lưu vào sổ giao dịch!')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining(`/ai/proposals/${PROPOSAL_ID}/approve`),
      expect.objectContaining({ method: 'POST' }),
    );
    await waitFor(() =>
      expect(sessionStorage.getItem('finmate.milo-chat.conversationId')).toBe(CONVERSATION_ID),
    );
  });

  it('firing Lưu twice back-to-back (double-click) only sends one approve request', async () => {
    let approveCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/ai/chat/stream')) return sseResponse();
      if (url.includes(`/ai/proposals/${PROPOSAL_ID}/approve`)) {
        approveCalls += 1;
        return new Response(JSON.stringify({ transaction: { id: 'txn-1' } }), { status: 200 });
      }
      throw new Error(`Unexpected fetch to ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('jwt-1');

    const user = userEvent.setup();
    renderWorkspace();

    await user.type(screen.getByLabelText('Nhắn với Milo'), 'hôm qua ăn lẩu hết 450k');
    await user.click(screen.getByRole('button', { name: 'Gửi' }));
    await screen.findByText(/Chi 450.000đ — Ăn lẩu/);

    const saveButton = screen.getByRole('button', { name: 'Lưu' });
    // Two synchronous events in the same tick, before React commits the
    // disabled re-render — exactly what a real double-click races against.
    fireEvent.click(saveButton);
    fireEvent.click(saveButton);

    await screen.findByText('Đã lưu vào sổ giao dịch!');
    expect(approveCalls).toBe(1);
  });

  it('lets the user edit the amount before approving, and sends the edited payload', async () => {
    let approveBody: unknown;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/ai/chat/stream')) return sseResponse();
      if (url.includes('/accounts')) {
        return new Response(
          JSON.stringify({ data: [{ id: 'acct-1', name: 'Ví tiền mặt', isArchived: false }] }),
          { status: 200 },
        );
      }
      if (url.includes('/categories')) {
        return new Response(
          JSON.stringify({ data: [{ id: 'cat-1', name: 'Ăn uống', isArchived: false }] }),
          { status: 200 },
        );
      }
      if (url.includes(`/ai/proposals/${PROPOSAL_ID}/approve`)) {
        approveBody = init?.body ? JSON.parse(String(init.body)) : undefined;
        return new Response(JSON.stringify({ transaction: { id: 'txn-1' } }), { status: 200 });
      }
      throw new Error(`Unexpected fetch to ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('jwt-1');

    const user = userEvent.setup();
    renderWorkspace();

    await user.type(screen.getByLabelText('Nhắn với Milo'), 'hôm qua ăn lẩu hết 450k');
    await user.click(screen.getByRole('button', { name: 'Gửi' }));
    await screen.findByText(/Chi 450.000đ — Ăn lẩu/);

    await user.click(screen.getByRole('button', { name: 'Chỉnh sửa' }));
    const amountInput = await screen.findByLabelText('Số tiền');
    await user.clear(amountInput);
    await user.type(amountInput, '500000');

    await user.click(screen.getByRole('button', { name: 'Lưu' }));

    await screen.findByText('Đã lưu vào sổ giao dịch!');
    expect(approveBody).toMatchObject({ payload: { amount: '500000' } });
  });

  it('restores messages and a still-pending proposal from the server after a refresh', async () => {
    sessionStorage.setItem('finmate.milo-chat.conversationId', CONVERSATION_ID);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes(`/ai/conversations/${CONVERSATION_ID}`)) {
        return new Response(
          JSON.stringify({
            id: CONVERSATION_ID,
            title: null,
            messages: [
              {
                id: 'm1',
                role: 'user',
                content: 'cà phê 30 nghìn',
                miloMood: null,
                createdAt: expiresAt,
              },
              {
                id: 'm2',
                role: 'assistant',
                content: 'Mình đã ghi nhận khoản chi 30.000đ.',
                miloMood: 'saving',
                createdAt: expiresAt,
              },
            ],
            proposals: [
              {
                proposalId: PROPOSAL_ID,
                actionType: 'create_transaction',
                summaryVi: 'Chi 30.000đ — Cà phê (2026-12-20)',
                payload: {
                  amount: '30000.00',
                  description: 'Cà phê',
                  transactionDate: '2026-12-20',
                },
                expiresAt,
                status: 'PENDING',
              },
            ],
          }),
          { status: 200 },
        );
      }
      throw new Error(`Unexpected fetch to ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('jwt-1');

    renderWorkspace();

    expect(await screen.findByText('Mình đã ghi nhận khoản chi 30.000đ.')).toBeInTheDocument();
    expect(await screen.findByText(/Chi 30.000đ — Cà phê/)).toBeInTheDocument();
  });
});
