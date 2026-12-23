import { describe, expect, it, vi } from 'vitest';
import type { AgentEventDraftDto, HolidayDto } from '@finmate/contracts';
import { createHolidayEventTools, type HolidayEventToolDeps } from './holiday-event-tools';
import { ToolError, type ToolContext } from './types';

const CTX: ToolContext = {
  userId: 'user-1',
  timezone: 'Asia/Ho_Chi_Minh',
  todayLocal: '2026-12-22',
  now: new Date('2026-12-22T03:00:00.000Z'),
};

function holiday(overrides: Partial<HolidayDto>): HolidayDto {
  return {
    key: 'vn-quoc-khanh-2027',
    year: 2027,
    name: 'Quốc khánh',
    description: '',
    kind: 'PUBLIC_HOLIDAY',
    calendarBasis: 'SOLAR',
    lunarDate: null,
    startDate: '2027-09-02',
    endDate: '2027-09-02',
    allDay: true,
    isOfficialDayOff: true,
    alreadyAdded: false,
    eventId: null,
    catalogVersion: '2026.1',
    ...overrides,
  };
}

function tools(deps: Partial<HolidayEventToolDeps>) {
  const all = createHolidayEventTools({
    holidayCatalog: { list: vi.fn() },
    eventDrafts: { create: vi.fn() },
    ...deps,
  } as HolidayEventToolDeps);
  const byName = (name: string) => {
    const tool = all.find((candidate) => candidate.name === name);
    if (!tool) throw new Error(name);
    return tool;
  };
  return { catalog: byName('get_holiday_catalog'), draft: byName('propose_event_draft') };
}

describe('get_holiday_catalog', () => {
  it('lists one year for the caller and treats bare "Tết" as Tết Nguyên Đán', async () => {
    const list = vi.fn(async () => ({
      year: 2028,
      catalogVersion: '2026.1',
      data: [
        holiday({
          key: 'vn-tet-duong-lich-2028',
          name: 'Tết Dương lịch',
          startDate: '2028-01-01',
          endDate: '2028-01-01',
        }),
        holiday({
          key: 'vn-tet-nguyen-dan-2028',
          name: 'Tết Nguyên Đán',
          calendarBasis: 'LUNAR',
          lunarDate: { day: 1, month: 1, isLeapMonth: false },
          startDate: '2028-01-26',
          endDate: '2028-01-28',
          alreadyAdded: true,
        }),
      ],
    }));
    const { catalog } = tools({ holidayCatalog: { list } });

    const result = await catalog.execute({ year: 2028, focus: 'Tết' }, CTX);

    expect(list).toHaveBeenCalledWith('user-1', { year: 2028 });
    expect(result.fallbackText).toBe(
      'Ngày lễ Việt Nam năm 2028 (theo danh mục cố định):\n' +
        '• Tết Nguyên Đán: 26/01/2028 – 28/01/2028, 1/1 âm lịch (nghỉ lễ, đã có trong lịch)',
    );
    expect(JSON.parse(result.content).holidays).toHaveLength(1);
  });

  it('raises a ToolError naming the catalog when the focus matches nothing', async () => {
    const list = vi.fn(async () => ({ year: 2027, catalogVersion: '2026.1', data: [holiday({})] }));
    const { catalog } = tools({ holidayCatalog: { list } });

    await expect(catalog.execute({ focus: 'Halloween' }, CTX)).rejects.toThrow(ToolError);
  });
});

describe('propose_event_draft', () => {
  it('creates a pending draft for the caller and says it still needs confirming', async () => {
    const create = vi.fn(
      async () =>
        ({
          title: 'Sinh nhật mẹ',
          startAt: '2027-03-11T17:00:00.000Z',
          allDay: true,
          needsReview: false,
          warnings: ['YEAR_INFERRED'],
        }) as unknown as AgentEventDraftDto,
    );
    const { draft } = tools({ eventDrafts: { create } });

    const result = await draft.execute({ text: 'nhắc sinh nhật mẹ 12/3 trước 1 tuần' }, CTX);

    expect(draft.level).toBe('L2');
    expect(create).toHaveBeenCalledWith('user-1', { text: 'nhắc sinh nhật mẹ 12/3 trước 1 tuần' });
    expect(result.fallbackText).toContain('“Sinh nhật mẹ” — 12/03/2027');
    expect(result.fallbackText).toContain('Bạn chưa nói năm');
    expect(result.fallbackText).toContain('chỉ được tạo khi bạn xác nhận');
    expect(result.proposal).toBeUndefined();
  });

  it('keeps an undated draft honest', async () => {
    const create = vi.fn(
      async () =>
        ({
          title: '',
          startAt: null,
          allDay: false,
          needsReview: true,
          warnings: ['DATE_UNRESOLVED'],
        }) as unknown as AgentEventDraftDto,
    );
    const { draft } = tools({ eventDrafts: { create } });

    const result = await draft.execute({ text: 'nhắc mình đi khám' }, CTX);

    expect(result.fallbackText).toContain('“chưa có tiêu đề” — chưa rõ ngày');
    expect(result.fallbackText).toContain('chưa xác định được ngày');
  });
});
