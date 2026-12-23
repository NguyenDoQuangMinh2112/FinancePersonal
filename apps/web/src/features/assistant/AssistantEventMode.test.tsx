import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AgentEventDraftDto } from '@finmate/contracts';
import { App } from '@/app/App';
import { SESSION_STORAGE_KEY } from '@/features/auth/return-to';

const SESSION = { id: 'preview-minh@example.com', email: 'minh@example.com', displayName: 'Minh' };
const DRAFTS_PATH = '/api/v1/assistant/event-drafts';

function draft(overrides: Partial<AgentEventDraftDto> & Pick<AgentEventDraftDto, 'id'>) {
  const base: AgentEventDraftDto = {
    id: overrides.id,
    status: 'PENDING',
    text: 'Họp nhóm 20/12 lúc 9h trước 1 giờ',
    provider: 'rules',
    fallbackUsed: false,
    model: null,
    title: 'Họp nhóm',
    description: null,
    location: null,
    category: 'APPOINTMENT',
    startAt: '2027-12-20T02:00:00.000Z',
    endAt: '2027-12-20T03:00:00.000Z',
    allDay: false,
    reminderMinutesBefore: 60,
    notes: null,
    holidayKey: null,
    holiday: null,
    warnings: [],
    needsReview: false,
    createdAt: '2026-12-22T02:00:00.000Z',
    updatedAt: '2026-12-22T02:00:00.000Z',
    expiresAt: '2026-12-29T02:00:00.000Z',
    confirmedAt: null,
    discardedAt: null,
    createdEventId: null,
  };
  return { ...base, ...overrides };
}

const NEW_DRAFT = draft({ id: 'draft-new' });
const OLD_PENDING = draft({
  id: 'draft-old',
  title: 'Tết Nguyên Đán',
  text: 'Thêm Tết Nguyên Đán 2027',
  category: 'HOLIDAY',
  startAt: '2027-02-05T17:00:00.000Z',
  endAt: '2027-02-06T17:00:00.000Z',
  allDay: true,
  holidayKey: 'vn-tet-nguyen-dan-2027',
  holiday: {
    key: 'vn-tet-nguyen-dan-2027',
    name: 'Tết Nguyên Đán',
    year: 2027,
    startDate: '2027-02-06',
    endDate: '2027-02-06',
  },
});
const CONFIRMED = draft({
  id: 'draft-done',
  title: 'Sinh nhật mẹ',
  status: 'CONFIRMED',
  createdEventId: 'evt-9',
});

type Handler = (method: string, url: URL, body: unknown) => Response | undefined;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function apiError(status: number, code: string): Response {
  return json({ error: { code, message: code, details: null, requestId: 'req_test' } }, status);
}

function stubApi(handler: Handler) {
  const calls: Array<{ method: string; path: string; body: unknown }> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      const method = init?.method ?? 'GET';
      const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
      calls.push({ method, path: `${url.pathname}${url.search}`, body });
      return handler(method, url, body) ?? apiError(404, 'NOT_FOUND');
    }),
  );
  return calls;
}

const history = (data: AgentEventDraftDto[]) =>
  json({ data, meta: { page: 1, pageSize: 8, total: data.length, totalPages: 1 } });

const historyOnly: Handler = (method, url) =>
  method === 'GET' && url.pathname === DRAFTS_PATH ? history([OLD_PENDING, CONFIRMED]) : undefined;

function renderApp(path: string) {
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(SESSION));
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const nonGetCalls = (calls: ReturnType<typeof stubApi>) =>
  calls
    .filter((call) => call.method !== 'GET')
    .map(({ method, path, body }) => [method, path, body]);

afterEach(() => {
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe('Assistant — event mode (D20)', () => {
  it('opens in event mode from ?mode=event and lists the draft history', async () => {
    const user = userEvent.setup();
    const calls = stubApi(historyOnly);
    renderApp('/assistant?mode=event');

    const modes = await screen.findByRole('group', { name: 'Chế độ trợ lý' });
    expect(within(modes).getByRole('button', { name: 'Sự kiện' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(modes).getByRole('button', { name: 'Chi tiêu' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    const list = await screen.findByRole('region', { name: 'Lịch sử bản nháp sự kiện' });
    expect(
      await within(list).findByRole('link', { name: 'Xem sự kiện Sinh nhật mẹ' }),
    ).toHaveAttribute('href', '/events/evt-9');
    expect(within(list).getByRole('button', { name: 'Mở bản nháp Tết Nguyên Đán' })).toBeVisible();
    expect(calls.map((call) => call.path)).toContain(`${DRAFTS_PATH}?page=1&pageSize=8`);

    await user.selectOptions(
      within(list).getByRole('combobox', { name: 'Lọc theo trạng thái' }),
      'Chờ xác nhận',
    );
    await waitFor(() => {
      expect(calls.map((call) => call.path)).toContain(
        `${DRAFTS_PATH}?status=PENDING&page=1&pageSize=8`,
      );
    });
  });

  it('creates a draft, reviews it and confirms it into an event', async () => {
    const user = userEvent.setup();
    const calls = stubApi((method, url, body) => {
      if (method === 'POST' && url.pathname === DRAFTS_PATH) return json(NEW_DRAFT, 201);
      if (method === 'POST' && url.pathname === `${DRAFTS_PATH}/${NEW_DRAFT.id}/confirm`) {
        return json({
          draft: { ...NEW_DRAFT, status: 'CONFIRMED', createdEventId: 'evt-new' },
          event: { id: 'evt-new' },
        });
      }
      return historyOnly(method, url, body);
    });
    renderApp('/assistant?mode=event');

    const composer = await screen.findByLabelText('Mô tả sự kiện bạn muốn lên lịch');
    expect(composer).toHaveAccessibleDescription(
      'Ghi rõ việc gì, ngày nào (giờ nếu có) và muốn được nhắc trước bao lâu.',
    );
    await user.type(composer, 'Họp nhóm 20/12 lúc 9h trước 1 giờ');
    await user.click(screen.getByRole('button', { name: 'Soạn bản nháp' }));

    const review = await screen.findByRole('region', { name: 'Bản nháp sự kiện' });
    expect(within(review).getByLabelText('Tiêu đề')).toHaveValue('Họp nhóm');
    expect(within(review).getByLabelText('Tiêu đề')).toHaveAccessibleDescription(
      'Tên hiện trên Lịch và trong thông báo nhắc.',
    );
    expect(within(review).getByLabelText('Nhắc trước')).toHaveAccessibleDescription(
      'FinMate gửi thông báo nhắc trước giờ bắt đầu đúng khoảng này.',
    );
    expect(within(review).getByLabelText('Giờ bắt đầu')).toHaveValue('09:00');
    await user.click(within(review).getByRole('button', { name: 'Xác nhận tạo sự kiện' }));

    expect(await screen.findByRole('link', { name: 'Xem sự kiện' })).toHaveAttribute(
      'href',
      '/events/evt-new',
    );
    expect(await screen.findByRole('status')).toHaveTextContent('Đã tạo sự kiện');
    expect(nonGetCalls(calls)).toEqual([
      ['POST', DRAFTS_PATH, { text: 'Họp nhóm 20/12 lúc 9h trước 1 giờ' }],
      ['POST', `${DRAFTS_PATH}/${NEW_DRAFT.id}/confirm`, undefined],
    ]);
  });

  it('opens a pending draft from history and discards it after confirmation', async () => {
    const user = userEvent.setup();
    const calls = stubApi((method, url, body) =>
      method === 'DELETE' && url.pathname === `${DRAFTS_PATH}/${OLD_PENDING.id}`
        ? new Response(null, { status: 204 })
        : historyOnly(method, url, body),
    );
    renderApp('/assistant?mode=event');

    await user.click(await screen.findByRole('button', { name: 'Mở bản nháp Tết Nguyên Đán' }));
    const review = await screen.findByRole('region', { name: 'Bản nháp sự kiện' });
    expect(within(review).getByText('Theo danh mục ngày lễ Việt Nam')).toBeInTheDocument();
    expect(within(review).getByLabelText('Ngày bắt đầu')).toBeDisabled();
    // The locked date says why it is locked.
    expect(within(review).getByLabelText('Ngày bắt đầu')).toHaveAccessibleDescription(
      'Ngày lễ được lấy từ danh mục ngày lễ Việt Nam, không do AI tính.',
    );

    await user.click(within(review).getByRole('button', { name: 'Hủy bản nháp' }));
    const ask = within(review).getByRole('alertdialog', { name: 'Hủy bản nháp sự kiện?' });
    await user.click(within(ask).getByRole('button', { name: 'Hủy bản nháp' }));

    expect(await screen.findByLabelText('Mô tả sự kiện bạn muốn lên lịch')).toBeInTheDocument();
    expect(nonGetCalls(calls)).toEqual([['DELETE', `${DRAFTS_PATH}/${OLD_PENDING.id}`, undefined]]);
  });

  it('keeps the user informed when the draft is no longer pending', async () => {
    const user = userEvent.setup();
    stubApi((method, url, body) => {
      if (method === 'POST' && url.pathname === `${DRAFTS_PATH}/${OLD_PENDING.id}/confirm`) {
        return apiError(409, 'EVENT_DRAFT_NOT_PENDING');
      }
      if (method === 'GET' && url.pathname === `${DRAFTS_PATH}/${OLD_PENDING.id}`) {
        return json({ ...OLD_PENDING, status: 'EXPIRED' });
      }
      return historyOnly(method, url, body);
    });
    renderApp('/assistant?mode=event');

    await user.click(await screen.findByRole('button', { name: 'Mở bản nháp Tết Nguyên Đán' }));
    await user.click(screen.getByRole('button', { name: 'Xác nhận tạo sự kiện' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Bản nháp này không còn hiệu lực. Danh sách đã được làm mới.',
    );
    expect(
      await screen.findByText('Không có sự kiện nào được tạo từ bản nháp này.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xác nhận tạo sự kiện' })).not.toBeInTheDocument();
  });
});
