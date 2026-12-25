import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAccessToken } from '@/lib/api-client';
import { MiloChatWorkspace } from './MiloChatWorkspace';

const PROPOSAL_ID = '22222222-2222-4222-8222-222222222222';
const CONVERSATION_ID = '11111111-1111-4111-8111-111111111111';
const BREAKFAST = '33333333-3333-4333-8333-333333333333';
const LUNCH = '44444444-4444-4444-8444-444444444444';
const FUTURE = '2999-01-01T00:00:00.000Z';

/** A create_transaction proposal as the API sends it, paid from acct-1 under cat-1. */
function proposalDto(proposalId: string, description: string, amount: string, expiresAt = FUTURE) {
  return {
    proposalId,
    actionType: 'create_transaction',
    summaryVi: `Chi ${Number(amount).toLocaleString('vi-VN')}đ — ${description} (23/12/2026)`,
    payload: {
      type: 'EXPENSE',
      amount: `${amount}.00`,
      description,
      transactionDate: '2026-12-23',
      accountId: 'acct-1',
      categoryId: 'cat-1',
    },
    expiresAt,
  };
}

const proposalEvent = (proposal: ReturnType<typeof proposalDto>) =>
  `event: proposal\ndata: ${JSON.stringify(proposal)}\n\n`;

/** GET /accounts and /categories, which proposal cards read for names and the edit form. */
function lookupResponse(url: string): Response | null {
  if (url.includes('/accounts')) {
    return Response.json({ data: [{ id: 'acct-1', name: 'Ví tiền mặt', isArchived: false }] });
  }
  if (url.includes('/categories')) {
    return Response.json({
      data: [{ id: 'cat-1', kind: 'EXPENSE', name: 'Ăn uống', isArchived: false }],
    });
  }
  return null;
}

function sseResponse(proposalId = PROPOSAL_ID): Response {
  const body = [
    'event: status\ndata: {"message":"Milo đang đọc..."}\n\n',
    'event: milo_mood\ndata: {"mood":"saving"}\n\n',
    'event: text_delta\ndata: {"delta":"Mình đã ghi nhận khoản chi 450.000đ."}\n\n',
    `event: proposal\ndata: {"proposalId":"${proposalId}","actionType":"create_transaction","summaryVi":"Chi 450.000đ — Ăn lẩu (20/12/2026)","payload":{"amount":"450000.00","description":"Ăn lẩu","transactionDate":"2026-12-20"},"expiresAt":"${FUTURE}"}\n\n`,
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

function streamFromChunks() {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(chunkController) {
      controller = chunkController;
    },
  });
  return {
    response: new Response(stream, { status: 200 }),
    push: (text: string) => controller.enqueue(encoder.encode(text)),
    close: () => controller.close(),
  };
}

function sseResponseFromChunks(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(stream, { status: 200 });
}

function renderWorkspace() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { unmount } = render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <MiloChatWorkspace variant="page" displayName="Minh" />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  return { queryClient, unmount };
}

afterEach(() => {
  vi.unstubAllGlobals();
  setAccessToken(null);
  sessionStorage.clear();
  localStorage.clear();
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
    expect(await screen.findByText('Chi 450.000đ: Ăn lẩu')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Lưu' }));

    expect(await screen.findByText('Đã lưu vào sổ giao dịch!')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xem giao dịch' })).toHaveAttribute(
      'href',
      '/transactions/txn-1',
    );
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining(`/ai/proposals/${PROPOSAL_ID}/approve`),
      expect.objectContaining({ method: 'POST' }),
    );
    await waitFor(() =>
      expect(sessionStorage.getItem('finmate.milo-chat.conversationId')).toBe(CONVERSATION_ID),
    );
  });

  it('offers first-run examples that fill the composer, then marks the card as an unsaved draft', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/ai/chat/stream')) return sseResponse();
      throw new Error(`Unexpected fetch to ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('jwt-1');

    const user = userEvent.setup();
    renderWorkspace();

    const examples = screen.getByRole('region', { name: 'Bạn có thể nhắn Milo' });
    expect(within(examples).getByText(/bạn bấm Lưu thì mới ghi vào sổ/)).toBeInTheDocument();
    await user.click(within(examples).getByRole('button', { name: 'Hôm qua ăn phở hết 45k' }));

    // Picking an example only fills the composer, so the user can adjust it before sending.
    const composer = screen.getByLabelText('Nhắn với Milo');
    expect(composer).toHaveValue('Hôm qua ăn phở hết 45k');
    expect(composer).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Gửi' }));
    await screen.findByText('Chi 450.000đ: Ăn lẩu');
    expect(screen.queryByRole('region', { name: 'Bạn có thể nhắn Milo' })).not.toBeInTheDocument();

    const expiresAt = new Intl.DateTimeFormat('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(Date.parse(FUTURE));
    const note = `Chưa ghi vào sổ · Hết hạn ${expiresAt}`;
    expect(screen.getByText(note)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu' })).toHaveAccessibleDescription(note);
  });

  it('keeps each item of a multi-item turn under its reply, with names and DD/MM/YYYY dates', async () => {
    let streamCount = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const lookup = lookupResponse(url);
      if (lookup) return lookup;
      if (url.includes('/ai/chat/stream')) {
        streamCount += 1;
        return streamCount === 1
          ? sseResponseFromChunks([
              'event: text_delta\ndata: {"delta":"Mình tách thành 2 khoản cho ngày 2026-12-23."}\n\n',
              proposalEvent(proposalDto(BREAKFAST, 'Ăn sáng', '20000')),
              proposalEvent(proposalDto(LUNCH, 'Ăn trưa', '35000')),
              `event: done\ndata: {"conversationId":"${CONVERSATION_ID}"}\n\n`,
            ])
          : sseResponseFromChunks([
              'event: text_delta\ndata: {"delta":"Chào bạn!"}\n\n',
              `event: done\ndata: {"conversationId":"${CONVERSATION_ID}"}\n\n`,
            ]);
      }
      if (url.includes(`/ai/proposals/${BREAKFAST}/approve`)) {
        return Response.json({ transaction: { id: 'txn-breakfast' } });
      }
      throw new Error(`Unexpected fetch to ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('jwt-1');

    const user = userEvent.setup();
    renderWorkspace();
    await user.type(screen.getByLabelText('Nhắn với Milo'), 'hôm nay ăn sáng 20k, ăn trưa 35k');
    await user.click(screen.getByRole('button', { name: 'Gửi' }));

    expect(
      await screen.findByText('Mình tách thành 2 khoản cho ngày 23/12/2026.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Chi 20.000đ: Ăn sáng')).toBeInTheDocument();
    expect(screen.getByText('Chi 35.000đ: Ăn trưa')).toBeInTheDocument();
    // Each open slip lists its category, account and date.
    expect(await screen.findAllByText('Ăn uống')).toHaveLength(2);
    expect(await screen.findAllByText('Ví tiền mặt')).toHaveLength(2);
    expect(screen.getAllByText('23/12/2026')).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Lưu' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Lưu tất cả (2 khoản · 55.000đ)' })).toBeEnabled();
    expect(document.body).not.toHaveTextContent('2026-12-23');

    await user.click(screen.getAllByRole('button', { name: 'Lưu' })[0]!);

    expect(await screen.findByText('Đã lưu vào sổ giao dịch!')).toBeInTheDocument();
    // The saved item stays listed with its status; one open item needs no batch button.
    expect(screen.getByText('Đã lưu')).toBeInTheDocument();
    expect(screen.getByText('Chi 20.000đ: Ăn sáng')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Lưu' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Lưu tất cả/ })).not.toBeInTheDocument();

    // A new message no longer wipes the earlier turn's open card.
    await user.type(screen.getByLabelText('Nhắn với Milo'), 'chào Milo');
    await user.click(screen.getByRole('button', { name: 'Gửi' }));
    expect(await screen.findByText('Chào bạn!')).toBeInTheDocument();
    expect(screen.getByText('Chi 35.000đ: Ăn trưa')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Lưu' })).toHaveLength(1);
  });

  it('Lưu tất cả approves every open item once, in order, then posts one summary', async () => {
    const approved: string[] = [];
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const lookup = lookupResponse(url);
      if (lookup) return lookup;
      if (url.includes('/ai/chat/stream')) {
        return sseResponseFromChunks([
          'event: text_delta\ndata: {"delta":"Mình tách thành 2 khoản."}\n\n',
          proposalEvent(proposalDto(BREAKFAST, 'Ăn sáng', '20000')),
          proposalEvent(proposalDto(LUNCH, 'Ăn trưa', '35000')),
          `event: done\ndata: {"conversationId":"${CONVERSATION_ID}"}\n\n`,
        ]);
      }
      const match = /\/ai\/proposals\/([^/]+)\/approve$/.exec(url);
      if (match) {
        approved.push(match[1]!);
        if (approved.length === 1) await firstGate;
        return Response.json({ transaction: { id: `txn-${approved.length}` } });
      }
      throw new Error(`Unexpected fetch to ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('jwt-1');

    const user = userEvent.setup();
    const { queryClient } = renderWorkspace();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    await user.type(screen.getByLabelText('Nhắn với Milo'), 'ăn sáng 20k, ăn trưa 35k');
    await user.click(screen.getByRole('button', { name: 'Gửi' }));

    const saveAll = await screen.findByRole('button', { name: 'Lưu tất cả (2 khoản · 55.000đ)' });
    // Same-tick double-click: only one batch may run.
    fireEvent.click(saveAll);
    fireEvent.click(saveAll);

    expect(await screen.findByRole('button', { name: 'Đang lưu...' })).toBeDisabled();
    for (const button of screen.getAllByRole('button', { name: 'Lưu' })) {
      expect(button).toBeDisabled();
    }
    releaseFirst();

    expect(await screen.findByText('Đã lưu 2 khoản vào sổ giao dịch!')).toBeInTheDocument();
    expect(approved).toEqual([BREAKFAST, LUNCH]);
    expect(screen.getAllByText('Đã lưu')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Lưu' })).not.toBeInTheDocument();
    expect(screen.queryByText('Đã lưu vào sổ giao dịch!')).not.toBeInTheDocument();
    // Ledger caches refresh once for the whole batch.
    for (const queryKey of [
      ['transactions'],
      ['accounts'],
      ['budgets'],
      ['daily-budget-config'],
      ['reports'],
    ]) {
      expect(
        invalidate.mock.calls.filter(([filters]) => filters?.queryKey?.[0] === queryKey[0]),
      ).toHaveLength(1);
    }
  });

  it('Lưu tất cả keeps going past a failed item and reports it in the summary', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const lookup = lookupResponse(url);
      if (lookup) return lookup;
      if (url.includes('/ai/chat/stream')) {
        return sseResponseFromChunks([
          'event: text_delta\ndata: {"delta":"Mình tách thành 2 khoản."}\n\n',
          proposalEvent(proposalDto(BREAKFAST, 'Ăn sáng', '20000')),
          proposalEvent(proposalDto(LUNCH, 'Ăn trưa', '35000')),
          `event: done\ndata: {"conversationId":"${CONVERSATION_ID}"}\n\n`,
        ]);
      }
      if (url.includes(`/ai/proposals/${BREAKFAST}/approve`)) {
        return Response.json(
          {
            error: {
              code: 'PROPOSAL_EXPIRED',
              message: 'This proposal has expired.',
              details: {},
              requestId: 'req-1',
            },
          },
          { status: 422 },
        );
      }
      if (url.includes(`/ai/proposals/${LUNCH}/approve`)) {
        return Response.json({ transaction: { id: 'txn-lunch' } });
      }
      throw new Error(`Unexpected fetch to ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('jwt-1');

    const user = userEvent.setup();
    renderWorkspace();
    await user.type(screen.getByLabelText('Nhắn với Milo'), 'ăn sáng 20k, ăn trưa 35k');
    await user.click(screen.getByRole('button', { name: 'Gửi' }));
    await user.click(await screen.findByRole('button', { name: /Lưu tất cả/ }));

    const summary = await screen.findByText(/Đã lưu 1\/2 khoản\. Chưa lưu được:/);
    const bubble = summary.closest('[data-slot="milo-speech-bubble"]');
    expect(bubble?.querySelectorAll('[data-slot="milo-speech-bullet"]')).toHaveLength(1);
    expect(bubble).toHaveTextContent('Chi 20.000đ: Ăn sáng. Đề xuất này đã hết hạn.');
    expect(screen.getByText('Hết hạn')).toBeInTheDocument();
    expect(screen.getByText('Đã lưu')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Lưu' })).not.toBeInTheDocument();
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
    await screen.findByText('Chi 450.000đ: Ăn lẩu');

    const saveButton = screen.getByRole('button', { name: 'Lưu' });
    // Two synchronous events in the same tick, before React commits the
    // disabled re-render: exactly what a real double-click races against.
    fireEvent.click(saveButton);
    fireEvent.click(saveButton);

    await screen.findByText('Đã lưu vào sổ giao dịch!');
    expect(approveCalls).toBe(1);
  });

  it('warns about a wallet Milo could not find until another one is chosen', async () => {
    const warned = (reason: string, availableAccountNames: string[]) => {
      const proposal = proposalDto(BREAKFAST, 'Ăn sáng', '20000');
      return {
        ...proposal,
        payload: {
          ...proposal.payload,
          accountMatchWarning: {
            requestedAccountName: 'Techcombank',
            availableAccountNames,
            reason,
          },
        },
      };
    };
    let proposal = warned('not_found', ['Ví tiền mặt', 'MoMo']);
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/ai/chat/stream')) return sseResponseFromChunks([proposalEvent(proposal)]);
      if (url.includes('/accounts')) {
        return Response.json({
          data: [
            { id: 'acct-1', name: 'Ví tiền mặt', isArchived: false },
            { id: 'acct-2', name: 'MoMo', isArchived: false },
          ],
        });
      }
      const lookup = lookupResponse(url);
      if (lookup) return lookup;
      throw new Error(`Unexpected fetch to ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('jwt-1');

    const user = userEvent.setup();
    const { unmount } = renderWorkspace();
    await user.type(screen.getByLabelText('Nhắn với Milo'), 'ăn sáng 20k bằng Techcombank');
    await user.click(screen.getByRole('button', { name: 'Gửi' }));

    const text = 'Không tìm thấy ví “Techcombank”. Vui lòng chọn lại ví trước khi lưu.';
    expect(await screen.findByText(text)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Chỉnh sửa' }));
    expect(screen.getByText(text)).toBeInTheDocument();
    await screen.findByRole('option', { name: 'MoMo' });
    await user.selectOptions(screen.getByLabelText('Tài khoản'), 'MoMo');
    expect(screen.queryByText(text)).not.toBeInTheDocument();
    unmount();

    proposal = warned('ambiguous', ['TCB lương', 'TCB chi tiêu']);
    renderWorkspace();
    await user.type(screen.getByLabelText('Nhắn với Milo'), 'ăn sáng 20k bằng Techcombank');
    await user.click(screen.getByRole('button', { name: 'Gửi' }));
    expect(
      await screen.findByText(/Có nhiều ví khớp với “Techcombank”: TCB lương, TCB chi tiêu/),
    ).toBeInTheDocument();
  });

  it('lets the user edit the amount before approving, and sends the edited payload', async () => {
    let approveBody: unknown;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/ai/chat/stream')) return sseResponse();
      const lookup = lookupResponse(url);
      if (lookup) return lookup;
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
    await screen.findByText('Chi 450.000đ: Ăn lẩu');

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
    // The first-run examples never flash while a stored conversation is being restored.
    expect(screen.queryByRole('region', { name: 'Bạn có thể nhắn Milo' })).not.toBeInTheDocument();

    expect(await screen.findByText('Mình đã ghi nhận khoản chi 30.000đ.')).toBeInTheDocument();
    // m2 predates proposal ids on messages: the open card still lands under the latest reply.
    expect(await screen.findByText(/Chi 30.000đ: Cà phê/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Bạn có thể nhắn Milo' })).not.toBeInTheDocument();
  });

  it('restores every proposal of a multi-item turn under that turn, with its latest status', async () => {
    sessionStorage.setItem('finmate.milo-chat.conversationId', CONVERSATION_ID);
    const COFFEE = '55555555-5555-4555-8555-555555555555';
    const createdAt = new Date().toISOString();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const lookup = lookupResponse(url);
      if (lookup) return lookup;
      if (!url.includes(`/ai/conversations/${CONVERSATION_ID}`)) {
        throw new Error(`Unexpected fetch to ${url}`);
      }
      return Response.json({
        id: CONVERSATION_ID,
        title: null,
        messages: [
          { id: 'm1', role: 'user', content: 'ăn sáng 20k, ăn trưa 35k, cà phê 30k', createdAt },
          {
            id: 'm2',
            role: 'assistant',
            content: 'Mình tách thành 3 khoản cho ngày 2026-12-23.',
            miloMood: 'saving',
            proposalId: BREAKFAST,
            proposalIds: [BREAKFAST, LUNCH, COFFEE],
            createdAt,
          },
          {
            id: 'm3',
            role: 'assistant',
            content: 'Đã lưu vào sổ giao dịch!',
            miloMood: 'celebration',
            createdAt,
          },
        ],
        proposals: [
          { ...proposalDto(BREAKFAST, 'Ăn sáng', '20000'), status: 'APPROVED' },
          { ...proposalDto(LUNCH, 'Ăn trưa', '35000'), status: 'PENDING' },
          { ...proposalDto(COFFEE, 'Cà phê', '30000'), status: 'PENDING' },
        ],
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('jwt-1');

    renderWorkspace();

    expect(
      await screen.findByText('Mình tách thành 3 khoản cho ngày 23/12/2026.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Đã lưu')).toBeInTheDocument();
    expect(screen.getByText('Chi 20.000đ: Ăn sáng')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Lưu' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Lưu tất cả (2 khoản · 65.000đ)' })).toBeEnabled();
    expect(await screen.findAllByText('Ăn uống')).toHaveLength(2);
    expect(await screen.findAllByText('Ví tiền mặt')).toHaveLength(2);
    expect(screen.getAllByText('23/12/2026')).toHaveLength(2);
    // The open cards sit with the reply that proposed them, above the later "Đã lưu" message.
    const lunchCard = screen.getByText('Chi 35.000đ: Ăn trưa');
    const laterReply = screen.getByText('Đã lưu vào sổ giao dịch!');
    expect(
      lunchCard.compareDocumentPosition(laterReply) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('hydrates persisted uiPayloads from conversation history and renders summary card + chart', async () => {
    sessionStorage.setItem('finmate.milo-chat.conversationId', CONVERSATION_ID);
    const createdAt = new Date().toISOString();
    const uiPayload = {
      summary_card: {
        title: 'Chi tiêu 21/12/2026 – 22/12/2026',
        fromDate: '2026-12-21',
        toDate: '2026-12-22',
        totalExpense: '500000.00',
        totalIncome: '0.00',
        net: '-500000.00',
        transactionCount: 3,
      },
      chart_data: {
        type: 'pie',
        title: 'Chi tiêu theo danh mục',
        data: [
          { label: 'Transportation', value: 300000, color: '#72CDB1' },
          { label: 'Food', value: 200000 },
        ],
      },
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (!url.includes(`/ai/conversations/${CONVERSATION_ID}`)) {
        throw new Error(`Unexpected fetch to ${url}`);
      }
      return new Response(
        JSON.stringify({
          id: CONVERSATION_ID,
          title: null,
          messages: [
            {
              id: 'm1',
              role: 'user',
              content: 'Tổng chi tiêu tuần này',
              miloMood: null,
              uiPayloads: [],
              createdAt,
            },
            {
              id: 'm2',
              role: 'assistant',
              content: 'Tuần này bạn đã chi 500.000đ.',
              miloMood: 'warning',
              uiPayloads: [uiPayload],
              createdAt,
            },
          ],
          proposals: [],
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('jwt-1');

    renderWorkspace();

    expect(await screen.findByText('Tuần này bạn đã chi 500.000đ.')).toBeInTheDocument();
    expect(await screen.findByText('Chi tiêu 21/12/2026 – 22/12/2026')).toBeInTheDocument();
    // The identical date range is not repeated between the title and a subtitle.
    expect(screen.getAllByText(/21\/12\/2026 – 22\/12\/2026/)).toHaveLength(1);
    expect(screen.getByText('500.000đ')).toBeInTheDocument();
    expect(screen.getByText('-500.000đ')).toBeInTheDocument();
    const legendLabel = screen.getByText('Transportation');
    expect(legendLabel).toBeInTheDocument();
    expect(legendLabel).not.toHaveClass('truncate');
    expect(
      screen.getByRole('img', {
        name: 'Chi tiêu theo danh mục: Transportation 300.000đ, Food 200.000đ',
      }),
    ).toBeInTheDocument();
  });

  it('shows a single-day summary card with its date once', async () => {
    const uiPayload = {
      summary_card: {
        title: 'Chi tiêu 23/12/2026',
        fromDate: '2026-12-23',
        toDate: '2026-12-23',
        totalExpense: '50000.00',
        transactionCount: 1,
      },
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        sseResponseFromChunks([
          'event: text_delta\ndata: {"delta":"Hôm nay bạn đã chi 50.000đ."}\n\n',
          `event: ui_payload\ndata: ${JSON.stringify(uiPayload)}\n\n`,
          `event: done\ndata: {"conversationId":"${CONVERSATION_ID}"}\n\n`,
        ]),
      ),
    );
    setAccessToken('jwt-1');

    const user = userEvent.setup();
    renderWorkspace();
    await user.click(screen.getByRole('button', { name: 'Hôm nay tiêu bao nhiêu?' }));

    expect(await screen.findByText('Chi tiêu 23/12/2026')).toBeInTheDocument();
    expect(screen.getAllByText(/23\/12\/2026/)).toHaveLength(1);
  });

  it('shows quick lookup suggestions and streams tool status text into the chat loader', async () => {
    const stream = streamFromChunks();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/ai/chat/stream')) return stream.response;
      throw new Error(`Unexpected fetch to ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('jwt-1');

    const user = userEvent.setup();
    renderWorkspace();

    for (const chip of [
      'Hôm nay tiêu bao nhiêu?',
      'Tổng chi tiêu tuần này',
      '3 ngày trước tiêu gì?',
      'Số dư tài khoản',
      'So sánh với tháng trước',
      'Sắp tới có lễ gì cần chuẩn bị tiền?',
    ]) {
      expect(screen.getByRole('button', { name: chip })).toBeInTheDocument();
    }

    await user.click(screen.getByRole('button', { name: 'Hôm nay tiêu bao nhiêu?' }));

    stream.push('event: status\ndata: {"message":"Milo đang đọc tin nhắn của bạn..."}\n\n');
    stream.push('event: status\ndata: {"message":"Milo đang xem chi tiêu của bạn..."}\n\n');
    expect(await screen.findByText('Milo đang xem chi tiêu của bạn...')).toBeInTheDocument();

    const uiPayload = {
      summary_card: {
        title: 'Chi tiêu 01/12/2026 – 21/12/2026',
        fromDate: '2026-12-01',
        toDate: '2026-12-21',
        totalExpense: '500000.00',
        totalIncome: '0.00',
        net: '-500000.00',
        transactionCount: 3,
      },
      chart_data: {
        type: 'bar',
        title: 'So sánh kỳ này và kỳ trước',
        seriesLabels: ['Kỳ này', 'Kỳ trước'],
        data: [
          { label: 'Chi tiêu', value: 500000, secondaryValue: 400000 },
          { label: 'Thu nhập', value: 0, secondaryValue: 100000 },
        ],
      },
    };
    stream.push('event: milo_mood\ndata: {"mood":"warning"}\n\n');
    stream.push('event: text_delta\ndata: {"delta":"Tháng này bạn đã chi 500.000đ."}\n\n');
    stream.push(`event: ui_payload\ndata: ${JSON.stringify(uiPayload)}\n\n`);
    stream.push(`event: done\ndata: {"conversationId":"${CONVERSATION_ID}"}\n\n`);
    stream.close();

    expect(await screen.findByText('Tháng này bạn đã chi 500.000đ.')).toBeInTheDocument();
    expect(await screen.findByText('Chi tiêu 01/12/2026 – 21/12/2026')).toBeInTheDocument();
    expect(screen.getByText('500.000đ')).toBeInTheDocument();
    expect(screen.getByText('-500.000đ')).toBeInTheDocument();
    expect(
      screen.getByRole('img', {
        name: 'So sánh kỳ này và kỳ trước: Chi tiêu 500.000đ, Thu nhập 0đ',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('Kỳ này')).toBeInTheDocument();
    expect(screen.getByText('Kỳ trước')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByText('Milo đang xem chi tiêu của bạn...')).not.toBeInTheDocument(),
    );
  });

  it('renders a multi-line markdown-style holiday answer as readable bullets with bold text', async () => {
    const delta =
      'Các ngày lễ sắp tới:\n' +
      '- **Đêm Giáng sinh (Noel) 2026** — 24/12/2026 (còn 2 ngày)\n' +
      '- **Giáng sinh 2026** — 25/12/2026 (còn 3 ngày)';
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (!url.includes('/ai/chat/stream')) throw new Error(`Unexpected fetch to ${url}`);
      return sseResponseFromChunks([
        'event: status\ndata: {"message":"Milo đang tra các ngày lễ sắp tới..."}\n\n',
        'event: milo_mood\ndata: {"mood":"celebration"}\n\n',
        `event: text_delta\ndata: ${JSON.stringify({ delta })}\n\n`,
        `event: done\ndata: {"conversationId":"${CONVERSATION_ID}"}\n\n`,
      ]);
    });
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('jwt-1');

    const user = userEvent.setup();
    renderWorkspace();

    await user.type(screen.getByLabelText('Nhắn với Milo'), 'sắp tới có lễ gì cần chuẩn bị tiền?');
    await user.click(screen.getByRole('button', { name: 'Gửi' }));

    const heading = await screen.findByText('Các ngày lễ sắp tới:');
    const bubble = heading.closest('[data-slot="milo-speech-bubble"]');
    expect(bubble).not.toBeNull();
    expect(bubble).not.toHaveTextContent('**');
    expect(bubble?.querySelectorAll('[data-slot="milo-speech-bullet"]')).toHaveLength(2);
    expect(screen.getByText('Đêm Giáng sinh (Noel) 2026').tagName).toBe('STRONG');
    expect(screen.getByText('Giáng sinh 2026').tagName).toBe('STRONG');
  });

  it('renders a budget summary card and pie chart from ui_payload', async () => {
    const uiPayload = {
      summary_card: {
        title: 'Ngân sách tháng 12/2026',
        fromDate: '2026-12-01',
        toDate: '2026-12-31',
        budgetProgress: {
          planned: '1500000.00',
          actual: '1650000.00',
          remaining: '-150000.00',
          utilizationPercent: '110.0',
          status: 'OVER',
        },
      },
      chart_data: {
        type: 'pie',
        title: 'Chi tiêu theo danh mục',
        data: [
          { label: 'Ăn uống', value: 1000000, color: '#F5A9C7' },
          { label: 'Đi lại', value: 500000 },
        ],
      },
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (!url.includes('/ai/chat/stream')) throw new Error(`Unexpected fetch to ${url}`);
      return sseResponseFromChunks([
        'event: status\ndata: {"message":"Milo đang kiểm tra ngân sách..."}\n\n',
        'event: milo_mood\ndata: {"mood":"sad"}\n\n',
        'event: text_delta\ndata: {"delta":"Ngân sách tháng 12/2026 đã vượt hạn mức."}\n\n',
        `event: ui_payload\ndata: ${JSON.stringify(uiPayload)}\n\n`,
        `event: done\ndata: {"conversationId":"${CONVERSATION_ID}"}\n\n`,
      ]);
    });
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('jwt-1');

    const user = userEvent.setup();
    renderWorkspace();

    await user.type(screen.getByLabelText('Nhắn với Milo'), 'Ngân sách tháng này');
    await user.click(screen.getByRole('button', { name: 'Gửi' }));

    expect(await screen.findByText('Ngân sách tháng 12/2026')).toBeInTheDocument();
    // The title already names the month, so the 01/12–31/12 range line is not repeated.
    expect(screen.queryByText('01/12/2026 – 31/12/2026')).not.toBeInTheDocument();
    expect(screen.getByText('Đã dùng 1.650.000đ / 1.500.000đ')).toBeInTheDocument();
    expect(screen.getByText('110.0%')).toBeInTheDocument();
    expect(screen.getByText('Vượt ngân sách')).toBeInTheDocument();
    expect(screen.getByText('Còn lại -150.000đ')).toBeInTheDocument();
    expect(
      screen.getByRole('img', {
        name: 'Chi tiêu theo danh mục: Ăn uống 1.000.000đ, Đi lại 500.000đ',
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Ăn uống').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Đi lại').length).toBeGreaterThan(0);
  });

  it('shows Đã lưu after approving and Đã bỏ qua after rejecting a live proposal', async () => {
    const secondProposalId = '33333333-3333-4333-8333-333333333333';
    let streamCount = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/ai/chat/stream')) {
        streamCount += 1;
        return sseResponse(streamCount === 1 ? PROPOSAL_ID : secondProposalId);
      }
      if (url.includes('/ai/proposals/') && url.endsWith('/approve')) {
        return new Response(JSON.stringify({ transaction: { id: 'txn-1' } }), { status: 200 });
      }
      if (url.includes('/ai/proposals/') && url.endsWith('/reject')) {
        expect(init?.method).toBe('POST');
        return new Response(null, { status: 204 });
      }
      throw new Error(`Unexpected fetch to ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('jwt-1');

    const user = userEvent.setup();
    renderWorkspace();

    await user.type(screen.getByLabelText('Nhắn với Milo'), 'hôm qua ăn lẩu hết 450k');
    await user.click(screen.getByRole('button', { name: 'Gửi' }));
    await screen.findByText('Chi 450.000đ: Ăn lẩu');

    await user.click(screen.getByRole('button', { name: 'Bỏ qua' }));
    expect(await screen.findByText('Đã bỏ qua')).toBeInTheDocument();
    expect(screen.getByText('Đã bỏ qua đề xuất này.')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Nhắn với Milo'), 'hôm qua ăn lẩu hết 450k');
    await user.click(screen.getByRole('button', { name: 'Gửi' }));
    await screen.findAllByText('Chi 450.000đ: Ăn lẩu');
    await user.click(screen.getByRole('button', { name: 'Lưu' }));

    expect(await screen.findByText('Đã lưu')).toBeInTheDocument();
    expect(screen.getByText('Đã lưu vào sổ giao dịch!')).toBeInTheDocument();
  });

  it('restores Đã lưu / Đã bỏ qua / Hết hạn / Không lưu được badges from conversation history', async () => {
    sessionStorage.setItem('finmate.milo-chat.conversationId', CONVERSATION_ID);
    const future = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const past = new Date(Date.now() - 60 * 1000).toISOString();
    const basePayload = {
      type: 'EXPENSE',
      amount: '30000.00',
      description: 'Cà phê',
      transactionDate: '2026-12-20',
    };
    const proposal = (
      proposalId: string,
      summaryVi: string,
      status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'FAILED',
      expiresAt: string,
    ) => ({
      proposalId,
      actionType: 'create_transaction',
      summaryVi,
      payload: basePayload,
      expiresAt,
      status,
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (!url.includes(`/ai/conversations/${CONVERSATION_ID}`)) {
        throw new Error(`Unexpected fetch to ${url}`);
      }
      return new Response(
        JSON.stringify({
          id: CONVERSATION_ID,
          title: null,
          messages: [
            {
              id: 'm1',
              role: 'assistant',
              content: 'Khoản chi đã được lưu.',
              miloMood: 'celebration',
              proposalId: 'p1',
              createdAt: past,
            },
            {
              id: 'm2',
              role: 'assistant',
              content: 'Khoản chi đã bị hủy.',
              miloMood: 'thinking',
              proposalId: 'p2',
              createdAt: past,
            },
            {
              id: 'm3',
              role: 'assistant',
              content: 'Đề xuất cũ đã quá hạn.',
              miloMood: 'saving',
              proposalId: 'p3',
              createdAt: past,
            },
            {
              id: 'm4',
              role: 'assistant',
              content: 'Đề xuất đang chờ bạn duyệt.',
              miloMood: 'saving',
              proposalId: 'p4',
              createdAt: past,
            },
            {
              id: 'm5',
              role: 'assistant',
              content: 'Ghi sổ lỗi.',
              miloMood: 'sad',
              proposalId: 'p5',
              createdAt: past,
            },
          ],
          proposals: [
            proposal('p1', 'Chi 30.000đ — Cà phê (đã lưu)', 'APPROVED', future),
            proposal('p2', 'Chi 30.000đ — Cà phê (đã hủy)', 'REJECTED', future),
            proposal('p3', 'Chi 30.000đ — Cà phê (quá hạn)', 'PENDING', past),
            proposal('p4', 'Chi 30.000đ — Cà phê (chờ duyệt)', 'PENDING', future),
            proposal('p5', 'Chi 30.000đ — Cà phê (lỗi)', 'FAILED', future),
          ],
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('jwt-1');

    renderWorkspace();

    expect(await screen.findByText('Đã lưu')).toBeInTheDocument();
    expect(screen.getByText('Đã bỏ qua')).toBeInTheDocument();
    expect(screen.getByText('Hết hạn')).toBeInTheDocument();
    expect(screen.getByText('Không lưu được')).toBeInTheDocument();
    // Only p4 is still open; the card title comes from the payload, without a repeated date.
    expect(screen.getAllByText('Chi 30.000đ: Cà phê')).toHaveLength(5);
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeInTheDocument();
  });

  it('renders an event proposal card and approves it into a calendar event', async () => {
    const EVENT_PROPOSAL_ID = '55555555-5555-4555-8555-555555555555';
    const eventProposal = {
      proposalId: EVENT_PROPOSAL_ID,
      actionType: 'create_event',
      summaryVi: 'Thêm sự kiện “Sinh nhật người yêu” vào ngày 18/06/2027',
      payload: {
        title: 'Sinh nhật người yêu',
        date: '2027-06-18',
        category: 'BIRTHDAY',
        estimatedCost: '0.00',
      },
      expiresAt: FUTURE,
    };
    const sseBody = [
      'event: milo_mood\ndata: {"mood":"love"}\n\n',
      'event: text_delta\ndata: {"delta":"Mình kiểm tra chưa thấy Sinh nhật người yêu (18/06/2027) trong lịch của bạn. Bạn có muốn mình thêm vào Lịch & Sự kiện không?"}\n\n',
      `event: proposal\ndata: ${JSON.stringify(eventProposal)}\n\n`,
      `event: done\ndata: {"conversationId":"${CONVERSATION_ID}"}\n\n`,
    ].join('');
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/ai/chat/stream')) {
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(sseBody));
            controller.close();
          },
        });
        return new Response(stream, { status: 200 });
      }
      if (url.includes(`/ai/proposals/${EVENT_PROPOSAL_ID}/approve`)) {
        return Response.json({ event: { id: 'evt-1' } }, { status: 201 });
      }
      return lookupResponse(url) ?? Response.json({ data: [] });
    });
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('jwt-1');

    const user = userEvent.setup();
    renderWorkspace();

    await user.type(
      screen.getByLabelText('Nhắn với Milo'),
      'sinh nhật người yêu vào ngày 18 tháng 6 2027',
    );
    await user.click(screen.getByRole('button', { name: 'Gửi' }));

    expect(await screen.findByText('Sinh nhật người yêu')).toBeInTheDocument();
    expect(screen.getByText('Sinh nhật')).toBeInTheDocument();
    expect(screen.getByText('18/06/2027')).toBeInTheDocument();
    expect(screen.getByText(/Chưa thêm vào lịch · Hết hạn/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([url]) =>
          String(url).includes(`/ai/proposals/${EVENT_PROPOSAL_ID}/approve`),
        ),
      ).toBe(true);
    });
    expect(await screen.findByText('Đã thêm sự kiện vào Lịch & Sự kiện!')).toBeInTheDocument();
  });

  it('asks before remembering something, then points to the “Ghi nhớ” button', async () => {
    const proposal = {
      proposalId: PROPOSAL_ID,
      actionType: 'create_memory',
      summaryVi: 'Ghi nhớ “Ví ăn uống”: MoMo',
      payload: { key: 'Ví ăn uống', value: 'MoMo', category: 'RULE' },
      expiresAt: FUTURE,
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/ai/chat/stream')) {
        return sseResponseFromChunks([
          'event: text_delta\ndata: {"delta":"Bạn muốn mình nhớ điều này chứ?"}\n\n',
          `event: proposal\ndata: ${JSON.stringify(proposal)}\n\n`,
          `event: done\ndata: {"conversationId":"${CONVERSATION_ID}"}\n\n`,
        ]);
      }
      if (url.includes('/approve')) return Response.json({ memory: {} }, { status: 201 });
      return lookupResponse(url) ?? Response.json({ data: [] });
    });
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('jwt-1');
    const user = userEvent.setup();
    renderWorkspace();

    await user.type(screen.getByLabelText('Nhắn với Milo'), 'Nhớ giúp mình ăn uống trừ MoMo');
    await user.click(screen.getByRole('button', { name: 'Gửi' }));
    expect(await screen.findByText('Ghi nhớ “Ví ăn uống”: MoMo')).toBeInTheDocument();
    expect(screen.getByText(/Chưa ghi nhớ · Hết hạn/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText(/Mình đã ghi nhớ!/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ghi nhớ' }));
    expect(await screen.findByRole('dialog', { name: 'Milo ghi nhớ' })).toBeInTheDocument();
  });

  it('lists saved conversations in the history panel and starts a new conversation', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/ai/conversations')) {
        return Response.json([
          { id: CONVERSATION_ID, title: 'Báo cáo tháng 12', updatedAt: '2026-12-22T03:00:00.000Z' },
        ]);
      }
      return lookupResponse(url) ?? Response.json({ data: [] });
    });
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('jwt-1');

    const user = userEvent.setup();
    renderWorkspace();

    await user.click(screen.getByRole('button', { name: /Lịch sử/ }));
    expect(await screen.findByText('Báo cáo tháng 12')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cuộc trò chuyện mới' }));
    expect(screen.getByText(/Chào Minh! Mình là Milo/)).toBeInTheDocument();
  });

  it('stops the running turn when the user starts over or leaves, without an error message', async () => {
    const signals: AbortSignal[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        const signal = init!.signal!;
        signals.push(signal);
        // Like the browser: an aborted fetch rejects.
        return new Promise<Response>((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason));
        });
      }),
    );
    setAccessToken('jwt-1');
    const user = userEvent.setup();
    const { unmount } = renderWorkspace();
    const ask = async () => {
      await user.type(screen.getByLabelText('Nhắn với Milo'), 'hôm nay tiêu bao nhiêu');
      await user.click(screen.getByRole('button', { name: 'Gửi' }));
    };

    await ask();
    expect(signals[0]!.aborted).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Cuộc trò chuyện mới' }));
    expect(signals[0]!.aborted).toBe(true);
    await waitFor(() => expect(screen.getByLabelText('Nhắn với Milo')).toBeEnabled());
    expect(screen.queryByText('Không thể kết nối Milo lúc này.')).not.toBeInTheDocument();

    // The stopped turn does not switch off the loader of the next one.
    await ask();
    expect(screen.getByLabelText('Nhắn với Milo')).toBeDisabled();
    expect(signals[1]!.aborted).toBe(false);
    unmount();
    expect(signals[1]!.aborted).toBe(true);
  });

  it('says why voice input stopped, and clears it on the next try', async () => {
    const user = userEvent.setup();
    const started: Array<{ onerror: (event: { error: string }) => void }> = [];
    vi.stubGlobal(
      'SpeechRecognition',
      class {
        onerror = () => {};
        start() {
          started.push(this);
        }
      },
    );
    renderWorkspace();

    await user.click(screen.getByRole('button', { name: 'Nhập bằng giọng nói' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    act(() => started[0]!.onerror({ error: 'not-allowed' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Trình duyệt đang chặn micro');

    await user.click(screen.getByRole('button', { name: 'Nhập bằng giọng nói' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('lets the deployed page use the microphone', async () => {
    const { readFileSync } = await import('node:fs');
    for (const file of ['public/_headers', 'nginx.conf']) {
      const policies = readFileSync(file, 'utf8').match(/microphone=\S+?\)/g);
      expect(new Set(policies), file).toEqual(new Set(['microphone=(self)']));
    }
  });

  it('explains what goes to the AI services until "Đã hiểu", without blocking the chat', async () => {
    const user = userEvent.setup();
    const { unmount } = renderWorkspace();

    const notice = screen.getByRole('region', { name: /được gửi cho dịch vụ AI/ });
    expect(notice).toHaveTextContent(/dịch vụ AI bên thứ ba.*số dư tổng hợp.*Ghi nhớ/);
    expect(notice).toHaveTextContent(/không lưu dữ liệu và không dùng dữ liệu để huấn luyện/);
    expect(notice).toHaveTextContent(/mật khẩu và mã định danh nội bộ không được gửi/);
    expect(notice).toHaveTextContent(/giọng nói.*hãng trình duyệt/);
    expect(screen.getByLabelText('Nhắn với Milo')).toBeEnabled();

    await user.click(within(notice).getByRole('button', { name: 'Đã hiểu' }));
    expect(notice).not.toBeInTheDocument();

    unmount();
    renderWorkspace();
    expect(screen.queryByRole('button', { name: 'Đã hiểu' })).not.toBeInTheDocument();
  });
});
