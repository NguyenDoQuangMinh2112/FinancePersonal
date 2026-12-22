import { useState, type FormEvent } from 'react';
import { ArrowUpRight, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Modal } from '@/features/goals/components/Modal';
import { FieldError } from '@/features/goals/components/FieldError';
import { createPreviewId } from '@/lib/preview-id';
import { isValidDateKey, isValidTime, todayDateKey } from '../date-utils';
import {
  EVENT_CATEGORY_OPTIONS,
  EVENT_REMINDER_OPTIONS,
  EVENT_STATUS_OPTIONS,
  type CalendarEvent,
  type EventCategory,
  type EventChecklistItem,
  type EventFormPrefill,
  type EventReminder,
  type EventStatus,
} from '../types';

export interface EventFormDialogProps {
  event: CalendarEvent | null;
  defaultDate?: string;
  /** Initial values when creating (quick-add holiday / Milo plan). Ignored when `event` is set. */
  prefill?: EventFormPrefill;
  onClose: () => void;
  onSubmit: (event: CalendarEvent) => void;
  /** Optional footer action that saves and navigates straight to `/events/:id`. */
  onSubmitAndOpen?: (event: CalendarEvent) => void;
}

interface FormErrors {
  title?: string;
  dates?: string;
  times?: string;
}

const TEXTAREA_CLASS =
  'w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-text-primary shadow-[0_1px_2px_rgba(23,37,65,0.03)] transition-colors duration-150 placeholder:text-text-tertiary focus-visible:border-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[rgba(79,125,243,0.22)]';

/** Create/edit dialog for calendar events. Event details (costs, checklist, schedule) live on `/events/:id`. */
export function EventFormDialog({
  event,
  defaultDate,
  prefill,
  onClose,
  onSubmit,
  onSubmitAndOpen,
}: EventFormDialogProps) {
  const fallbackDate = defaultDate ?? prefill?.startDate ?? todayDateKey();
  const [title, setTitle] = useState(event?.title ?? prefill?.title ?? '');
  const [description, setDescription] = useState(event?.description ?? prefill?.description ?? '');
  const [category, setCategory] = useState<EventCategory>(
    event?.category ?? prefill?.category ?? 'PERSONAL',
  );
  const [status, setStatus] = useState<EventStatus>(event?.status ?? 'PLANNED');
  const [startDate, setStartDate] = useState(event?.startDate ?? prefill?.startDate ?? fallbackDate);
  const [endDate, setEndDate] = useState(
    event?.endDate ?? prefill?.endDate ?? prefill?.startDate ?? fallbackDate,
  );
  const [allDay, setAllDay] = useState(event?.allDay ?? prefill?.allDay ?? true);
  const [startTime, setStartTime] = useState(event?.startTime ?? prefill?.startTime ?? '09:00');
  const [endTime, setEndTime] = useState(event?.endTime ?? prefill?.endTime ?? '10:00');
  const [location, setLocation] = useState(event?.location ?? prefill?.location ?? '');
  const [reminder, setReminder] = useState<EventReminder>(event?.reminder ?? 'DAY_1');
  const [notes, setNotes] = useState(event?.notes ?? prefill?.notes ?? '');
  const [checklist] = useState<EventChecklistItem[]>(() =>
    event?.checklist ??
    (prefill?.checklist ?? []).map((itemTitle) => ({
      id: createPreviewId('chk'),
      title: itemTitle,
      done: false,
    })),
  );
  const [errors, setErrors] = useState<FormErrors>({});

  /** Validate and construct the event, or return null after setting inline errors. */
  const buildValidatedEvent = (): CalendarEvent | null => {
    const nextErrors: FormErrors = {};
    const trimmedTitle = title.trim();

    if (!trimmedTitle) nextErrors.title = 'Nhập tên sự kiện.';
    if (!isValidDateKey(startDate)) {
      nextErrors.dates = 'Chọn ngày bắt đầu hợp lệ.';
    } else if (!isValidDateKey(endDate)) {
      nextErrors.dates = 'Chọn ngày kết thúc hợp lệ.';
    } else if (endDate < startDate) {
      nextErrors.dates = 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.';
    }

    if (!allDay) {
      if (!isValidTime(startTime) || !isValidTime(endTime)) {
        nextErrors.times = 'Chọn giờ bắt đầu và kết thúc hợp lệ.';
      } else if (startDate === endDate && endTime < startTime) {
        nextErrors.times = 'Giờ kết thúc phải sau hoặc bằng giờ bắt đầu.';
      }
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return null;

    return {
      id: event?.id ?? createPreviewId('ev'),
      title: trimmedTitle,
      ...(description.trim() ? { description: description.trim() } : {}),
      category,
      startDate,
      endDate,
      startTime: allDay ? '00:00' : startTime,
      endTime: allDay ? '23:59' : endTime,
      allDay,
      ...(location.trim() ? { location: location.trim() } : {}),
      status,
      reminder,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      costLines: event?.costLines ?? [],
      checklist,
      schedule: event?.schedule ?? [],
      createdAt: event?.createdAt ?? new Date().toISOString(),
    };
  };

  const handleSubmit = (submitEvent: FormEvent<HTMLFormElement>) => {
    submitEvent.preventDefault();
    const next = buildValidatedEvent();
    if (!next) return;
    onSubmit(next);
  };

  const handleSaveAndOpen = () => {
    const next = buildValidatedEvent();
    if (!next) return;
    (onSubmitAndOpen ?? onSubmit)(next);
  };

  return (
    <Modal
      title={event ? 'Sửa sự kiện' : 'Thêm sự kiện'}
      description="Sự kiện chỉ là kế hoạch — chi phí dự kiến không trừ vào số dư cho tới khi bạn ghi chi thực tế."
      onClose={onClose}
      size="lg"
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="event-title">
            Tên sự kiện{' '}
            <span aria-hidden="true" className="text-danger">
              *
            </span>
          </Label>
          <Input
            id="event-title"
            value={title}
            onChange={(changeEvent) => {
              setTitle(changeEvent.target.value);
            }}
            placeholder="Ví dụ: Du lịch Đà Lạt"
            autoFocus
            aria-required="true"
            aria-invalid={errors.title ? true : undefined}
            aria-describedby={errors.title ? 'event-title-error' : undefined}
          />
          <FieldError id="event-title-error" message={errors.title} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="event-category">Danh mục</Label>
            <Select
              id="event-category"
              value={category}
              onChange={(changeEvent) => {
                setCategory(changeEvent.target.value as EventCategory);
              }}
            >
              {EVENT_CATEGORY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="event-status">Trạng thái</Label>
            <Select
              id="event-status"
              value={status}
              onChange={(changeEvent) => {
                setStatus(changeEvent.target.value as EventStatus);
              }}
            >
              {EVENT_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="event-start-date">Ngày bắt đầu</Label>
            <Input
              id="event-start-date"
              type="date"
              value={startDate}
              onChange={(changeEvent) => {
                setStartDate(changeEvent.target.value);
              }}
              aria-invalid={errors.dates ? true : undefined}
              aria-describedby={errors.dates ? 'event-dates-error' : undefined}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="event-end-date">Ngày kết thúc</Label>
            <Input
              id="event-end-date"
              type="date"
              value={endDate}
              onChange={(changeEvent) => {
                setEndDate(changeEvent.target.value);
              }}
              aria-invalid={errors.dates ? true : undefined}
              aria-describedby={errors.dates ? 'event-dates-error' : undefined}
            />
          </div>
        </div>
        <FieldError id="event-dates-error" message={errors.dates} />

        <div className="rounded-inner border border-border bg-surface-subtle p-3">
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-navy-950">
            <input
              type="checkbox"
              checked={allDay}
              onChange={(changeEvent) => {
                setAllDay(changeEvent.target.checked);
              }}
              className="size-4 accent-[var(--blue-500)]"
            />
            Cả ngày
          </label>
          {!allDay ? (
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="event-start-time">Giờ bắt đầu</Label>
                <Input
                  id="event-start-time"
                  type="time"
                  value={startTime}
                  onChange={(changeEvent) => {
                    setStartTime(changeEvent.target.value);
                  }}
                  aria-invalid={errors.times ? true : undefined}
                  aria-describedby={errors.times ? 'event-times-error' : undefined}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="event-end-time">Giờ kết thúc</Label>
                <Input
                  id="event-end-time"
                  type="time"
                  value={endTime}
                  onChange={(changeEvent) => {
                    setEndTime(changeEvent.target.value);
                  }}
                  aria-invalid={errors.times ? true : undefined}
                  aria-describedby={errors.times ? 'event-times-error' : undefined}
                />
              </div>
              <div className="sm:col-span-2">
                <FieldError id="event-times-error" message={errors.times} />
              </div>
            </div>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="event-location">Địa điểm</Label>
            <Input
              id="event-location"
              value={location}
              onChange={(changeEvent) => {
                setLocation(changeEvent.target.value);
              }}
              placeholder="Ví dụ: Đà Lạt"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="event-reminder">Nhắc trước</Label>
            <Select
              id="event-reminder"
              value={reminder}
              onChange={(changeEvent) => {
                setReminder(changeEvent.target.value as EventReminder);
              }}
            >
              {EVENT_REMINDER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="event-description">Mô tả</Label>
          <textarea
            id="event-description"
            value={description}
            onChange={(changeEvent) => {
              setDescription(changeEvent.target.value);
            }}
            rows={2}
            placeholder="Mục đích hoặc ghi chú ngắn cho sự kiện"
            className={TEXTAREA_CLASS}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="event-notes">Ghi chú</Label>
          <textarea
            id="event-notes"
            value={notes}
            onChange={(changeEvent) => {
              setNotes(changeEvent.target.value);
            }}
            rows={2}
            placeholder="Những việc cần nhớ trước ngày diễn ra"
            className={TEXTAREA_CLASS}
          />
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          {onSubmitAndOpen ? (
            <Button type="button" variant="secondary" onClick={handleSaveAndOpen}>
              <ArrowUpRight className="size-4" aria-hidden="true" />
              Lưu &amp; mở chi tiết
            </Button>
          ) : null}
          <Button type="submit" className="sm:min-w-[140px]">
            <Save className="size-4" aria-hidden="true" />
            Lưu sự kiện
          </Button>
        </div>
      </form>
    </Modal>
  );
}
