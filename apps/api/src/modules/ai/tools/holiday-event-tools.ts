import { z } from 'zod';
import {
  HOLIDAY_CATALOG_MAX_YEAR,
  HOLIDAY_CATALOG_MIN_YEAR,
  type AgentEventDraftWarning,
  type HolidayDto,
} from '@finmate/contracts';
import { localDateOf } from '../../../common/date';
import type { EventDraftsService } from '../../event-drafts/event-drafts.service';
import type { HolidayCatalogService } from '../../events/holiday-catalog.service';
import { formatDateVi, formatTimestampVi, normalizeName } from './format';
import { defineTool, ToolError, type AnyToolDefinition } from './types';

export interface HolidayEventToolDeps {
  holidayCatalog: Pick<HolidayCatalogService, 'list'>;
  eventDrafts: Pick<EventDraftsService, 'create'>;
}

const DRAFT_WARNING_VI: Record<AgentEventDraftWarning, string> = {
  YEAR_INFERRED: 'Bạn chưa nói năm nên Milo chọn lần gần nhất.',
  DATE_UNRESOLVED: 'Milo chưa xác định được ngày — bạn điền giúp nhé.',
  DURATION_ASSUMED: 'Thời lượng đang để mặc định.',
  REMINDER_DEFAULTED: 'Lời nhắc đang để mặc định.',
  HOLIDAY_DATE_UNRESOLVED: 'Danh mục ngày lễ chưa có ngày cho năm này.',
  LOW_CONFIDENCE: 'Milo chưa chắc đã hiểu đúng yêu cầu.',
  TRUNCATED: 'Yêu cầu quá dài nên đã được rút gọn.',
};

function holidayMatches(holiday: HolidayDto, focus: string): boolean {
  const needle = normalizeName(focus);
  // Bare "Tết" means Lunar New Year, not Tết Dương lịch.
  if (needle === 'tet') return holiday.key.startsWith('vn-tet-nguyen-dan-');
  return normalizeName(holiday.name).includes(needle);
}

function describeHoliday(holiday: HolidayDto): string {
  const dates =
    holiday.startDate === holiday.endDate
      ? formatDateVi(holiday.startDate)
      : `${formatDateVi(holiday.startDate)} – ${formatDateVi(holiday.endDate)}`;
  const lunar = holiday.lunarDate
    ? `, ${holiday.lunarDate.day}/${holiday.lunarDate.month} âm lịch`
    : '';
  const flags = [
    holiday.isOfficialDayOff ? 'nghỉ lễ' : null,
    holiday.alreadyAdded ? 'đã có trong lịch' : null,
  ].filter(Boolean);
  return `• ${holiday.name}: ${dates}${lunar}${flags.length > 0 ? ` (${flags.join(', ')})` : ''}`;
}

function createGetHolidayCatalogTool(deps: HolidayEventToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'get_holiday_catalog',
    description:
      'Tra danh mục ngày lễ Việt Nam CỦA MỘT NĂM (2000–2100) theo lịch cố định của hệ thống: ngày dương lịch, ngày âm lịch, có phải ngày nghỉ lễ không và đã có trong lịch của người dùng chưa. Dùng khi hỏi ngày lễ của một năm cụ thể ("Tết 2028 là ngày nào", "năm sau có những ngày lễ nào"); truyền focus để lọc một ngày lễ. KHÔNG tự tính ngày âm lịch.',
    inputSchema: z.object({
      year: z
        .number()
        .int()
        .min(HOLIDAY_CATALOG_MIN_YEAR)
        .max(HOLIDAY_CATALOG_MAX_YEAR)
        .optional()
        .describe('Năm cần tra; bỏ trống = năm nay.'),
      focus: z
        .string()
        .trim()
        .min(1)
        .max(60)
        .optional()
        .describe('Tên ngày lễ cần lọc, ví dụ "Tết", "Trung thu".'),
    }),
    level: 'L0',
    statusMessage: 'Milo đang tra danh mục ngày lễ...',
    async execute(args, ctx) {
      const catalog = await deps.holidayCatalog.list(ctx.userId, { year: args.year });
      const focus = args.focus;
      const holidays = focus
        ? catalog.data.filter((holiday) => holidayMatches(holiday, focus))
        : catalog.data;
      if (holidays.length === 0) {
        throw new ToolError(
          `Danh mục ngày lễ năm ${catalog.year} không có "${focus ?? ''}". Ngày lễ có trong danh mục: ${catalog.data.map((holiday) => holiday.name).join(', ')}.`,
        );
      }
      const fallbackText = [
        `Ngày lễ Việt Nam năm ${catalog.year} (theo danh mục cố định):`,
        ...holidays.map(describeHoliday),
      ].join('\n');
      return {
        content: JSON.stringify({
          year: catalog.year,
          catalogVersion: catalog.catalogVersion,
          holidays: holidays.map((holiday) => ({
            name: holiday.name,
            startDate: holiday.startDate,
            endDate: holiday.endDate,
            lunarDate: holiday.lunarDate,
            isOfficialDayOff: holiday.isOfficialDayOff,
            alreadyAdded: holiday.alreadyAdded,
          })),
        }),
        fallbackText,
        suggestedMood: 'happy',
      };
    },
  });
}

function createProposeEventDraftTool(deps: HolidayEventToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'propose_event_draft',
    description:
      'Tạo BẢN NHÁP sự kiện/lời nhắc mới (L2) từ yêu cầu của người dùng, ví dụ "nhắc sinh nhật mẹ 12/3 trước 1 tuần", "thêm Tết Nguyên Đán 2027 vào lịch". KHÔNG tạo sự kiện thật: người dùng tự xem lại và xác nhận ở chế độ "Sự kiện" của Trợ lý. Không dùng để sửa hay xoá sự kiện có sẵn.',
    inputSchema: z.object({
      text: z.string().trim().min(1).max(2000).describe('Nguyên văn yêu cầu của người dùng.'),
    }),
    level: 'L2',
    statusMessage: 'Milo đang soạn bản nháp sự kiện...',
    async execute(args, ctx) {
      const draft = await deps.eventDrafts.create(ctx.userId, { text: args.text });
      const title = draft.title || 'chưa có tiêu đề';
      const when = draft.startAt
        ? draft.allDay
          ? formatDateVi(localDateOf(new Date(draft.startAt), ctx.timezone))
          : formatTimestampVi(draft.startAt, ctx.timezone)
        : 'chưa rõ ngày';
      const notes = draft.warnings.map((warning) => DRAFT_WARNING_VI[warning]);
      const fallbackText = [
        `Mình đã soạn bản nháp sự kiện “${title}” — ${when}.`,
        ...notes,
        'Sự kiện chỉ được tạo khi bạn xác nhận: chuyển sang chế độ “Sự kiện” ở đầu trang Trợ lý để xem lại nhé.',
      ].join('\n');
      return {
        content: JSON.stringify({
          status: 'DRAFT_PENDING',
          note: 'Đây chỉ là bản nháp đang chờ người dùng xác nhận, chưa phải sự kiện thật.',
          title: draft.title,
          startAt: draft.startAt,
          needsReview: draft.needsReview,
          warnings: draft.warnings,
        }),
        fallbackText,
        suggestedMood: 'happy',
      };
    },
  });
}

export function createHolidayEventTools(deps: HolidayEventToolDeps): AnyToolDefinition[] {
  return [createGetHolidayCatalogTool(deps), createProposeEventDraftTool(deps)];
}
