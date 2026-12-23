import type { EventCostLineDto } from '@finmate/contracts';

/**
 * Preview data model for the Life Planner calendar and event details.
 *
 * Mirrors docs/PRD.md §6.5–6.6 in a deliberately small shape: events keep
 * their own date/time, cost lines, checklist, schedule and notes. Shopping
 * items link back through `eventId` in the shopping feature. All money is
 * whole VND and every date is a local `YYYY-MM-DD` key.
 */

export type EventCategory =
  | 'HOLIDAY'
  | 'BIRTHDAY'
  | 'ANNIVERSARY'
  | 'TRAVEL'
  | 'APPOINTMENT'
  | 'DEADLINE'
  | 'PERSONAL'
  | 'OTHER';

export type EventStatus = 'PLANNED' | 'COMPLETED' | 'CANCELLED' | 'POSTPONED';

export type EventReminder = 'NONE' | 'AT_START' | 'MIN_15' | 'HOUR_1' | 'DAY_1' | 'WEEK_1';

export type CalendarView = 'month' | 'week' | 'day' | 'agenda';

export interface EventCostLine {
  id: string;
  title: string;
  /** Optional expense category label (preview free text / API category name). */
  category?: string;
  /** API expense category id, when the line is linked to a category. */
  categoryId?: string;
  plannedAmount: number;
  /** Actual amount recorded in the preview (a real API links a transaction). */
  actualAmount: number;
  /** API mode only: the ledger transaction linked to this line (decimal-string amounts). */
  transaction?: NonNullable<EventCostLineDto['transaction']>;
}

export interface EventChecklistItem {
  id: string;
  title: string;
  dueDate?: string;
  done: boolean;
}

export interface EventScheduleItem {
  id: string;
  title: string;
  /** Local date-time key, e.g. `2027-03-20T08:00`. */
  start: string;
  end?: string;
  location?: string;
  note?: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  description?: string;
  category: EventCategory;
  /** Inclusive date range as `YYYY-MM-DD`. */
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  allDay: boolean;
  location?: string;
  status: EventStatus;
  reminder: EventReminder;
  notes?: string;
  costLines: EventCostLine[];
  checklist: EventChecklistItem[];
  schedule: EventScheduleItem[];
  createdAt: string;
}

export interface CalendarData {
  events: CalendarEvent[];
}

/** Initial values for the create-event dialog (quick add / Milo plan apply). */
export interface EventFormPrefill {
  title?: string;
  description?: string;
  category?: EventCategory;
  startDate?: string;
  endDate?: string;
  allDay?: boolean;
  startTime?: string;
  endTime?: string;
  location?: string;
  notes?: string;
  checklist?: string[];
}

export const EVENT_CATEGORY_LABELS: Record<EventCategory, string> = {
  HOLIDAY: 'Lễ / Tết',
  BIRTHDAY: 'Sinh nhật',
  ANNIVERSARY: 'Kỷ niệm',
  TRAVEL: 'Du lịch',
  APPOINTMENT: 'Hẹn / Họp',
  DEADLINE: 'Hạn chót',
  PERSONAL: 'Cá nhân',
  OTHER: 'Khác',
};

export const EVENT_CATEGORY_OPTIONS: ReadonlyArray<{ value: EventCategory; label: string }> = (
  Object.keys(EVENT_CATEGORY_LABELS) as EventCategory[]
).map((value) => ({ value, label: EVENT_CATEGORY_LABELS[value] }));

export const EVENT_STATUS_LABELS: Record<EventStatus, string> = {
  PLANNED: 'Đã lên kế hoạch',
  COMPLETED: 'Đã hoàn thành',
  CANCELLED: 'Đã huỷ',
  POSTPONED: 'Hoãn lại',
};

export const EVENT_STATUS_OPTIONS: ReadonlyArray<{ value: EventStatus; label: string }> = (
  Object.keys(EVENT_STATUS_LABELS) as EventStatus[]
).map((value) => ({ value, label: EVENT_STATUS_LABELS[value] }));

export const EVENT_REMINDER_LABELS: Record<EventReminder, string> = {
  NONE: 'Không nhắc',
  AT_START: 'Khi bắt đầu',
  MIN_15: 'Trước 15 phút',
  HOUR_1: 'Trước 1 giờ',
  DAY_1: 'Trước 1 ngày',
  WEEK_1: 'Trước 1 tuần',
};

export const EVENT_REMINDER_OPTIONS: ReadonlyArray<{ value: EventReminder; label: string }> = (
  Object.keys(EVENT_REMINDER_LABELS) as EventReminder[]
).map((value) => ({ value, label: EVENT_REMINDER_LABELS[value] }));

export const CALENDAR_VIEW_OPTIONS: ReadonlyArray<{ value: CalendarView; label: string }> = [
  { value: 'month', label: 'Tháng' },
  { value: 'week', label: 'Tuần' },
  { value: 'day', label: 'Ngày' },
  { value: 'agenda', label: 'Agenda' },
];

/** The demo plan year follows the Dashboard preview (D16 reference). */
export const PREVIEW_CALENDAR_MONTH = '2027-03';
