import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AgentEventDraftDto, HolidayCatalogResponse, HolidayDto } from '@finmate/contracts';
import { App } from '@/app/App';
import { SESSION_STORAGE_KEY } from '@/features/auth/return-to';

const SESSION = { id: 'preview-minh@example.com', email: 'minh@example.com', displayName: 'Minh' };
const CATALOG_PATH = '/api/v1/calendar/holidays';
const IMPORT_PATH = '/api/v1/calendar/holidays/import';
const DRAFTS_PATH = '/api/v1/assistant/event-drafts';

function holiday(
  overrides: Partial<HolidayDto> & Pick<HolidayDto, 'key' | 'name' | 'startDate'>,
): HolidayDto {
  return {
    year: 2027,
    description: '',
    kind: 'PUBLIC_HOLIDAY',
    calendarBasis: 'SOLAR',
    lunarDate: null,
    endDate: overrides.startDate,
    allDay: true,
    isOfficialDayOff: true,
    alreadyAdded: false,
    eventId: null,
    catalogVersion: 'vn-2027.1',
    ...overrides,
  };
}

const TET = holiday({
  key: 'vn-tet-nguyen-dan-2027',
  name: 'Tết Nguyên Đán',
  startDate: '2027-02-06',
  endDate: '2027-02-10',
  calendarBasis: 'LUNAR',
  lunarDate: { day: 1, month: 1, isLeapMonth: false },
});
const QUOC_KHANH = holiday({
  key: 'vn-quoc-khanh-2027',
  name: 'Quốc khánh',
  startDate: '2027-09-02',
  alreadyAdded: true,
  eventId: 'evt-quoc-khanh',
});
const TRUNG_THU = holiday({
  key: 'vn-trung-thu-2027',
  name: 'Tết Trung Thu',
  startDate: '2027-09-15',
  kind: 'TRADITIONAL_OBSERVANCE',
  calendarBasis: 'LUNAR',
  lunarDate: { day: 15, month: 8, isLeapMonth: false },
  isOfficialDayOff: false,
});

const catalog = (data: HolidayDto[]): HolidayCatalogResponse => ({
  year: 2027,
  catalogVersion: 'vn-2027.1',
  data,
});
const CATALOG = catalog([TET, QUOC_KHANH, TRUNG_THU]);

type Handler = (method: string, url: URL, body: unknown) => Response | undefined;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function apiError(status: number, code: string, details: Record<string, unknown> | null = null) {
  return json({ error: { code, message: code, details, requestId: 'req_test' } }, status);
}

/** Routes stubbed `fetch` calls; anything unhandled answers 404 like a missing record. */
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

const catalogOnly: Handler = (method, url) =>
  method === 'GET' && url.pathname === CATALOG_PATH ? json(CATALOG) : undefined;

function renderApp(path: string) {
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(SESSION));
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const findCard = () => screen.findByRole('region', { name: 'Ngày lễ Việt Nam' });

afterEach(() => {
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe('Calendar: Vietnamese holiday catalog (D20)', () => {
  it('lists the visible year by group and links holidays that are already added', async () => {
    const calls = stubApi(catalogOnly);
    renderApp('/calendar?month=2027-03');

    const card = await findCard();
    expect(within(card).getByText('Danh mục ngày lễ Việt Nam · Năm 2027')).toBeInTheDocument();
    expect(await within(card).findByRole('checkbox', { name: 'Tết Nguyên Đán' })).not.toBeChecked();
    expect(
      within(card).getByText('T7, 06/02 – T4, 10/02 · Mùng 1 tháng Giêng âm lịch'),
    ).toBeInTheDocument();
    expect(within(card).getByText('T5, 02/09 · Ngày 2/9')).toBeInTheDocument();
    expect(within(card).getByRole('region', { name: 'Ngày lễ truyền thống' })).toHaveTextContent(
      'Không phải ngày nghỉ chính thức',
    );

    expect(within(card).getByRole('checkbox', { name: 'Quốc khánh' })).toBeDisabled();
    expect(within(card).getByRole('link', { name: 'Xem sự kiện Quốc khánh' })).toHaveAttribute(
      'href',
      '/events/evt-quoc-khanh',
    );
    expect(within(card).getByRole('button', { name: 'Thêm ngày lễ đã chọn' })).toBeDisabled();
    expect(calls).toContainEqual({
      method: 'GET',
      path: `${CATALOG_PATH}?year=2027`,
      body: undefined,
    });
  });

  it('adds only the checked holidays with the default 1-day reminder', async () => {
    const user = userEvent.setup();
    let imported = false;
    const calls = stubApi((method, url) => {
      if (method === 'GET' && url.pathname === CATALOG_PATH) {
        return json(
          imported
            ? catalog([
                { ...TET, alreadyAdded: true, eventId: 'evt-tet' },
                QUOC_KHANH,
                { ...TRUNG_THU, alreadyAdded: true, eventId: 'evt-trung-thu' },
              ])
            : CATALOG,
        );
      }
      if (method === 'POST' && url.pathname === IMPORT_PATH) {
        imported = true;
        return json({ created: [{ id: 'evt-tet' }, { id: 'evt-trung-thu' }], skipped: [] }, 201);
      }
      return undefined;
    });
    renderApp('/calendar?month=2027-03');

    const card = await findCard();
    await user.click(await within(card).findByRole('checkbox', { name: 'Tết Nguyên Đán' }));
    await user.click(within(card).getByRole('checkbox', { name: 'Tết Trung Thu' }));
    const reminder = within(card).getByRole('combobox', { name: 'Nhắc trước' });
    expect(reminder).toHaveValue('1440');
    expect(reminder).toHaveAccessibleDescription(
      '“Nhắc trước” áp dụng cho các ngày lễ bạn thêm lần này; sau đó vẫn đổi được trong từng sự kiện.',
    );
    await user.click(within(card).getByRole('button', { name: 'Thêm ngày lễ đã chọn' }));

    expect(await screen.findByText('Đã thêm 2 ngày lễ')).toBeInTheDocument();
    expect(calls.filter((call) => call.method === 'POST')).toEqual([
      {
        method: 'POST',
        path: IMPORT_PATH,
        body: { keys: [TET.key, TRUNG_THU.key], reminderMinutesBefore: 1440 },
      },
    ]);
    expect(
      await within(card).findByText('Lịch của bạn đã có đủ ngày lễ năm 2027.'),
    ).toBeInTheDocument();
  });

  it('adds every holiday with the chosen reminder and reports skipped ones', async () => {
    const user = userEvent.setup();
    const calls = stubApi((method, url) => {
      if (method === 'POST' && url.pathname === IMPORT_PATH) {
        return json(
          {
            created: [{ id: 'evt-tet' }],
            skipped: [{ key: TRUNG_THU.key, reason: 'ALREADY_ADDED', eventId: 'evt-old' }],
            reminderMinutesBefore: 10080,
          },
          201,
        );
      }
      return catalogOnly(method, url, undefined);
    });
    renderApp('/calendar?month=2027-03');

    const card = await findCard();
    await user.selectOptions(
      await within(card).findByRole('combobox', { name: 'Nhắc trước' }),
      'Trước 1 tuần',
    );
    await user.click(within(card).getByRole('button', { name: 'Thêm tất cả' }));

    expect(
      await within(card).findByText('1 ngày lễ đã có trong lịch nên được bỏ qua.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Đã thêm 1 ngày lễ')).toBeInTheDocument();
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
      year: 2027,
      all: true,
      reminderMinutesBefore: 10080,
    });
  });

  it('points to the existing event when a single holiday is already in the calendar', async () => {
    const user = userEvent.setup();
    const calls = stubApi((method, url) =>
      method === 'POST' && url.pathname === IMPORT_PATH
        ? apiError(409, 'HOLIDAY_ALREADY_ADDED', { eventId: 'evt-tet-existing' })
        : catalogOnly(method, url, undefined),
    );
    renderApp('/calendar?month=2027-03');

    const card = await findCard();
    await user.click(await within(card).findByRole('checkbox', { name: 'Tết Nguyên Đán' }));
    await user.click(within(card).getByRole('button', { name: 'Thêm ngày lễ đã chọn' }));

    const alert = await within(card).findByRole('alert');
    expect(alert).toHaveTextContent('Ngày lễ này đã có trong lịch của bạn.');
    expect(within(alert).getByRole('link', { name: 'Xem sự kiện' })).toHaveAttribute(
      'href',
      '/events/evt-tet-existing',
    );
    await waitFor(() => {
      expect(calls.filter((call) => call.path.startsWith(`${CATALOG_PATH}?`))).toHaveLength(2);
    });
  });

  it('explains a year outside the catalog and retries on demand', async () => {
    const user = userEvent.setup();
    const calls = stubApi((_method, url) =>
      url.pathname === CATALOG_PATH ? apiError(422, 'HOLIDAY_KEY_INVALID') : undefined,
    );
    renderApp('/calendar?month=2027-03');

    const card = await findCard();
    expect(
      await within(card).findByText('Không có danh mục ngày lễ cho năm này.'),
    ).toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: 'Thử lại tải danh mục ngày lễ' }));
    await waitFor(() => {
      expect(calls.filter((call) => call.path.startsWith(CATALOG_PATH))).toHaveLength(2);
    });
  });

  it('can be dismissed and reopened', async () => {
    const user = userEvent.setup();
    stubApi(catalogOnly);
    renderApp('/calendar?month=2027-03');

    await user.click(
      within(await findCard()).getByRole('button', { name: 'Ẩn thẻ Ngày lễ Việt Nam' }),
    );
    expect(screen.queryByRole('region', { name: 'Ngày lễ Việt Nam' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ngày lễ Việt Nam' }));
    expect(await findCard()).toBeInTheDocument();
  });
});

describe('Calendar: “Tạo bằng trợ lý” (D20)', () => {
  const DRAFT: AgentEventDraftDto = {
    id: 'draft-1',
    status: 'PENDING',
    text: 'Sinh nhật mẹ 12/3 trước 1 tuần',
    provider: 'rules',
    fallbackUsed: false,
    model: null,
    title: 'Sinh nhật mẹ',
    description: null,
    location: null,
    category: 'BIRTHDAY',
    startAt: '2027-03-11T17:00:00.000Z',
    endAt: '2027-03-12T17:00:00.000Z',
    allDay: true,
    reminderMinutesBefore: 10080,
    notes: null,
    holidayKey: null,
    holiday: null,
    warnings: ['YEAR_INFERRED'],
    needsReview: false,
    createdAt: '2026-12-22T02:00:00.000Z',
    updatedAt: '2026-12-22T02:00:00.000Z',
    expiresAt: '2026-12-29T02:00:00.000Z',
    confirmedAt: null,
    discardedAt: null,
    createdEventId: null,
  };

  it('drafts an event from text and creates it only after confirmation', async () => {
    const user = userEvent.setup();
    const calls = stubApi((method, url, body) => {
      if (method === 'POST' && url.pathname === DRAFTS_PATH) return json(DRAFT, 201);
      if (method === 'PATCH' && url.pathname === `${DRAFTS_PATH}/${DRAFT.id}`) {
        return json({ ...DRAFT, ...(body as object) });
      }
      if (method === 'POST' && url.pathname === `${DRAFTS_PATH}/${DRAFT.id}/confirm`) {
        return json({
          draft: {
            ...DRAFT,
            title: 'Sinh nhật mẹ 60 tuổi',
            status: 'CONFIRMED',
            createdEventId: 'evt-new',
          },
          event: { id: 'evt-new' },
        });
      }
      return catalogOnly(method, url, body);
    });
    renderApp('/calendar?month=2027-03');

    await user.click(await screen.findByRole('button', { name: 'Tạo bằng trợ lý' }));
    const dialog = await screen.findByRole('dialog', { name: 'Tạo sự kiện bằng trợ lý' });
    await user.type(
      within(dialog).getByLabelText('Mô tả sự kiện bạn muốn lên lịch'),
      'Sinh nhật mẹ 12/3 trước 1 tuần',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Soạn bản nháp' }));

    const title = await within(dialog).findByLabelText('Tiêu đề');
    expect(title).toHaveValue('Sinh nhật mẹ');
    expect(
      within(dialog).getByText('Chưa ghi rõ năm, đã dùng năm gần nhất: 2027.'),
    ).toBeInTheDocument();
    await user.clear(title);
    await user.type(title, 'Sinh nhật mẹ 60 tuổi');
    await user.click(within(dialog).getByRole('button', { name: 'Xác nhận tạo sự kiện' }));

    expect(await within(dialog).findByRole('link', { name: 'Xem sự kiện' })).toHaveAttribute(
      'href',
      '/events/evt-new',
    );
    expect(
      calls
        .filter((call) => call.path.startsWith(DRAFTS_PATH) && call.method !== 'GET')
        .map(({ method, path, body }) => [method, path, body]),
    ).toEqual([
      ['POST', DRAFTS_PATH, { text: 'Sinh nhật mẹ 12/3 trước 1 tuần' }],
      ['PATCH', `${DRAFTS_PATH}/${DRAFT.id}`, { title: 'Sinh nhật mẹ 60 tuổi' }],
      ['POST', `${DRAFTS_PATH}/${DRAFT.id}/confirm`, undefined],
    ]);
  });
});
