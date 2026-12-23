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
  PENDING: 'Chờ xác nhận',
  CONFIRMED: 'Đã lưu',
  DISCARDED: 'Đã hủy',
  EXPIRED: 'Hết hạn',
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
        ? `Chưa ghi rõ năm — đã dùng năm gần nhất: ${year}.`
        : 'Chưa ghi rõ năm — đã dùng năm gần nhất.';
    case 'DATE_UNRESOLVED':
      return 'Chưa xác định được ngày — hãy chọn ngày.';
    case 'HOLIDAY_DATE_UNRESOLVED':
      return 'Ngày lễ này chưa có ngày trong danh mục — hãy chọn ngày thủ công.';
    case 'DURATION_ASSUMED':
      // Timed drafts get a one-hour slot on the server, all-day drafts one day.
      return allDay
        ? 'Chưa có giờ kết thúc — tạm tính 1 ngày.'
        : 'Chưa có giờ kết thúc — tạm tính 1 giờ.';
    case 'REMINDER_DEFAULTED':
      return 'Chưa có nhắc nhở — đã đặt mặc định trước 1 ngày.';
    case 'LOW_CONFIDENCE':
      return 'Nội dung chưa rõ — hãy kiểm tra lại.';
    case 'TRUNCATED':
      return 'Nội dung quá dài — đã rút gọn.';
  }
}
