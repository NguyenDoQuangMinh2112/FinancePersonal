import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAccessToken } from '@/lib/api-client';
import { MiloChatWorkspace } from './MiloChatWorkspace';

const PROPOSAL_ID = '22222222-2222-4222-8222-222222222222';
const CONVERSATION_ID = '11111111-1111-4111-8111-111111111111';

function sseResponse(proposalId = PROPOSAL_ID): Response {
  const body = [
    'event: status\ndata: {"message":"Milo đang đọc..."}\n\n',
    'event: milo_mood\ndata: {"mood":"saving"}\n\n',
    'event: text_delta\ndata: {"delta":"Mình đã ghi nhận khoản chi 450.000đ."}\n\n',
    `event: proposal\ndata: {"proposalId":"${proposalId}","actionType":"create_transaction","summaryVi":"Chi 450.000đ — Ăn lẩu (2026-12-20)","payload":{"amount":"450000.00","description":"Ăn lẩu","transactionDate":"2026-12-20"},"expiresAt":"2026-12-21T13:00:00.000Z"}\n\n`,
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
  const queryClient = new QueryClient();
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <MiloChatWorkspace variant="page" displayName="Minh" />
      </QueryClientProvider>
    </MemoryRouter>,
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

  it('shows one approval card per item of a multi-item message and resolves them separately', async () => {
    const LUNCH = '33333333-3333-4333-8333-333333333333';
    const VEG = '44444444-4444-4444-8444-444444444444';
    const proposalEvent = (id: string, summary: string) =>
      `event: proposal\ndata: {"proposalId":"${id}","actionType":"create_transaction","summaryVi":"${summary}","payload":{"amount":"30000.00","transactionDate":"2026-12-22"},"expiresAt":"2999-01-01T00:00:00.000Z"}\n\n`;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/ai/chat/stream')) {
        return sseResponseFromChunks([
          'event: text_delta\ndata: {"delta":"Mình đã tách thành 2 khoản."}\n\n',
          proposalEvent(LUNCH, 'Chi 30.000đ — Ăn trưa (2026-12-22)'),
          proposalEvent(VEG, 'Chi 23.000đ — Mua rau (2026-12-22)'),
          `event: done\ndata: {"conversationId":"${CONVERSATION_ID}"}\n\n`,
        ]);
      }
      if (url.includes(`/ai/proposals/${LUNCH}/approve`)) {
        return new Response(JSON.stringify({ transaction: { id: 'txn-lunch' } }), { status: 200 });
      }
      throw new Error(`Unexpected fetch to ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('jwt-1');

    const user = userEvent.setup();
    renderWorkspace();
    await user.type(screen.getByLabelText('Nhắn với Milo'), 'ăn trưa 30k, mua rau hết 23k');
    await user.click(screen.getByRole('button', { name: 'Gửi' }));

    expect(await screen.findByText(/Chi 30.000đ — Ăn trưa/)).toBeInTheDocument();
    expect(screen.getByText(/Chi 23.000đ — Mua rau/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Lưu' })).toHaveLength(2);

    await user.click(screen.getAllByRole('button', { name: 'Lưu' })[0]!);

    expect(await screen.findByText('Đã lưu vào sổ giao dịch!')).toBeInTheDocument();
    expect(screen.queryByText(/Chi 30.000đ — Ăn trưa/)).not.toBeInTheDocument();
    expect(screen.getByText(/Chi 23.000đ — Mua rau/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Lưu' })).toHaveLength(1);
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

  it('shows Đã lưu after approving and Đã huỷ after rejecting a live proposal', async () => {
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
    await screen.findByText(/Chi 450.000đ — Ăn lẩu/);

    await user.click(screen.getByRole('button', { name: 'Hủy' }));
    expect(await screen.findByText('Đã huỷ')).toBeInTheDocument();
    expect(screen.getByText('Đã hủy đề xuất này.')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Nhắn với Milo'), 'hôm qua ăn lẩu hết 450k');
    await user.click(screen.getByRole('button', { name: 'Gửi' }));
    await screen.findAllByText(/Chi 450.000đ — Ăn lẩu/);
    await user.click(screen.getByRole('button', { name: 'Lưu' }));

    expect(await screen.findByText('Đã lưu')).toBeInTheDocument();
    expect(screen.getByText('Đã lưu vào sổ giao dịch!')).toBeInTheDocument();
  });

  it('restores Đã lưu / Đã huỷ / Hết hạn badges from conversation history', async () => {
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
      status: 'PENDING' | 'APPROVED' | 'REJECTED',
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
          ],
          proposals: [
            proposal('p1', 'Chi 30.000đ — Cà phê (đã lưu)', 'APPROVED', future),
            proposal('p2', 'Chi 30.000đ — Cà phê (đã hủy)', 'REJECTED', future),
            proposal('p3', 'Chi 30.000đ — Cà phê (quá hạn)', 'PENDING', past),
            proposal('p4', 'Chi 30.000đ — Cà phê (chờ duyệt)', 'PENDING', future),
          ],
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('jwt-1');

    renderWorkspace();

    expect(await screen.findByText('Đã lưu')).toBeInTheDocument();
    expect(screen.getByText('Đã huỷ')).toBeInTheDocument();
    expect(screen.getByText('Hết hạn')).toBeInTheDocument();
    expect(screen.getByText(/Chi 30.000đ — Cà phê \(chờ duyệt\)/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeInTheDocument();
  });
});
