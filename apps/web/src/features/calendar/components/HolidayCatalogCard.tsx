import { tr } from '@/lib/i18n';
import { useId, useState } from 'react';
import { Flag, X } from 'lucide-react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  HOLIDAY_DEFAULT_REMINDER_MINUTES,
  type HolidayDto,
  type HolidayImportInput,
} from '@finmate/contracts';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { ApiError, getApiErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { formatDayMonthVi, weekdayShortVi } from '../date-utils';
import {
  fetchHolidayCatalog,
  holidayCatalogKey,
  importHolidays,
  invalidateEventViews,
  REMINDER_MINUTE_OPTIONS,
  reminderToValue,
  valueToReminder,
} from '../holidays-api';

const DISMISS_STORAGE_KEY = 'finmate:holiday-card-dismissed';

const GROUPS = [
  { kind: 'PUBLIC_HOLIDAY', label: tr('Ngày lễ chính thức'), helper: null },
  {
    kind: 'TRADITIONAL_OBSERVANCE',
    label: tr('Ngày lễ truyền thống'),
    helper: tr('Không phải ngày nghỉ chính thức'),
  },
] as const;

interface Feedback {
  tone: 'info' | 'danger';
  message: string;
  eventId?: string | null;
}

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISS_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeDismissed(dismissed: boolean) {
  try {
    if (dismissed) window.localStorage.setItem(DISMISS_STORAGE_KEY, '1');
    else window.localStorage.removeItem(DISMISS_STORAGE_KEY);
  } catch {
    // UI-only preference: the card still toggles for this visit.
  }
}

/** Label for the catalog's own lunar/solar date, never computed here. */
function holidayNote(holiday: HolidayDto): string {
  const lunar = holiday.lunarDate;
  if (!lunar) {
    const [, month, day] = holiday.startDate.split('-').map(Number);
    return tr('Ngày {0}/{1}', day, month);
  }
  const day = lunar.day <= 10 ? tr('Mùng {0}', lunar.day) : String(lunar.day);
  const month =
    lunar.month === 1 ? tr('Giêng') : lunar.month === 12 ? tr('Chạp') : String(lunar.month);
  return tr('{0} tháng {1}{2} âm lịch', day, month, lunar.isLeapMonth ? tr(' nhuận') : '');
}

const dayLabel = (key: string) => `${weekdayShortVi(key)}, ${formatDayMonthVi(key)}`;

function holidayWhen(holiday: HolidayDto): string {
  return holiday.startDate === holiday.endDate
    ? dayLabel(holiday.startDate)
    : `${dayLabel(holiday.startDate)} – ${dayLabel(holiday.endDate)}`;
}

interface HolidayCatalogCardProps {
  year: number;
  notify: (message: string) => void;
}

/**
 * D20 “Ngày lễ Việt Nam” card for the visible year, backed by the deterministic
 * catalog (`GET /calendar/holidays`). Checking rows only selects them; events
 * are created solely by the import buttons, and re-imports are skipped server-side.
 */
export function HolidayCatalogCard({ year, notify }: HolidayCatalogCardProps) {
  const idPrefix = useId();
  const queryClient = useQueryClient();
  const [dismissed, setDismissed] = useState(readDismissed);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [reminder, setReminder] = useState(reminderToValue(HOLIDAY_DEFAULT_REMINDER_MINUTES));
  const [busy, setBusy] = useState<'selected' | 'all' | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const catalog = useQuery({
    queryKey: holidayCatalogKey(year),
    queryFn: () => fetchHolidayCatalog(year),
    enabled: !dismissed,
    retry: false,
  });

  const setCardDismissed = (value: boolean) => {
    writeDismissed(value);
    setDismissed(value);
  };

  if (dismissed) {
    return (
      <div>
        <Button type="button" variant="ghost" size="sm" onClick={() => setCardDismissed(false)}>
          <Flag className="size-4" aria-hidden="true" />
          {tr('Ngày lễ Việt Nam')}
        </Button>
      </div>
    );
  }

  const holidays = catalog.data?.data ?? [];
  const notAdded = holidays.filter((holiday) => !holiday.alreadyAdded);
  // Keys that became `alreadyAdded` after a refresh drop out of the selection.
  const selectedKeys = notAdded.filter((holiday) => selected.has(holiday.key)).map((h) => h.key);

  const toggle = (key: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const runImport = async (mode: 'selected' | 'all') => {
    const reminderMinutesBefore = valueToReminder(reminder);
    const body: HolidayImportInput =
      mode === 'all'
        ? { year, all: true, reminderMinutesBefore }
        : { keys: selectedKeys, reminderMinutesBefore };
    setBusy(mode);
    setFeedback(null);
    try {
      const result = await importHolidays(body);
      if (result.created.length > 0) notify(tr('Đã thêm {0} ngày lễ', result.created.length));
      if (result.skipped.length > 0) {
        setFeedback({
          tone: 'info',
          message: tr('{0} ngày lễ đã có trong lịch nên được bỏ qua.', result.skipped.length),
        });
      }
      setSelected(new Set());
    } catch (error) {
      if (error instanceof ApiError && error.code === 'HOLIDAY_ALREADY_ADDED') {
        const eventId = error.details?.eventId;
        setFeedback({
          tone: 'info',
          message: tr('Ngày lễ này đã có trong lịch của bạn.'),
          eventId: typeof eventId === 'string' ? eventId : null,
        });
      } else {
        setFeedback({ tone: 'danger', message: getApiErrorMessage(error) });
      }
    } finally {
      await invalidateEventViews(queryClient);
      setBusy(null);
    }
  };

  let content;
  if (catalog.isPending) {
    content = (
      <p className="mt-3 text-[12px] text-text-secondary">{tr('Đang tải danh mục ngày lễ…')}</p>
    );
  } else if (catalog.isError) {
    content = (
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-inner border border-dashed border-border-strong bg-surface-subtle px-3 py-2.5">
        <p className="text-[12px] text-text-secondary">
          {catalog.error instanceof ApiError && catalog.error.code === 'HOLIDAY_KEY_INVALID'
            ? tr('Không có danh mục ngày lễ cho năm này.')
            : getApiErrorMessage(catalog.error)}
        </p>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          aria-label={tr('Thử lại tải danh mục ngày lễ')}
          onClick={() => void catalog.refetch()}
        >
          {tr('Thử lại')}
        </Button>
      </div>
    );
  } else if (holidays.length === 0) {
    content = (
      <p className="mt-3 text-[12px] text-text-secondary">
        {tr('Không có danh mục ngày lễ cho năm này.')}
      </p>
    );
  } else if (notAdded.length === 0) {
    // Complete year: the header line below says it all.
    content = null;
  } else {
    content = (
      <>
        <p className="mt-2 text-[12px] leading-5 text-text-secondary">
          {tr(
            'Milo tự thêm ngày lễ trong một năm tới vào lịch. Ở đây bạn thêm lại ngày lễ đã xoá, đã qua hoặc xa hơn: đánh dấu rồi bấm “Thêm ngày lễ đã chọn”, mỗi ngày lễ thành một sự kiện cả ngày, không bị thêm trùng.',
          )}
        </p>
        <div className="mt-3 grid gap-4 lg:grid-cols-2">
          {GROUPS.map((group) => {
            const rows = holidays.filter((holiday) => holiday.kind === group.kind);
            if (rows.length === 0) return null;
            const headingId = `${idPrefix}-${group.kind}`;
            return (
              <section key={group.kind} aria-labelledby={headingId}>
                <h3 id={headingId} className="text-[13px] font-semibold text-navy-950">
                  {group.label}
                </h3>
                {group.helper ? (
                  <p className="text-[12px] leading-4 text-text-secondary">{group.helper}</p>
                ) : null}
                <ul className="mt-2 divide-y divide-border border-y border-border">
                  {rows.map((holiday) => {
                    const inputId = `${idPrefix}-${holiday.key}`;
                    return (
                      <li key={holiday.key} className="flex items-start gap-3 px-1 py-2.5">
                        <input
                          id={inputId}
                          type="checkbox"
                          checked={holiday.alreadyAdded || selected.has(holiday.key)}
                          disabled={holiday.alreadyAdded || busy !== null}
                          onChange={() => toggle(holiday.key)}
                          aria-describedby={`${inputId}-when`}
                          className="mt-1 size-4 shrink-0 accent-primary"
                        />
                        <div className="min-w-0 flex-1">
                          <label
                            htmlFor={inputId}
                            className="text-[13px] font-semibold leading-5 text-navy-950"
                          >
                            {holiday.name}
                          </label>
                          <p
                            id={`${inputId}-when`}
                            className="text-[11.5px] leading-4 text-text-secondary"
                          >
                            {holidayWhen(holiday)} · {holidayNote(holiday)}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          {holiday.isOfficialDayOff ? (
                            <span className="rounded-control bg-info-bg px-2 py-0.5 text-[11px] font-semibold text-info-text">
                              {tr('Nghỉ lễ')}
                            </span>
                          ) : null}
                          {holiday.alreadyAdded ? (
                            <span className="rounded-control bg-success-bg px-2 py-0.5 text-[11px] font-semibold text-success-text">
                              {tr('Đã thêm')}
                            </span>
                          ) : null}
                          {holiday.alreadyAdded && holiday.eventId ? (
                            <Link
                              to={`/events/${holiday.eventId}`}
                              aria-label={tr('Xem sự kiện {0}', holiday.name)}
                              className="inline-flex min-h-11 items-center text-[12px] font-semibold text-primary hover:underline lg:min-h-0"
                            >
                              {tr('Xem sự kiện')}
                            </Link>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>

        <div className="mt-4 flex flex-col gap-3 border-t border-border pt-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="sm:w-52">
            <Label htmlFor={`${idPrefix}-reminder`}>{tr('Nhắc trước')}</Label>
            <Select
              id={`${idPrefix}-reminder`}
              value={reminder}
              disabled={busy !== null}
              onChange={(event) => setReminder(event.target.value)}
              wrapperClassName="mt-1.5"
              aria-describedby={`${idPrefix}-reminder-hint`}
            >
              {REMINDER_MINUTE_OPTIONS.map((option) => (
                <option key={option.label} value={reminderToValue(option.value)}>
                  {option.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              disabled={busy !== null || selectedKeys.length === 0}
              onClick={() => void runImport('selected')}
            >
              {busy === 'selected' ? tr('Đang thêm…') : tr('Thêm ngày lễ đã chọn')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={busy !== null}
              onClick={() => void runImport('all')}
            >
              {busy === 'all' ? tr('Đang thêm…') : tr('Thêm tất cả')}
            </Button>
          </div>
        </div>
        {/* Below the row so the select stays aligned with the buttons. */}
        <p
          id={`${idPrefix}-reminder-hint`}
          className="mt-1.5 text-xs leading-[18px] text-text-secondary"
        >
          {tr(
            '“Nhắc trước” áp dụng cho các ngày lễ bạn thêm lần này; sau đó vẫn đổi được trong từng sự kiện.',
          )}
        </p>
      </>
    );
  }

  return (
    <section
      aria-labelledby={`${idPrefix}-heading`}
      className={cn(
        'rounded-card border border-border bg-card px-4 sm:px-5',
        content ? 'py-4 sm:py-5' : 'py-2',
      )}
    >
      <div className={cn('flex justify-between gap-3', content ? 'items-start' : 'items-center')}>
        <div className={cn(!content && 'sm:flex sm:items-baseline sm:gap-3')}>
          <h2
            id={`${idPrefix}-heading`}
            className="font-display text-[16px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
          >
            {tr('Ngày lễ Việt Nam')}
          </h2>
          {content ? (
            <p className="mt-0.5 text-[11.5px] leading-4 text-text-secondary">
              {tr('Danh mục ngày lễ Việt Nam · Năm {0}', year)}
            </p>
          ) : (
            <p className="text-[12px] font-medium text-success-text">
              {tr('Lịch của bạn đã có đủ ngày lễ năm {0}.', year)}
            </p>
          )}
        </div>
        <button
          type="button"
          aria-label={tr('Ẩn thẻ Ngày lễ Việt Nam')}
          onClick={() => setCardDismissed(true)}
          className="flex size-11 shrink-0 items-center justify-center rounded-control text-text-secondary transition-colors hover:bg-surface-hover hover:text-navy-950 lg:size-10"
        >
          <X className="size-[18px]" aria-hidden="true" />
        </button>
      </div>

      {content}

      {feedback ? (
        <AlertBanner tone={feedback.tone} role="alert" className="mt-3">
          {feedback.message}
          {feedback.eventId ? (
            <>
              {' '}
              <Link
                to={`/events/${feedback.eventId}`}
                className="font-semibold underline underline-offset-2"
              >
                {tr('Xem sự kiện')}
              </Link>
            </>
          ) : null}
        </AlertBanner>
      ) : null}
    </section>
  );
}
