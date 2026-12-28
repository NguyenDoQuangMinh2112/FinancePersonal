import { tr } from '@/lib/i18n';
import type {
  AgentEventDraftDto,
  AgentEventDraftListResponse,
  AgentEventDraftStatus,
  AgentEventDraftWarning,
  ConfirmEventDraftResponse,
  UpdateEventDraftInput,
} from '@finmate/contracts';
import { apiRequest } from '@/lib/api-client';

/** D20 assistant event drafts (`/assistant/event-drafts`): nothing is created until confirm. */
export const EVENT_DRAFTS_KEY = ['event-drafts'] as const;
export const EVENT_DRAFT_HISTORY_PAGE_SIZE = 8;

const BASE = '/assistant/event-drafts';

export const createEventDraft = (text: string) =>
  apiRequest<AgentEventDraftDto>(BASE, { method: 'POST', body: { text } });

export const fetchEventDrafts = (query: { status?: AgentEventDraftStatus; page: number }) =>
  apiRequest<AgentEventDraftListResponse>(BASE, {
    query: { ...query, pageSize: EVENT_DRAFT_HISTORY_PAGE_SIZE },
  });

export const fetchEventDraft = (id: string) => apiRequest<AgentEventDraftDto>(`${BASE}/${id}`);

export const updateEventDraft = (id: string, body: UpdateEventDraftInput) =>
  apiRequest<AgentEventDraftDto>(`${BASE}/${id}`, { method: 'PATCH', body });

export const confirmEventDraft = (id: string) =>
  apiRequest<ConfirmEventDraftResponse>(`${BASE}/${id}/confirm`, { method: 'POST' });

export const discardEventDraft = (id: string) =>
  apiRequest<void>(`${BASE}/${id}`, { method: 'DELETE' });

export const EVENT_DRAFT_STATUS_LABELS: Record<AgentEventDraftStatus, string> = {
  PENDING: tr('Chờ xác nhận'),
  CONFIRMED: tr('Đã lưu'),
  DISCARDED: tr('Đã hủy'),
  EXPIRED: tr('Hết hạn'),
};

/** Exact warning copy from docs/DESIGN_SYSTEM.md §9.14. */
export function eventDraftWarningText(
  warning: AgentEventDraftWarning,
  year: number | null,
  allDay = true,
): string {
  switch (warning) {
    case 'YEAR_INFERRED':
      return year
        ? tr('Chưa ghi rõ năm, đã dùng năm gần nhất: {0}.', year)
        : tr('Chưa ghi rõ năm, đã dùng năm gần nhất.');
    case 'DATE_UNRESOLVED':
      return tr('Chưa xác định được ngày. Hãy chọn ngày.');
    case 'HOLIDAY_DATE_UNRESOLVED':
      return tr('Ngày lễ này chưa có ngày trong danh mục. Hãy chọn ngày thủ công.');
    case 'DURATION_ASSUMED':
      // Timed drafts get a one-hour slot on the server, all-day drafts one day.
      return allDay
        ? tr('Chưa có giờ kết thúc, tạm tính 1 ngày.')
        : tr('Chưa có giờ kết thúc, tạm tính 1 giờ.');
    case 'REMINDER_DEFAULTED':
      return tr('Chưa có nhắc nhở, đã đặt mặc định trước 1 ngày.');
    case 'LOW_CONFIDENCE':
      return tr('Nội dung chưa rõ. Hãy kiểm tra lại.');
    case 'TRUNCATED':
      return tr('Nội dung quá dài, đã rút gọn.');
  }
}
