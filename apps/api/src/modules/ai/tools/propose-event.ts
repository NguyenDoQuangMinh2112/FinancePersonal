import { z } from 'zod';
import { eventCategorySchema, type EventSummaryDto } from '@finmate/contracts';
import { localDateOf } from '../../../common/date';
import { parseVnEventRequest } from '../../../domain/assistant/vn-event-date';
import type { EventsService } from '../../events/events.service';
import { formatDateVi, normalizeName } from './format';
import { defineTool, ToolError, type AnyToolDefinition } from './types';

export interface ProposeEventToolDeps {
  events: Pick<EventsService, 'list'>;
}

/** How far around the target day the duplicate check scans (whole calendar, not 30 days). */
const DUPLICATE_WINDOW_DAYS = 2;

function addDays(dateOnly: string, days: number): string {
  const date = new Date(`${dateOnly}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Similar titles: equal after folding, or one contains the other (min 3 chars). */
function titlesSimilar(a: string, b: string): boolean {
  const left = normalizeName(a);
  const right = normalizeName(b);
  if (!left || !right) return false;
  if (left === right) return true;
  if (left.length < 3 || right.length < 3) return false;
  return left.includes(right) || right.includes(left);
}

/**
 * L2 tool: NEVER writes an event. It checks the user's whole calendar for an
 * existing event on the same day with a similar title; if none exists it
 * returns a `create_event` proposal draft the orchestrator persists as a
 * PENDING `AiActionProposal` (TTL 15m, hash, atomic single-approve guard).
 */
export function createProposeEventTool(deps: ProposeEventToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'propose_event',
    description:
      'Đề xuất thêm một sự kiện mới vào Lịch & Sự kiện (L2) khi người dùng khai báo sự kiện có ngày cụ thể, ví dụ "sinh nhật người yêu vào ngày 18 tháng 6 2027", "kỷ niệm 14/2", "thêm chuyến đi Đà Lạt 30/4/2027". KHÔNG tự tạo sự kiện: chỉ tạo đề xuất chờ người dùng bấm duyệt. Trước khi đề xuất, hệ thống kiểm tra toàn bộ lịch xem đã có sự kiện trùng ngày + tên tương tự chưa; nếu có sẽ báo lại sự kiện đang có và không tạo trùng. KHÔNG dùng cho câu hỏi liệt kê sự kiện sắp tới (dùng get_upcoming_events).',
    inputSchema: z.object({
      title: z
        .string()
        .trim()
        .min(1)
        .max(120)
        .describe('Tên sự kiện, ví dụ "Sinh nhật người yêu".'),
      date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày dạng YYYY-MM-DD')
        .describe('Ngày diễn ra sự kiện, YYYY-MM-DD (múi giờ người dùng).'),
      category: eventCategorySchema
        .optional()
        .describe(
          'Loại sự kiện: BIRTHDAY, ANNIVERSARY, TRAVEL, APPOINTMENT, DEADLINE, HOLIDAY, PERSONAL, OTHER.',
        ),
      estimatedCost: z
        .string()
        .trim()
        .optional()
        .describe('Chi phí dự kiến (VND, chuỗi số); bỏ trống = 0.'),
      notes: z.string().trim().max(2000).optional().describe('Ghi chú thêm (không bắt buộc).'),
    }),
    level: 'L2',
    statusMessage: 'Milo đang kiểm tra lịch và soạn đề xuất sự kiện...',
    async execute(args, ctx) {
      const targetDate = args.date;
      if (Number.isNaN(Date.parse(`${targetDate}T00:00:00.000Z`))) {
        throw new ToolError('Ngày sự kiện không hợp lệ. Hãy dùng định dạng YYYY-MM-DD.');
      }

      // Scan the WHOLE calendar around the target day (not a 30-day window).
      const from = new Date(`${addDays(targetDate, -DUPLICATE_WINDOW_DAYS)}T00:00:00.000Z`);
      const to = new Date(`${addDays(targetDate, DUPLICATE_WINDOW_DAYS + 1)}T00:00:00.000Z`);
      const existing = await deps.events.list(ctx.userId, {
        from: from.toISOString(),
        to: to.toISOString(),
      });
      const duplicate = existing.data.find((event) => {
        if (event.status === 'CANCELLED') return false;
        const eventDate = localDateOf(new Date(event.startAt), ctx.timezone);
        return eventDate === targetDate && titlesSimilar(event.title, args.title);
      });

      if (duplicate) {
        return {
          content: JSON.stringify({
            status: 'ALREADY_EXISTS',
            note: 'Sự kiện này đã có trong lịch của người dùng, không tạo trùng.',
            event: describeExisting(duplicate),
          }),
          fallbackText: `Mình kiểm tra thì thấy lịch của bạn đã có “${duplicate.title}” vào ngày ${formatDateVi(targetDate)} rồi, nên không tạo thêm để tránh trùng nhé.`,
          suggestedMood: 'happy',
        };
      }

      const estimatedCost = normalizeCost(args.estimatedCost);
      const payload = {
        title: args.title,
        date: targetDate,
        category: args.category ?? 'OTHER',
        estimatedCost,
        ...(args.notes ? { notes: args.notes } : {}),
      };
      const summaryVi = `Thêm sự kiện “${args.title}” vào ngày ${formatDateVi(targetDate)}`;
      return {
        content: JSON.stringify({
          status: 'PROPOSED',
          note: 'Đây chỉ là đề xuất đang chờ người dùng duyệt, chưa phải sự kiện thật.',
          summaryVi,
          payload,
        }),
        fallbackText: `Mình kiểm tra chưa thấy ${args.title} (${formatDateVi(targetDate)}) trong lịch của bạn. Bạn có muốn mình thêm vào Lịch & Sự kiện không?`,
        suggestedMood: 'love',
        proposal: { actionType: 'create_event', summaryVi, payload },
      };
    },
  });
}

function normalizeCost(value: string | undefined): string {
  if (!value) return '0.00';
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 0) return '0.00';
  return numeric.toFixed(2);
}

function describeExisting(event: EventSummaryDto) {
  return {
    id: event.id,
    title: event.title,
    category: event.category,
    startAt: event.startAt,
    allDay: event.allDay,
  };
}

/** Exposed for the rules fallback: parse a free-form event declaration. */
export function parseEventDeclaration(message: string, todayLocal: string) {
  return parseVnEventRequest(message, todayLocal);
}
