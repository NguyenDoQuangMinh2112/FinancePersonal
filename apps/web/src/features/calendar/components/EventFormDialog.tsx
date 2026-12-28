import { tr } from '@/lib/i18n';
import { useState, type FormEvent } from 'react';
import { ArrowUpRight, Save } from 'lucide-react';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { FieldMessage, FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Modal } from '@/features/goals/components/Modal';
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
  'w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-text-primary transition-colors duration-150 placeholder:text-text-tertiary focus-visible:border-primary disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-text-disabled';

/** Joins aria-describedby ids, e.g. a field hint plus an error shared by two fields. */
function describedBy(...ids: Array<string | false | undefined>): string | undefined {
  return ids.filter(Boolean).join(' ') || undefined;
}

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
  const [startDate, setStartDate] = useState(
    event?.startDate ?? prefill?.startDate ?? fallbackDate,
  );
  const [endDate, setEndDate] = useState(
    event?.endDate ?? prefill?.endDate ?? prefill?.startDate ?? fallbackDate,
  );
  const [allDay, setAllDay] = useState(event?.allDay ?? prefill?.allDay ?? true);
  const [startTime, setStartTime] = useState(event?.startTime ?? prefill?.startTime ?? '09:00');
  const [endTime, setEndTime] = useState(event?.endTime ?? prefill?.endTime ?? '10:00');
  const [location, setLocation] = useState(event?.location ?? prefill?.location ?? '');
  const [reminder, setReminder] = useState<EventReminder>(event?.reminder ?? 'DAY_1');
  const [notes, setNotes] = useState(event?.notes ?? prefill?.notes ?? '');
  const [checklist] = useState<EventChecklistItem[]>(
    () =>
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

    if (!trimmedTitle) nextErrors.title = tr('Nhập tên sự kiện.');
    if (!isValidDateKey(startDate)) {
      nextErrors.dates = tr('Chọn ngày bắt đầu hợp lệ.');
    } else if (!isValidDateKey(endDate)) {
      nextErrors.dates = tr('Chọn ngày kết thúc hợp lệ.');
    } else if (endDate < startDate) {
      nextErrors.dates = tr('Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.');
    }

    if (!allDay) {
      if (!isValidTime(startTime) || !isValidTime(endTime)) {
        nextErrors.times = tr('Chọn giờ bắt đầu và kết thúc hợp lệ.');
      } else if (startDate === endDate && endTime < startTime) {
        nextErrors.times = tr('Giờ kết thúc phải sau hoặc bằng giờ bắt đầu.');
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
      title={event ? tr('Sửa sự kiện') : tr('Thêm sự kiện')}
      description={tr(
        'Sự kiện chỉ là kế hoạch: chi phí dự kiến không trừ vào số dư cho tới khi bạn ghi chi thực tế.',
      )}
      onClose={onClose}
      size="lg"
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        <FormField
          id="event-title"
          label={tr('Tên sự kiện')}
          required
          hint={tr('Tên hiện trên lịch, trong “Sự kiện sắp tới” và trong lời nhắc.')}
          error={errors.title}
        >
          {(field) => (
            <Input
              {...field}
              value={title}
              onChange={(changeEvent) => {
                setTitle(changeEvent.target.value);
              }}
              placeholder={tr('Ví dụ: Du lịch Đà Lạt')}
              autoFocus
            />
          )}
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="event-category"
            label={tr('Danh mục')}
            hint={tr('Quyết định màu của sự kiện trên lịch và dùng để lọc.')}
          >
            {(field) => (
              <Select
                {...field}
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
            )}
          </FormField>
          <FormField
            id="event-status"
            label={tr('Trạng thái')}
            hint={tr(
              'Sự kiện đã hoàn thành hoặc đã huỷ không còn được nhắc và không cộng vào “Chi phí dự kiến” của lịch.',
            )}
          >
            {(field) => (
              <Select
                {...field}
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
            )}
          </FormField>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="event-start-date"
            label={tr('Ngày bắt đầu')}
            hint={tr('Lời nhắc được tính ngược từ lúc sự kiện bắt đầu.')}
          >
            {(field) => (
              <Input
                {...field}
                type="date"
                value={startDate}
                onChange={(changeEvent) => {
                  setStartDate(changeEvent.target.value);
                }}
                aria-invalid={errors.dates ? true : undefined}
                aria-describedby={describedBy(
                  field['aria-describedby'],
                  errors.dates && 'event-dates-error',
                )}
              />
            )}
          </FormField>
          <FormField
            id="event-end-date"
            label={tr('Ngày kết thúc')}
            hint={tr('Sự kiện nhiều ngày hiện trên mọi ngày trong khoảng này.')}
          >
            {(field) => (
              <Input
                {...field}
                type="date"
                value={endDate}
                onChange={(changeEvent) => {
                  setEndDate(changeEvent.target.value);
                }}
                aria-invalid={errors.dates ? true : undefined}
                aria-describedby={describedBy(
                  field['aria-describedby'],
                  errors.dates && 'event-dates-error',
                )}
              />
            )}
          </FormField>
        </div>
        <FieldMessage id="event-dates-error" message={errors.dates} />

        <div className="rounded-inner border border-border bg-surface-subtle p-3">
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-navy-950">
            <input
              type="checkbox"
              checked={allDay}
              onChange={(changeEvent) => {
                setAllDay(changeEvent.target.checked);
              }}
              aria-describedby="event-all-day-hint"
              className="size-4 accent-primary"
            />
            {tr('Cả ngày')}
          </label>
          <p id="event-all-day-hint" className="mt-1 text-xs leading-[18px] text-text-secondary">
            {tr('Sự kiện cả ngày tính từ 0:00. Bỏ chọn để đặt giờ bắt đầu và kết thúc.')}
          </p>
          {!allDay ? (
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="event-start-time">{tr('Giờ bắt đầu')}</Label>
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
                <Label htmlFor="event-end-time">{tr('Giờ kết thúc')}</Label>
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
                <FieldMessage id="event-times-error" message={errors.times} />
              </div>
            </div>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="event-location"
            label={tr('Địa điểm')}
            hint={tr('Không bắt buộc. Hiện cạnh sự kiện trong danh sách và trang chi tiết.')}
          >
            {(field) => (
              <Input
                {...field}
                value={location}
                onChange={(changeEvent) => {
                  setLocation(changeEvent.target.value);
                }}
                placeholder={tr('Ví dụ: Đà Lạt')}
              />
            )}
          </FormField>
          <FormField
            id="event-reminder"
            label={tr('Nhắc trước')}
            hint={tr('FinMate gửi thông báo “Sự kiện sắp tới” vào thời điểm này.')}
            info={tr(
              'Lời nhắc hiện ở chuông thông báo và qua các kênh bạn bật trong Cài đặt. Sự kiện cả ngày tính từ 0:00, nên “Trước 1 ngày” nhắc vào khoảng 0:00 hôm trước. Sự kiện đã hoàn thành hoặc đã huỷ không được nhắc.',
            )}
          >
            {(field) => (
              <Select
                {...field}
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
            )}
          </FormField>
        </div>

        <FormField
          id="event-description"
          label={tr('Mô tả')}
          hint={tr('Không bắt buộc. Hiện dưới tên sự kiện ở trang chi tiết.')}
        >
          {(field) => (
            <textarea
              {...field}
              value={description}
              onChange={(changeEvent) => {
                setDescription(changeEvent.target.value);
              }}
              rows={2}
              placeholder={tr('Ví dụ: Chuyến đi 3 ngày 2 đêm cùng gia đình')}
              className={TEXTAREA_CLASS}
            />
          )}
        </FormField>

        <FormField
          id="event-notes"
          label={tr('Ghi chú')}
          hint={tr('Không bắt buộc. Hiện ở mục “Ghi chú” của trang chi tiết.')}
        >
          {(field) => (
            <textarea
              {...field}
              value={notes}
              onChange={(changeEvent) => {
                setNotes(changeEvent.target.value);
              }}
              rows={2}
              placeholder={tr('Ví dụ: Mang áo ấm, sạc dự phòng')}
              className={TEXTAREA_CLASS}
            />
          )}
        </FormField>

        {event ? null : (
          <AlertBanner tone="info" title={tr('Sau khi lưu')}>
            {tr(
              'Sự kiện hiện trên lịch. Mở trang chi tiết của sự kiện để thêm chi phí dự kiến, checklist và lịch trình.',
            )}
          </AlertBanner>
        )}

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            {tr('Huỷ')}
          </Button>
          {onSubmitAndOpen ? (
            <Button type="button" variant="secondary" onClick={handleSaveAndOpen}>
              <ArrowUpRight className="size-4" aria-hidden="true" />
              {tr('Lưu & mở chi tiết')}
            </Button>
          ) : null}
          <Button type="submit" className="sm:min-w-[140px]">
            <Save className="size-4" aria-hidden="true" />
            {tr('Lưu sự kiện')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
