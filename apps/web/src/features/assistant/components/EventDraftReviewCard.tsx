import { tr } from '@/lib/i18n';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  DEFAULT_TIMEZONE,
  type AgentEventDraftDto,
  type ConfirmEventDraftResponse,
} from '@finmate/contracts';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/features/auth/auth-context';
import { formatDateRangeVi } from '@/features/calendar/date-utils';
import { invalidateEventViews, REMINDER_MINUTE_OPTIONS } from '@/features/calendar/holidays-api';
import { EVENT_CATEGORY_OPTIONS, type EventCategory } from '@/features/calendar/types';
import { ApiError } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import {
  describeDraftWhen,
  DRAFT_TEXTAREA_CLASS,
  draftToForm,
  formToPatch,
  validateDraftForm,
  type DraftFormValues,
} from '../event-draft-form';
import {
  confirmEventDraft,
  discardEventDraft,
  EVENT_DRAFT_STATUS_LABELS,
  EVENT_DRAFTS_KEY,
  eventDraftWarningText,
  fetchEventDraft,
  updateEventDraft,
} from '../event-drafts-api';

interface Banner {
  tone: 'info' | 'warning' | 'danger';
  text: string;
  eventId?: string;
}

interface EventDraftReviewCardProps {
  draft: AgentEventDraftDto;
  /** Receives the server's latest copy (after confirm or a conflict refresh). */
  onDraftChange: (draft: AgentEventDraftDto) => void;
  onConfirmed?: (result: ConfirmEventDraftResponse) => void;
  onDiscarded: () => void;
}

/**
 * `EventDraftReviewCard` (docs/DESIGN_SYSTEM.md §9.14): edits a PENDING draft
 * and creates exactly one new event only when the user confirms. Never offers
 * actions on existing events. Mount with `key={draft.id}`.
 */
export function EventDraftReviewCard({
  draft,
  onDraftChange,
  onConfirmed,
  onDiscarded,
}: EventDraftReviewCardProps) {
  const { user } = useAuth();
  const timeZone = user?.timezone ?? DEFAULT_TIMEZONE;
  const queryClient = useQueryClient();
  const id = useId();
  const [initial] = useState(() => draftToForm(draft, timeZone));
  const [values, setValues] = useState(initial);
  const [busy, setBusy] = useState<'confirm' | 'discard' | null>(null);
  const [askDiscard, setAskDiscard] = useState(false);
  const [banner, setBanner] = useState<Banner | null>(null);

  const bannerView = banner ? (
    <AlertBanner tone={banner.tone} role="alert">
      {banner.text}
      {banner.eventId ? (
        <>
          {' '}
          <Link to={`/events/${banner.eventId}`} className="font-semibold underline">
            {tr('Xem sự kiện')}
          </Link>
        </>
      ) : null}
    </AlertBanner>
  ) : null;

  if (draft.status !== 'PENDING') {
    return (
      <section aria-label={tr('Bản nháp sự kiện')} className="space-y-3">
        {bannerView}
        {draft.status === 'CONFIRMED' ? (
          <AlertBanner tone="success" title={tr('Đã tạo sự kiện')}>
            {draft.title} · {describeDraftWhen(draft, timeZone)}
            {draft.createdEventId ? (
              <>
                {' '}
                <Link to={`/events/${draft.createdEventId}`} className="font-semibold underline">
                  {tr('Xem sự kiện')}
                </Link>
              </>
            ) : null}
          </AlertBanner>
        ) : (
          <AlertBanner tone="info" title={EVENT_DRAFT_STATUS_LABELS[draft.status]}>
            {tr('Không có sự kiện nào được tạo từ bản nháp này.')}
          </AlertBanner>
        )}
      </section>
    );
  }

  const errors = validateDraftForm(values, timeZone);
  const invalid = Object.keys(errors).length > 0;
  const isHoliday = draft.holidayKey !== null;
  const warningYear = draft.holiday?.year ?? (Number(values.startDate.slice(0, 4)) || null);
  const set = <K extends keyof DraftFormValues>(field: K, value: DraftFormValues[K]) =>
    setValues((current) => ({ ...current, [field]: value }));

  const handleError = (error: unknown, fallback: string) => {
    const code = error instanceof ApiError ? error.code : null;
    if (code === 'EVENT_DRAFT_NOT_PENDING') {
      setBanner({
        tone: 'warning',
        text: tr('Bản nháp này không còn hiệu lực. Danh sách đã được làm mới.'),
      });
      void queryClient.invalidateQueries({ queryKey: EVENT_DRAFTS_KEY });
      fetchEventDraft(draft.id).then(onDraftChange, () => undefined);
    } else if (code === 'HOLIDAY_ALREADY_ADDED') {
      const eventId = error instanceof ApiError ? error.details?.eventId : undefined;
      setBanner({
        tone: 'info',
        text: tr('Ngày lễ này đã có trong lịch của bạn.'),
        eventId: typeof eventId === 'string' ? eventId : undefined,
      });
    } else if (code === 'EVENT_DRAFT_INVALID' || code === 'VALIDATION_ERROR') {
      setBanner({
        tone: 'danger',
        text: tr('Không thể tạo sự kiện. Vui lòng kiểm tra lại thông tin.'),
      });
    } else {
      setBanner({ tone: 'danger', text: fallback });
    }
  };

  const confirm = async () => {
    if (invalid || busy) return;
    setBusy('confirm');
    setBanner(null);
    try {
      const patch = formToPatch(initial, values, timeZone);
      // Keep the card in step with the saved edits even if the confirm below fails.
      if (Object.keys(patch).length > 0) onDraftChange(await updateEventDraft(draft.id, patch));
      const result = await confirmEventDraft(draft.id);
      void queryClient.invalidateQueries({ queryKey: EVENT_DRAFTS_KEY });
      void invalidateEventViews(queryClient);
      onDraftChange(result.draft);
      onConfirmed?.(result);
    } catch (error) {
      handleError(error, tr('Không thể tạo sự kiện. Bản nháp của bạn vẫn được giữ nguyên.'));
    } finally {
      setBusy(null);
    }
  };

  const discard = async () => {
    setBusy('discard');
    setBanner(null);
    try {
      await discardEventDraft(draft.id);
      void queryClient.invalidateQueries({ queryKey: EVENT_DRAFTS_KEY });
      onDiscarded();
    } catch (error) {
      setAskDiscard(false);
      handleError(error, tr('Không thể hủy bản nháp. Vui lòng thử lại.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    // No border of its own: it always sits inside a card (/assistant) or a dialog (/calendar).
    <section aria-label={tr('Bản nháp sự kiện')} className="space-y-3">
      <AlertBanner tone="warning">
        {tr('Bản nháp: chưa lưu vào lịch. Kiểm tra và xác nhận để tạo sự kiện.')}
      </AlertBanner>

      <div className="flex items-start gap-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-navy-950">{tr('Bản nháp sự kiện')}</p>
          <p className="line-clamp-2 text-[12.5px] leading-5 text-text-secondary">“{draft.text}”</p>
        </div>
        <span
          className={cn(
            'shrink-0 rounded-control px-2 py-0.5 text-[11px] font-semibold',
            draft.needsReview
              ? 'bg-warning-bg text-warning-text'
              : 'bg-success-bg text-success-text',
          )}
        >
          {draft.needsReview ? tr('Cần kiểm tra') : tr('Chắc chắn')}
        </span>
      </div>

      {isHoliday ? (
        <AlertBanner tone="info" title={tr('Theo danh mục ngày lễ Việt Nam')}>
          {draft.holiday
            ? `${draft.holiday.name} · ${formatDateRangeVi(draft.holiday.startDate, draft.holiday.endDate)}`
            : null}
        </AlertBanner>
      ) : null}

      {draft.warnings.map((warning) => (
        <AlertBanner key={warning} tone="warning">
          {eventDraftWarningText(warning, warningYear, draft.allDay)}
        </AlertBanner>
      ))}

      <div className="grid gap-3 sm:grid-cols-2">
        <FormField
          id={`${id}-title`}
          label={tr('Tiêu đề')}
          hint={tr('Tên hiện trên Lịch và trong thông báo nhắc.')}
          error={errors.title}
          className="sm:col-span-2"
        >
          {(props) => (
            <Input
              {...props}
              value={values.title}
              maxLength={120}
              placeholder={tr('Ví dụ: Sinh nhật mẹ')}
              onChange={(event) => set('title', event.target.value)}
            />
          )}
        </FormField>
        <FormField
          id={`${id}-category`}
          label={tr('Danh mục')}
          hint={tr('Dùng để tô màu và lọc sự kiện trên Lịch.')}
        >
          {(props) => (
            <Select
              {...props}
              value={values.category}
              onChange={(event) => set('category', event.target.value as EventCategory)}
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
          id={`${id}-reminder`}
          label={tr('Nhắc trước')}
          hint={tr('FinMate gửi thông báo nhắc trước giờ bắt đầu đúng khoảng này.')}
        >
          {(props) => (
            <Select
              {...props}
              value={values.reminder}
              onChange={(event) => set('reminder', event.target.value)}
            >
              {REMINDER_MINUTE_OPTIONS.map((option) => (
                <option key={option.label} value={option.value === null ? '' : option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          )}
        </FormField>
        <label className="flex min-h-11 items-center gap-2 text-[13px] font-medium text-navy-950 sm:col-span-2">
          <input
            type="checkbox"
            checked={values.allDay}
            disabled={isHoliday}
            onChange={(event) =>
              setValues((current) => ({
                ...current,
                allDay: event.target.checked,
                startTime: current.startTime || '09:00',
                endTime: current.endTime || '10:00',
              }))
            }
            className="size-4 accent-primary"
          />
          {tr('Cả ngày')}
        </label>
        <FormField
          id={`${id}-startDate`}
          label={tr('Ngày bắt đầu')}
          // Exact helper from docs/DESIGN_SYSTEM.md §9.14; also says why the dates are locked.
          hint={
            isHoliday
              ? tr('Ngày lễ được lấy từ danh mục ngày lễ Việt Nam, không do AI tính.')
              : undefined
          }
          error={errors.startDate}
        >
          {(props) => (
            <Input
              {...props}
              type="date"
              value={values.startDate}
              disabled={isHoliday}
              onChange={(event) => set('startDate', event.target.value)}
            />
          )}
        </FormField>
        <FormField id={`${id}-endDate`} label={tr('Ngày kết thúc')} error={errors.endDate}>
          {(props) => (
            <Input
              {...props}
              type="date"
              value={values.endDate}
              disabled={isHoliday}
              onChange={(event) => set('endDate', event.target.value)}
            />
          )}
        </FormField>
        {values.allDay ? null : (
          <>
            <FormField id={`${id}-startTime`} label={tr('Giờ bắt đầu')} error={errors.startTime}>
              {(props) => (
                <Input
                  {...props}
                  type="time"
                  value={values.startTime}
                  onChange={(event) => set('startTime', event.target.value)}
                />
              )}
            </FormField>
            <FormField id={`${id}-endTime`} label={tr('Giờ kết thúc')} error={errors.endTime}>
              {(props) => (
                <Input
                  {...props}
                  type="time"
                  value={values.endTime}
                  onChange={(event) => set('endTime', event.target.value)}
                />
              )}
            </FormField>
          </>
        )}
        <FormField
          id={`${id}-location`}
          label={tr('Địa điểm')}
          hint={tr('Không bắt buộc.')}
          className="sm:col-span-2"
        >
          {(props) => (
            <Input
              {...props}
              value={values.location}
              maxLength={120}
              placeholder={tr('Ví dụ: Nhà hàng Sen, Hà Nội')}
              onChange={(event) => set('location', event.target.value)}
            />
          )}
        </FormField>
        <FormField
          id={`${id}-notes`}
          label={tr('Ghi chú')}
          hint={tr('Không bắt buộc; hiện ở trang chi tiết sự kiện.')}
          className="sm:col-span-2"
        >
          {(props) => (
            <textarea
              {...props}
              rows={2}
              maxLength={2000}
              value={values.notes}
              placeholder={tr('Ví dụ: Đặt bánh kem trước 2 ngày')}
              onChange={(event) => set('notes', event.target.value)}
              className={DRAFT_TEXTAREA_CLASS}
            />
          )}
        </FormField>
      </div>

      {bannerView}

      {askDiscard ? (
        <div
          role="alertdialog"
          aria-labelledby={`${id}-discard-title`}
          aria-describedby={`${id}-discard-body`}
          className="rounded-inner border border-danger/25 bg-danger-bg p-3"
        >
          <p id={`${id}-discard-title`} className="text-[13px] font-semibold text-danger-text">
            {tr('Hủy bản nháp sự kiện?')}
          </p>
          <p id={`${id}-discard-body`} className="mt-0.5 text-[12px] text-danger-text">
            {tr(
              'Bản nháp sự kiện sẽ không được lưu vào lịch và được đánh dấu Đã hủy trong lịch sử.',
            )}
          </p>
          <div className="mt-2.5 flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busy !== null}
              onClick={() => setAskDiscard(false)}
            >
              {tr('Giữ bản nháp')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={busy !== null}
              onClick={() => void discard()}
            >
              {busy === 'discard' ? tr('Đang hủy…') : tr('Hủy bản nháp')}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2 border-t border-border pt-3">
          {invalid ? (
            <p className="text-[11.5px] text-text-secondary">
              {tr('Hoàn tất các trường được đánh dấu để tiếp tục')}
            </p>
          ) : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="secondary"
              disabled={busy !== null}
              onClick={() => setAskDiscard(true)}
            >
              {tr('Hủy bản nháp')}
            </Button>
            <Button
              type="button"
              disabled={invalid || busy !== null}
              onClick={() => void confirm()}
            >
              {busy === 'confirm' ? tr('Đang tạo sự kiện…') : tr('Xác nhận tạo sự kiện')}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
