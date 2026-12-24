import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarCheck,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Plus,
  Sparkles,
  Target,
} from 'lucide-react';
import type { HolidayPlanResponse, HolidaySuggestionItemDto } from '@finmate/contracts';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { AppShell } from '@/components/layout/AppShell';
import { DataLoadState } from '@/components/layout/DataLoadState';
import { MiloLoader } from '@/components/milo/MiloLoader';
import { MILO_ALT_TEXT, MILO_IMAGES } from '@/components/milo/milo-images';
import { Button } from '@/components/ui/button';
import { PageGuide } from '@/components/ui/page-guide';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/features/auth/auth-context';
import { shellData } from '@/features/dashboard/shell-data';
import { formatVnd } from '@/features/dashboard/format';
import { SummaryTile } from '@/features/goals/components/SummaryTile';
import { Toast } from '@/features/goals/components/Toast';
import { getApiErrorMessage } from '@/lib/api-client';
import { intentPrefetch } from '@/lib/lazy-component';
import { createPreviewId } from '@/lib/preview-id';
import { cn } from '@/lib/utils';
import { moneyStringToNumber } from './calendar-api';
import { EventDraftDialog } from './components/EventDraftDialog';
import { LazyEventFormDialog, preloadEventFormDialog } from './components/EventFormDialog.lazy';
import { HolidayCatalogCard } from './components/HolidayCatalogCard';
import {
  addDays,
  buildMonthGrid,
  buildWeekDays,
  eventsOnDate,
  formatDateVi,
  formatDaysUntil,
  formatEventWhen,
  formatLongDayVi,
  formatMonthTitle,
  formatWeekTitle,
  isSameMonth,
  isValidDateKey,
  monthKeyFromDate,
  parseDateKey,
  parseMonthKey,
  shiftMonth,
  todayDateKey,
  weekdayShortVi,
} from './date-utils';
import { EVENT_PALETTES, eventStatusChip } from './event-styles';
import {
  CALENDAR_VIEW_OPTIONS,
  EVENT_CATEGORY_LABELS,
  EVENT_CATEGORY_OPTIONS,
  EVENT_STATUS_LABELS,
  EVENT_STATUS_OPTIONS,
  PREVIEW_CALENDAR_MONTH,
  type CalendarEvent,
  type CalendarView,
  type EventCategory,
  type EventFormPrefill,
  type EventStatus,
} from './types';
import { useCalendar } from './useCalendar';
import { useUpcomingHolidays } from './useHolidays';

interface ToastState {
  id: number;
  message: string;
}

type HolidayPlanState =
  | { status: 'loading'; holiday: HolidaySuggestionItemDto }
  | { status: 'ready'; holiday: HolidaySuggestionItemDto; plan: HolidayPlanResponse }
  | { status: 'error'; holiday: HolidaySuggestionItemDto; error: string };

interface DialogState {
  event: CalendarEvent | null;
  date?: string;
  prefill?: EventFormPrefill;
  /** Set when the event was created from a holiday suggestion (hides it after save). */
  holidayKey?: string;
}

function formatHolidayCountdown(daysUntil: number): string {
  if (daysUntil <= 0) return 'Hôm nay';
  if (daysUntil === 1) return 'Ngày mai';
  return `Còn ${daysUntil} ngày`;
}

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;

const prefetchEventDialog = intentPrefetch(preloadEventFormDialog);

function compareEvents(a: CalendarEvent, b: CalendarEvent): number {
  return (
    a.startDate.localeCompare(b.startDate) ||
    Number(b.allDay) - Number(a.allDay) ||
    a.startTime.localeCompare(b.startTime) ||
    a.title.localeCompare(b.title)
  );
}

function eventChipClass(event: CalendarEvent): string {
  const palette = EVENT_PALETTES[event.category];
  if (event.status === 'CANCELLED')
    return 'border-border bg-surface-track text-text-tertiary line-through';
  if (event.status === 'COMPLETED') return 'border-border bg-surface-subtle text-text-secondary';
  return palette.chip;
}

/**
 * `/calendar` — Life Planner & Calendar preview: month/week/day/agenda views,
 * category & status filters, quick create on any day and links to event detail.
 */
export function CalendarPage() {
  const { user } = useAuth();
  const { data, save, isLoading, loadError, retry } = useCalendar();
  const {
    holidays,
    isLoading: holidaysLoading,
    error: holidaysError,
    retry: retryHolidays,
    refetch: refetchHolidays,
    planHoliday,
  } = useUpcomingHolidays();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  const rawView = searchParams.get('view');
  const view: CalendarView = CALENDAR_VIEW_OPTIONS.some((option) => option.value === rawView)
    ? (rawView as CalendarView)
    : 'month';
  const monthParts = parseMonthKey(searchParams.get('month')) ??
    parseMonthKey(PREVIEW_CALENDAR_MONTH) ?? {
      year: 2027,
      month: 3,
    };
  const monthKey = `${monthParts.year}-${String(monthParts.month).padStart(2, '0')}`;
  const defaultFocus =
    monthKey === PREVIEW_CALENDAR_MONTH ? `${PREVIEW_CALENDAR_MONTH}-20` : `${monthKey}-01`;
  const rawDate = searchParams.get('date');
  const focusDate = rawDate && isValidDateKey(rawDate) ? rawDate : defaultFocus;

  const today = todayDateKey();
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | EventCategory>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | EventStatus>('ALL');
  const [dialog, setDialog] = useState<DialogState | null>(null);
  // `?new=1` (header quick-add) opens the create dialog; an effect below strips the flag.
  const wantsNew = searchParams.get('new') === '1';
  if (wantsNew && dialog === null) setDialog({ event: null });
  const [draftDialogOpen, setDraftDialogOpen] = useState(false);
  const [planState, setPlanState] = useState<HolidayPlanState | null>(null);
  const [hiddenHolidayKeys, setHiddenHolidayKeys] = useState<Set<string>>(() => new Set());
  const planRequestRef = useRef(0);
  const flashToast = (location.state as { flashToast?: string } | null)?.flashToast;
  const [toast, setToast] = useState<ToastState | null>(() =>
    flashToast ? { id: 1, message: flashToast } : null,
  );

  useEffect(() => {
    document.title = 'Lịch & Sự kiện · FinMate';
  }, []);

  useEffect(() => {
    if (!wantsNew) return;
    const next = new URLSearchParams(searchParams);
    next.delete('new');
    setSearchParams(next, { replace: true });
  }, [wantsNew, searchParams, setSearchParams]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!flashToast) return;
    navigate(
      { pathname: location.pathname, search: location.search },
      { replace: true, state: null },
    );
  }, [flashToast, location.pathname, location.search, navigate]);

  const notify = (message: string) => {
    setToast((current) => ({ id: (current?.id ?? 0) + 1, message }));
  };

  const updateParams = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(updates)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    setSearchParams(next, { replace: true });
  };

  const filteredEvents = useMemo(
    () =>
      data.events.filter((event) => {
        if (categoryFilter !== 'ALL' && event.category !== categoryFilter) return false;
        if (statusFilter !== 'ALL' && event.status !== statusFilter) return false;
        return true;
      }),
    [data.events, categoryFilter, statusFilter],
  );

  const filtersActive = categoryFilter !== 'ALL' || statusFilter !== 'ALL';

  const resetFilters = () => {
    setCategoryFilter('ALL');
    setStatusFilter('ALL');
  };

  const upcomingEvents = useMemo(
    () =>
      data.events
        .filter(
          (event) =>
            event.endDate >= today && (event.status === 'PLANNED' || event.status === 'POSTPONED'),
        )
        .slice()
        .sort(compareEvents),
    [data.events, today],
  );

  // Milo adds holidays to the calendar itself, so the card lists every upcoming one (to plan
  // for), while the empty-agenda shortcut below only offers the few still missing.
  const upcomingHolidayCards = useMemo(
    () =>
      holidays
        .slice()
        .sort((a, b) => a.daysUntil - b.daysUntil || a.date.localeCompare(b.date))
        .slice(0, 4),
    [holidays],
  );
  const holidaySuggestions = useMemo(
    () =>
      holidays
        .filter((holiday) => !holiday.isAdded && !hiddenHolidayKeys.has(holiday.key))
        .slice()
        .sort((a, b) => a.daysUntil - b.daysUntil || a.date.localeCompare(b.date))
        .slice(0, 4),
    [hiddenHolidayKeys, holidays],
  );

  const monthStart = `${monthKey}-01`;
  const monthLastDay = new Date(monthParts.year, monthParts.month, 0).getDate();
  const monthEnd = `${monthKey}-${String(monthLastDay).padStart(2, '0')}`;
  const monthEvents = useMemo(
    () => data.events.filter((event) => event.startDate <= monthEnd && event.endDate >= monthStart),
    [data.events, monthEnd, monthStart],
  );

  const plannedCost = useMemo(
    () =>
      data.events
        .filter((event) => event.status === 'PLANNED' || event.status === 'POSTPONED')
        .reduce(
          (total, event) =>
            total + event.costLines.reduce((sum, line) => sum + line.plannedAmount, 0),
          0,
        ),
    [data.events],
  );

  const checklistTotals = useMemo(() => {
    let total = 0;
    let done = 0;
    for (const event of data.events) {
      total += event.checklist.length;
      done += event.checklist.filter((item) => item.done).length;
    }
    return { total, done, pct: total > 0 ? Math.round((done / total) * 100) : 0 };
  }, [data.events]);

  const monthWeeks = useMemo(
    () => buildMonthGrid(monthParts.year, monthParts.month),
    [monthParts.year, monthParts.month],
  );
  const weekDays = useMemo(() => buildWeekDays(focusDate), [focusDate]);

  const periodTitle =
    view === 'month'
      ? formatMonthTitle(monthParts.year, monthParts.month)
      : view === 'week'
        ? formatWeekTitle(weekDays)
        : view === 'day'
          ? formatLongDayVi(focusDate)
          : 'Sự kiện sắp tới';

  const navLabels =
    view === 'week'
      ? { prev: 'Tuần trước', next: 'Tuần sau' }
      : view === 'day'
        ? { prev: 'Ngày trước', next: 'Ngày sau' }
        : { prev: 'Tháng trước', next: 'Tháng sau' };

  const shiftPeriod = (direction: -1 | 1) => {
    if (view === 'week') {
      const nextDate = addDays(focusDate, direction * 7);
      updateParams({ date: nextDate, month: monthKeyFromDate(nextDate) });
      return;
    }
    if (view === 'day') {
      const nextDate = addDays(focusDate, direction);
      updateParams({ date: nextDate, month: monthKeyFromDate(nextDate) });
      return;
    }
    const next = shiftMonth(monthParts.year, monthParts.month, direction);
    updateParams({
      month: `${next.year}-${String(next.month).padStart(2, '0')}`,
      date: null,
    });
  };

  const goToday = () => {
    updateParams({ month: monthKeyFromDate(today), date: today });
  };

  const handleViewChange = (nextView: CalendarView) => {
    if ((nextView === 'week' || nextView === 'day') && !searchParams.get('date')) {
      updateParams({ view: nextView, date: focusDate, month: monthKeyFromDate(focusDate) });
      return;
    }
    updateParams({ view: nextView });
  };

  const persistEvent = async (event: CalendarEvent): Promise<CalendarEvent> => {
    const exists = data.events.some((entry) => entry.id === event.id);
    const events = exists
      ? data.events.map((entry) => (entry.id === event.id ? event : entry))
      : [...data.events, event];
    const saved = await save({ events });
    if (exists) return saved.events.find((entry) => entry.id === event.id) ?? event;
    const previousIds = new Set(data.events.map((entry) => entry.id));
    return (
      saved.events.find((entry) => !previousIds.has(entry.id) && entry.title === event.title) ??
      saved.events.find((entry) => !previousIds.has(entry.id)) ??
      event
    );
  };

  /** After saving an event created from a holiday suggestion, show it as already in the calendar. */
  const markHolidayAdded = (holidayKey?: string) => {
    if (!holidayKey) return;
    setHiddenHolidayKeys((current) => {
      if (current.has(holidayKey)) return current;
      const next = new Set(current);
      next.add(holidayKey);
      return next;
    });
    void refetchHolidays();
  };

  const handleSaveEvent = async (event: CalendarEvent) => {
    const exists = data.events.some((entry) => entry.id === event.id);
    const holidayKey = dialog?.holidayKey;
    try {
      await persistEvent(event);
      setDialog(null);
      markHolidayAdded(holidayKey);
      notify(exists ? 'Đã cập nhật sự kiện.' : 'Đã thêm sự kiện mới.');
    } catch (error) {
      notify(getApiErrorMessage(error, 'Không thể lưu sự kiện. Vui lòng kiểm tra lại và thử lại.'));
    }
  };

  const handleSaveEventAndOpen = async (event: CalendarEvent) => {
    const exists = data.events.some((entry) => entry.id === event.id);
    const holidayKey = dialog?.holidayKey;
    try {
      const saved = await persistEvent(event);
      setDialog(null);
      markHolidayAdded(holidayKey);
      navigate(`/events/${saved.id}`, {
        state: { flashToast: exists ? 'Đã cập nhật sự kiện.' : 'Đã thêm sự kiện mới.' },
      });
    } catch (error) {
      notify(getApiErrorMessage(error, 'Không thể lưu sự kiện. Vui lòng kiểm tra lại và thử lại.'));
    }
  };

  const openCreate = (date?: string) => {
    void preloadEventFormDialog();
    setDialog({ event: null, date });
  };

  const openHolidayQuickAdd = (holiday: HolidaySuggestionItemDto) => {
    void preloadEventFormDialog();
    planRequestRef.current += 1;
    setPlanState(null);
    setDialog({
      event: null,
      holidayKey: holiday.key,
      prefill: {
        title: holiday.title,
        category: holiday.category,
        startDate: holiday.date,
        endDate: holiday.date,
        allDay: true,
        checklist: [...holiday.defaultChecklist],
      },
    });
  };

  const openHolidayPlanInDialog = (
    holiday: HolidaySuggestionItemDto,
    plan: HolidayPlanResponse,
  ) => {
    void preloadEventFormDialog();
    planRequestRef.current += 1;
    setPlanState(null);
    setDialog({
      event: null,
      holidayKey: holiday.key,
      prefill: {
        title: plan.title,
        description: plan.miloAdvice,
        category: holiday.category,
        startDate: plan.date,
        endDate: plan.date,
        allDay: true,
        checklist: [...plan.checklist],
      },
    });
  };

  /** The holiday's event already in the calendar (auto-added by Milo or by the user), if loaded. */
  const holidayEvent = (holiday: HolidaySuggestionItemDto): CalendarEvent | null =>
    (holiday.eventId && data.events.find((event) => event.id === holiday.eventId)) || null;

  /** Opens that event for review with Milo's advice and the new checklist items merged in. */
  const openHolidayPlanOnEvent = (event: CalendarEvent, plan: HolidayPlanResponse) => {
    void preloadEventFormDialog();
    planRequestRef.current += 1;
    setPlanState(null);
    const known = new Set(event.checklist.map((item) => item.title.trim().toLowerCase()));
    setDialog({
      event: {
        ...event,
        description: event.description
          ? `${event.description}\n\n${plan.miloAdvice}`
          : plan.miloAdvice,
        checklist: [
          ...event.checklist,
          ...plan.checklist
            .filter((title) => !known.has(title.trim().toLowerCase()))
            .map((title) => ({ id: createPreviewId('chk'), title, done: false })),
        ],
      },
    });
  };

  const handlePlanHoliday = async (holiday: HolidaySuggestionItemDto) => {
    planRequestRef.current += 1;
    const requestId = planRequestRef.current;
    setPlanState({ status: 'loading', holiday });
    try {
      const plan = await planHoliday({
        holidayKey: holiday.key,
        title: holiday.title,
        date: holiday.date,
      });
      if (planRequestRef.current !== requestId) return;
      setPlanState({ status: 'ready', holiday, plan });
    } catch (error) {
      if (planRequestRef.current !== requestId) return;
      setPlanState({
        status: 'error',
        holiday,
        error: getApiErrorMessage(error, 'Milo chưa lập được kế hoạch lúc này. Vui lòng thử lại.'),
      });
    }
  };

  const cancelHolidayPlan = () => {
    planRequestRef.current += 1;
    setPlanState(null);
  };

  const agendaEvents = useMemo(() => filteredEvents.slice().sort(compareEvents), [filteredEvents]);

  const nextEvent = upcomingEvents[0] ?? null;
  const plannedHolidayEvent =
    planState?.status === 'ready' ? holidayEvent(planState.holiday) : null;

  return (
    <AppShell
      profile={{ displayName: user?.displayName ?? shellData.fallbackName }}
      asOfDate={shellData.asOfDate}
      notifications={shellData.notifications}
      notify={notify}
    >
      {isLoading || loadError ? (
        <DataLoadState
          loading={isLoading}
          error={loadError}
          onRetry={retry}
          label="Đang tải lịch & sự kiện…"
        />
      ) : (
        <div className="mx-auto max-w-6xl space-y-5">
          <section
            aria-labelledby="calendar-page-heading"
            className="relative overflow-hidden rounded-card border border-[#f4d5bd] p-5 shadow-card sm:p-6"
            style={{
              backgroundImage:
                'radial-gradient(420px 220px at 92% 8%, rgba(246, 165, 36, 0.3), transparent 68%), radial-gradient(340px 200px at 4% 100%, rgba(241, 107, 120, 0.16), transparent 70%), linear-gradient(115deg, #fff3e4 0%, #ffeef0 50%, #f3efff 100%)',
            }}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 200 200"
              className="pointer-events-none absolute -right-10 -top-12 size-56 opacity-45"
            >
              <rect
                x="32"
                y="36"
                width="136"
                height="128"
                rx="20"
                fill="none"
                stroke="#f2c18b"
                strokeWidth="2"
              />
              <line x1="32" y1="72" x2="168" y2="72" stroke="#f2c18b" strokeWidth="2" />
              <circle cx="66" cy="98" r="8" fill="#f9d6ae" />
              <circle cx="100" cy="98" r="8" fill="#f9d6ae" />
              <circle cx="134" cy="98" r="8" fill="#f6a524" />
              <circle cx="66" cy="130" r="8" fill="#f9d6ae" />
              <circle cx="100" cy="130" r="8" fill="#f4a6b4" />
            </svg>

            <div className="relative grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(240px,285px)] lg:items-center">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-pill border border-[#f4d5bd] bg-white/75 px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#a55a08]">
                  <CalendarDays className="size-3.5" aria-hidden="true" />
                  Kế hoạch đời sống
                </span>
                <h1
                  id="calendar-page-heading"
                  className="mt-2 font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[28px]"
                >
                  Lịch &amp; Sự kiện
                </h1>
                <p className="mt-0.5 max-w-[540px] text-sm leading-5 text-text-secondary">
                  Sắp xếp sự kiện, chuyến đi và cột mốc quan trọng — kèm chi phí dự kiến, checklist
                  và lời nhắc để bạn không bỏ lỡ.
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    {...prefetchEventDialog}
                    onClick={() => {
                      openCreate(view === 'day' ? focusDate : undefined);
                    }}
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    Thêm sự kiện
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setDraftDialogOpen(true);
                    }}
                  >
                    <Sparkles className="size-4" aria-hidden="true" />
                    Tạo bằng trợ lý
                  </Button>
                  <Link
                    to="/shopping"
                    className="inline-flex h-10 items-center gap-1.5 rounded-control border border-white/75 bg-white/70 px-3.5 text-[12.5px] font-semibold text-navy-950 transition-colors hover:bg-white"
                  >
                    Danh sách mua sắm
                  </Link>
                </div>
              </div>

              <div className="rounded-inner border border-white/75 bg-white/65 p-3.5 backdrop-blur-sm">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[#a55a08]">
                  Sự kiện gần nhất
                </p>
                {nextEvent ? (
                  <>
                    <div className="mt-1.5 flex items-center gap-2">
                      <span
                        className={cn(
                          'flex size-9 shrink-0 items-center justify-center rounded-inner',
                          EVENT_PALETTES[nextEvent.category].tile,
                        )}
                        aria-hidden="true"
                      >
                        <CalendarDays className="size-[18px]" strokeWidth={2} />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-navy-950">
                          {nextEvent.title}
                        </p>
                        <p className="truncate text-[11.5px] text-text-secondary">
                          {formatEventWhen(nextEvent)}
                        </p>
                      </div>
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <span
                        className={cn(
                          'rounded-pill border px-2 py-0.5 text-[10.5px] font-semibold',
                          EVENT_PALETTES[nextEvent.category].chip,
                        )}
                      >
                        {EVENT_CATEGORY_LABELS[nextEvent.category]}
                      </span>
                      <span className="rounded-pill border border-[#f4d5bd] bg-white/80 px-2 py-0.5 text-[10.5px] font-semibold text-[#a55a08]">
                        {formatDaysUntil(nextEvent, today)}
                      </span>
                    </div>
                  </>
                ) : (
                  <p className="mt-1.5 text-[12.5px] leading-5 text-text-secondary">
                    Chưa có sự kiện nào sắp tới. Thêm một sự kiện mới để bắt đầu nhé!
                  </p>
                )}
              </div>
            </div>
          </section>

          <PageGuide
            id="calendar"
            summary="Lên lịch sự kiện, chuyến đi và ngày lễ kèm chi phí dự kiến, checklist và lời nhắc. Chi phí dự kiến chỉ là kế hoạch, không trừ vào số dư."
            steps={[
              'Tạo sự kiện bằng “Thêm sự kiện”, bấm vào một ngày trên lịch, hoặc “Tạo bằng trợ lý” để mô tả bằng lời rồi kiểm tra bản nháp trước khi lưu.',
              'Mở một sự kiện để thêm từng khoản chi phí dự kiến. Ô “Chi phí dự kiến” ở trên cộng các khoản của những sự kiện đang lên kế hoạch hoặc hoãn lại.',
              'Khi đã chi tiền, dùng “Tạo giao dịch” trên khoản đó để ghi khoản chi thật (trừ vào số dư), hoặc “Liên kết giao dịch có sẵn” nếu bạn đã ghi trước.',
              'Chọn “Nhắc trước” khi tạo sự kiện: đến lúc đó FinMate gửi thông báo “Sự kiện sắp tới”. Sự kiện đã hoàn thành hoặc đã huỷ không được nhắc.',
              'Ngày lễ và sinh nhật: Milo tự thêm ngày lễ Việt Nam vào lịch trước một năm, kèm sinh nhật của bạn nếu đã nhập ngày sinh ở Cài đặt → Hồ sơ. Sự kiện nào bạn xoá sẽ không bị thêm lại; muốn thêm lại ngày lễ thì dùng thẻ “Ngày lễ Việt Nam”.',
            ]}
          />

          <section
            aria-label="Tổng quan lịch và sự kiện"
            className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
          >
            <SummaryTile
              tone="calendar"
              label={`Sự kiện tháng ${monthParts.month}`}
              value={String(monthEvents.length)}
              hint={`${monthEvents.filter((event) => event.status !== 'CANCELLED').length} sự kiện đang theo dõi`}
            />
            <SummaryTile
              tone="calendar"
              label="Sự kiện sắp tới"
              value={String(upcomingEvents.length)}
              hint="Chưa hoàn thành hoặc chưa huỷ."
            />
            <SummaryTile
              tone="calendar"
              label="Chi phí dự kiến"
              value={formatVnd(plannedCost)}
              hint="Từ các sự kiện đang lên kế hoạch."
            />
            <SummaryTile
              tone="calendar"
              label="Checklist"
              value={`${checklistTotals.done}/${checklistTotals.total}`}
              hint={`${checklistTotals.pct}% việc đã hoàn thành`}
              progress={{ pct: checklistTotals.pct, label: 'Tiến độ checklist sự kiện' }}
            />
          </section>

          <section
            aria-labelledby="calendar-holidays-heading"
            className="rounded-card border border-[#f4d5bd] bg-[linear-gradient(135deg,#fff8ef_0%,#fffdf9_55%,#fff4f5_100%)] p-4 shadow-card sm:p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <span
                  aria-hidden="true"
                  className="flex size-10 shrink-0 items-center justify-center rounded-inner border border-[#f4d5bd] bg-white/80"
                >
                  <img
                    src="/milo/CELEBRATION.webp"
                    alt=""
                    draggable={false}
                    decoding="async"
                    className="size-8 object-contain"
                  />
                </span>
                <div>
                  <h2
                    id="calendar-holidays-heading"
                    className="font-display text-[16px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
                  >
                    Milo gợi ý dịp lễ sắp tới
                  </h2>
                  <p className="mt-0.5 max-w-[640px] text-[11.5px] leading-4 text-text-secondary">
                    Milo tự thêm các dịp lễ (ngày Dương lịch và Âm lịch được tính chính xác) vào
                    lịch của bạn trước một năm. Bấm “Milo lập kế hoạch” để có ngân sách và checklist
                    gợi ý.
                  </p>
                </div>
              </div>
            </div>

            {holidaysLoading ? (
              <p className="mt-3 text-[12px] text-text-secondary">
                Milo đang tìm các dịp lễ sắp tới…
              </p>
            ) : holidaysError ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-inner border border-dashed border-border-strong bg-white/70 px-3 py-2.5">
                <p className="text-[12px] text-text-secondary">{holidaysError}</p>
                <Button type="button" size="sm" variant="secondary" onClick={retryHolidays}>
                  Thử lại
                </Button>
              </div>
            ) : upcomingHolidayCards.length === 0 ? (
              <p className="mt-3 text-[12px] leading-5 text-text-secondary">
                Không có dịp lễ nào trong khoảng tới. Bạn vẫn có thể tự thêm sự kiện mới.
              </p>
            ) : (
              <ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {upcomingHolidayCards.map((holiday) => (
                  <li key={holiday.key}>
                    <article
                      aria-label={holiday.title}
                      className="flex h-full flex-col rounded-inner border border-border bg-white/85 p-3"
                    >
                      <div className="flex items-start gap-2.5">
                        <img
                          src={MILO_IMAGES[holiday.miloMood]}
                          alt={MILO_ALT_TEXT[holiday.miloMood]}
                          draggable={false}
                          decoding="async"
                          className="size-10 shrink-0 rounded-inner bg-[#FFF8EC] object-contain"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] font-semibold leading-5 text-navy-950">
                            {holiday.title}
                          </p>
                          <p className="mt-0.5 text-[11.5px] leading-4 text-text-secondary">
                            {formatDateVi(holiday.date)}
                            {holiday.lunarLabel ? ` · ${holiday.lunarLabel}` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="rounded-pill border border-[#f4d5bd] bg-[#fff6ea] px-2 py-0.5 text-[10.5px] font-semibold text-[#a55a08]">
                          {formatHolidayCountdown(holiday.daysUntil)}
                        </span>
                        <span
                          className={cn(
                            'rounded-pill border px-2 py-0.5 text-[10.5px] font-semibold',
                            EVENT_PALETTES[holiday.category].chip,
                          )}
                        >
                          {EVENT_CATEGORY_LABELS[holiday.category]}
                        </span>
                      </div>
                      <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-3">
                        {holiday.isAdded || hiddenHolidayKeys.has(holiday.key) ? (
                          <span className="inline-flex items-center gap-1 rounded-pill border border-[#bfe7d8] bg-[#f2fcf8] px-2.5 py-1 text-[11.5px] font-semibold text-success-text">
                            <CalendarCheck className="size-3.5" aria-hidden="true" />
                            Đã có trong lịch
                          </span>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => {
                              openHolidayQuickAdd(holiday);
                            }}
                          >
                            <Plus className="size-3.5" aria-hidden="true" />
                            Thêm nhanh
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={
                            planState?.status === 'loading' && planState.holiday.key === holiday.key
                          }
                          onClick={() => {
                            void handlePlanHoliday(holiday);
                          }}
                        >
                          <Sparkles className="size-3.5" aria-hidden="true" />
                          Milo lập kế hoạch
                        </Button>
                      </div>
                    </article>
                  </li>
                ))}
              </ul>
            )}

            {planState?.status === 'loading' ? (
              <div className="mt-3 rounded-inner border border-[#f4d5bd] bg-white/80 px-3.5 py-3">
                <MiloLoader variant="chat" message="Milo đang tính ngân sách & checklist..." />
              </div>
            ) : null}

            {planState?.status === 'error' ? (
              <div
                role="alert"
                className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-inner border border-danger/30 bg-danger-bg px-3.5 py-2.5"
              >
                <p className="text-[12px] text-danger-text">{planState.error}</p>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    void handlePlanHoliday(planState.holiday);
                  }}
                >
                  Thử lại
                </Button>
              </div>
            ) : null}

            {planState?.status === 'ready' ? (
              <section
                aria-label={`Kế hoạch Milo cho ${planState.holiday.title}`}
                className="mt-3 rounded-inner border border-[#bfe7d8] bg-[#f2fcf8] p-3.5"
              >
                <div className="flex flex-wrap items-start gap-3">
                  <img
                    src={MILO_IMAGES[planState.plan.miloMood]}
                    alt={MILO_ALT_TEXT[planState.plan.miloMood]}
                    draggable={false}
                    decoding="async"
                    className="size-12 shrink-0 rounded-inner bg-white object-contain"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-success-text">
                      Kế hoạch của Milo · {planState.holiday.title}
                    </p>
                    <p className="mt-1 text-[12.5px] leading-5 text-navy-950">
                      {planState.plan.miloAdvice}
                    </p>
                  </div>
                </div>

                <dl className="mt-3 grid gap-2 sm:grid-cols-3">
                  <div className="rounded-inner border border-[#bfe7d8] bg-white/80 px-3 py-2">
                    <dt className="text-[10.5px] font-medium text-text-tertiary">
                      Ngân sách gợi ý
                    </dt>
                    <dd className="mt-0.5 text-[13.5px] font-bold tabular-nums text-navy-950">
                      {formatVnd(moneyStringToNumber(planState.plan.suggestedBudget))}
                    </dd>
                  </div>
                  <div className="rounded-inner border border-[#bfe7d8] bg-white/80 px-3 py-2">
                    <dt className="text-[10.5px] font-medium text-text-tertiary">
                      Tiết kiệm mỗi tuần
                    </dt>
                    <dd className="mt-0.5 text-[13.5px] font-bold tabular-nums text-navy-950">
                      {formatVnd(moneyStringToNumber(planState.plan.weeklySavingTarget))}
                    </dd>
                  </div>
                  <div className="rounded-inner border border-[#bfe7d8] bg-white/80 px-3 py-2">
                    <dt className="text-[10.5px] font-medium text-text-tertiary">Ngày diễn ra</dt>
                    <dd className="mt-0.5 text-[13.5px] font-bold text-navy-950">
                      {formatDateVi(planState.plan.date)}
                    </dd>
                  </div>
                </dl>

                <div className="mt-3">
                  <p className="text-[11.5px] font-semibold text-navy-950">Checklist gợi ý</p>
                  <ul className="mt-1.5 space-y-1">
                    {planState.plan.checklist.map((item, index) => (
                      <li
                        key={`${planState.holiday.key}-plan-${index}`}
                        className="flex items-start gap-1.5 text-[12px] leading-5 text-text-secondary"
                      >
                        <span
                          aria-hidden="true"
                          className="mt-2 size-1.5 shrink-0 rounded-full bg-success"
                        />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#bfe7d8] pt-3">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      if (plannedHolidayEvent) {
                        openHolidayPlanOnEvent(plannedHolidayEvent, planState.plan);
                      } else {
                        openHolidayPlanInDialog(planState.holiday, planState.plan);
                      }
                    }}
                  >
                    {plannedHolidayEvent ? 'Áp dụng vào sự kiện' : 'Áp dụng & Tạo sự kiện'}
                  </Button>
                  <Button type="button" size="sm" variant="secondary" onClick={cancelHolidayPlan}>
                    Huỷ
                  </Button>
                  <p className="text-[11px] leading-4 text-text-secondary">
                    Bạn sẽ xem lại và có thể chỉnh sửa trước khi lưu vào lịch.
                  </p>
                </div>
              </section>
            ) : null}
          </section>

          <HolidayCatalogCard key={monthParts.year} year={monthParts.year} notify={notify} />

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(280px,330px)]">
            <section
              aria-label="Lịch sự kiện"
              className="rounded-card border border-border bg-card p-4 shadow-card sm:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  role="group"
                  aria-label="Chế độ xem lịch"
                  className="flex flex-wrap items-center gap-1 rounded-inner border border-border bg-surface-subtle p-1"
                >
                  {CALENDAR_VIEW_OPTIONS.map((option) => {
                    const active = option.value === view;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          handleViewChange(option.value);
                        }}
                        className={cn(
                          'h-8 rounded-control px-3 text-[12px] font-semibold transition-colors',
                          active
                            ? 'bg-[linear-gradient(135deg,#f6a524_0%,#e8763a_100%)] text-white shadow-[0_6px_14px_rgba(232,118,58,0.28)]'
                            : 'text-text-secondary hover:bg-white hover:text-navy-950',
                        )}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>

                <div
                  role="group"
                  aria-label="Điều hướng thời gian"
                  className="flex items-center gap-1.5"
                >
                  <button
                    type="button"
                    aria-label={navLabels.prev}
                    onClick={() => {
                      shiftPeriod(-1);
                    }}
                    className="flex size-8 items-center justify-center rounded-full border border-border bg-white text-text-secondary transition-colors hover:bg-surface-hover hover:text-navy-950"
                  >
                    <ChevronLeft className="size-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={goToday}
                    className="h-8 rounded-pill border border-border bg-white px-2.5 text-[11.5px] font-semibold text-text-secondary transition-colors hover:bg-surface-hover hover:text-navy-950"
                  >
                    Hôm nay
                  </button>
                  <button
                    type="button"
                    aria-label={navLabels.next}
                    onClick={() => {
                      shiftPeriod(1);
                    }}
                    className="flex size-8 items-center justify-center rounded-full border border-border bg-white text-text-secondary transition-colors hover:bg-surface-hover hover:text-navy-950"
                  >
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-[16px] font-bold leading-6 tracking-[-0.015em] text-navy-950">
                  {periodTitle}
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    aria-label="Lọc theo danh mục"
                    value={categoryFilter}
                    onChange={(event) => {
                      setCategoryFilter(event.target.value as 'ALL' | EventCategory);
                    }}
                    wrapperClassName="w-[132px]"
                    className="h-9 text-[12px]"
                  >
                    <option value="ALL">Tất cả danh mục</option>
                    {EVENT_CATEGORY_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                  <Select
                    aria-label="Lọc theo trạng thái"
                    value={statusFilter}
                    onChange={(event) => {
                      setStatusFilter(event.target.value as 'ALL' | EventStatus);
                    }}
                    wrapperClassName="w-[136px]"
                    className="h-9 text-[12px]"
                  >
                    <option value="ALL">Tất cả trạng thái</option>
                    {EVENT_STATUS_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              {view === 'month' ? (
                <div className="mt-4 overflow-x-auto">
                  <table
                    aria-label={`Lịch tháng ${monthParts.month} năm ${monthParts.year}`}
                    className="w-full min-w-[640px] table-fixed border-separate border-spacing-1"
                  >
                    <thead>
                      <tr>
                        {WEEKDAYS.map((weekday) => (
                          <th
                            key={weekday}
                            scope="col"
                            className="pb-1 text-center text-[10.5px] font-semibold uppercase tracking-[0.05em] text-text-tertiary"
                          >
                            {weekday}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {monthWeeks.map((week, weekIndex) => (
                        <tr key={`${monthKey}-week-${weekIndex}`}>
                          {week.map((date) => {
                            const inMonth = isSameMonth(date, monthParts.year, monthParts.month);
                            const dayEvents = eventsOnDate(filteredEvents, date);
                            const dayNumber = parseDateKey(date)?.day ?? date;
                            const isToday = date === today;
                            return (
                              <td key={date} className="p-0 align-top">
                                <div
                                  className={cn(
                                    'flex min-h-[108px] flex-col rounded-[12px] border p-1.5',
                                    inMonth
                                      ? 'border-border bg-white'
                                      : 'border-transparent bg-surface-subtle/60',
                                    isToday && 'border-[#f2a541] ring-1 ring-[#f2a541]/30',
                                  )}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        openCreate(date);
                                      }}
                                      aria-label={`Thêm sự kiện ngày ${formatDateVi(date)}`}
                                      title="Thêm sự kiện vào ngày này"
                                      className={cn(
                                        'flex size-6 items-center justify-center rounded-full text-[11px] font-bold tabular-nums transition-colors',
                                        isToday
                                          ? 'bg-[#f6a524] text-white'
                                          : inMonth
                                            ? 'text-navy-950 hover:bg-warning-bg hover:text-warning-text'
                                            : 'text-text-tertiary hover:bg-surface-hover',
                                      )}
                                    >
                                      {dayNumber}
                                    </button>
                                    {dayEvents.length > 0 ? (
                                      <span className="text-[9px] font-semibold text-text-tertiary">
                                        {dayEvents.length}
                                      </span>
                                    ) : null}
                                  </div>

                                  <div className="mt-1 space-y-1">
                                    {dayEvents.slice(0, 3).map((event) => (
                                      <Link
                                        key={`${date}-${event.id}`}
                                        to={`/events/${event.id}`}
                                        className={cn(
                                          'block truncate rounded-[7px] border px-1.5 py-1 text-[10px] font-semibold leading-3.5 transition-opacity hover:opacity-80',
                                          eventChipClass(event),
                                        )}
                                        title={`${event.title} · ${formatEventWhen(event)}`}
                                      >
                                        {event.allDay ? '' : `${event.startTime} `}
                                        {event.title}
                                      </Link>
                                    ))}
                                    {dayEvents.length > 3 ? (
                                      <p className="px-1 text-[9.5px] font-semibold text-text-tertiary">
                                        +{dayEvents.length - 3} sự kiện
                                      </p>
                                    ) : null}
                                  </div>
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}

              {view === 'week' ? (
                <div
                  aria-label={`Lịch tuần ${periodTitle}`}
                  className="mt-4 grid gap-2 md:grid-cols-7"
                >
                  {weekDays.map((date) => {
                    const dayEvents = eventsOnDate(filteredEvents, date);
                    const isToday = date === today;
                    return (
                      <div
                        key={date}
                        className={cn(
                          'flex min-h-[150px] flex-col rounded-inner border p-2',
                          isToday
                            ? 'border-[#f2a541] bg-warning-bg/40'
                            : 'border-border bg-surface-subtle/40',
                        )}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <div>
                            <p className="text-[10px] font-semibold uppercase tracking-[0.04em] text-text-tertiary">
                              {weekdayShortVi(date)}
                            </p>
                            <p className="font-display text-[15px] font-bold text-navy-950 tabular-nums">
                              {parseDateKey(date)?.day}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              openCreate(date);
                            }}
                            aria-label={`Thêm sự kiện ngày ${formatDateVi(date)}`}
                            className="flex size-7 items-center justify-center rounded-control text-text-tertiary transition-colors hover:bg-white hover:text-navy-950"
                          >
                            <Plus className="size-3.5" aria-hidden="true" />
                          </button>
                        </div>
                        <div className="mt-2 space-y-1.5">
                          {dayEvents.length === 0 ? (
                            <p className="text-[10.5px] text-text-tertiary">Trống</p>
                          ) : (
                            dayEvents.map((event) => (
                              <Link
                                key={event.id}
                                to={`/events/${event.id}`}
                                className={cn(
                                  'block rounded-[8px] border px-2 py-1.5 text-[10.5px] font-semibold leading-4 transition-opacity hover:opacity-80',
                                  eventChipClass(event),
                                )}
                              >
                                <span className="block truncate">{event.title}</span>
                                <span className="block text-[9.5px] font-medium opacity-80">
                                  {event.allDay ? 'Cả ngày' : event.startTime}
                                </span>
                              </Link>
                            ))
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : null}

              {view === 'day' ? (
                <div className="mt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-inner border border-border bg-surface-subtle px-3.5 py-3">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#a55a08]">
                        {weekdayShortVi(focusDate)} · {formatDateVi(focusDate)}
                      </p>
                      <p className="mt-0.5 text-[12px] text-text-secondary">
                        {eventsOnDate(filteredEvents, focusDate).length} sự kiện trong ngày
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        openCreate(focusDate);
                      }}
                    >
                      <Plus className="size-4" aria-hidden="true" />
                      Thêm vào ngày này
                    </Button>
                  </div>
                  <ul className="mt-3 space-y-2">
                    {eventsOnDate(filteredEvents, focusDate).length === 0 ? (
                      <li className="rounded-inner border border-dashed border-border-strong px-4 py-8 text-center text-[12.5px] text-text-secondary">
                        Chưa có sự kiện nào trong ngày này.
                      </li>
                    ) : (
                      eventsOnDate(filteredEvents, focusDate).map((event) => (
                        <li key={event.id}>
                          <Link
                            to={`/events/${event.id}`}
                            className={cn(
                              'flex items-start gap-3 rounded-inner border border-border border-l-4 bg-white p-3 transition-shadow hover:shadow-card',
                              EVENT_PALETTES[event.category].accentBorder,
                            )}
                          >
                            <span
                              className={cn(
                                'flex size-10 shrink-0 items-center justify-center rounded-inner text-[11px] font-bold tabular-nums',
                                EVENT_PALETTES[event.category].tile,
                              )}
                            >
                              {event.allDay ? 'Cả ngày' : event.startTime}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[13.5px] font-semibold text-navy-950">
                                {event.title}
                              </p>
                              <p className="mt-0.5 text-[11.5px] text-text-secondary">
                                {formatEventWhen(event)}
                                {event.location ? ` · ${event.location}` : ''}
                              </p>
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                <span
                                  className={cn(
                                    'rounded-pill border px-2 py-0.5 text-[10px] font-semibold',
                                    EVENT_PALETTES[event.category].chip,
                                  )}
                                >
                                  {EVENT_CATEGORY_LABELS[event.category]}
                                </span>
                                <span
                                  className={cn(
                                    'rounded-pill border px-2 py-0.5 text-[10px] font-semibold',
                                    eventStatusChip(event.status),
                                  )}
                                >
                                  {EVENT_STATUS_LABELS[event.status]}
                                </span>
                              </div>
                            </div>
                          </Link>
                        </li>
                      ))
                    )}
                  </ul>
                </div>
              ) : null}

              {view === 'agenda' ? (
                <ul className="mt-4 space-y-2">
                  {agendaEvents.length === 0 ? (
                    <li className="rounded-inner border border-dashed border-border-strong px-4 py-8 text-center text-[12.5px] text-text-secondary">
                      {filtersActive ? (
                        <>
                          <p>Không có sự kiện nào khớp bộ lọc hiện tại.</p>
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            className="mt-3"
                            onClick={resetFilters}
                          >
                            Xoá bộ lọc
                          </Button>
                        </>
                      ) : (
                        <>
                          <p>
                            Chưa có sự kiện nào. Tạo sự kiện đầu tiên hoặc thêm ngày lễ từ thẻ “Ngày
                            lễ Việt Nam” ở trên.
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            className="mt-3"
                            {...prefetchEventDialog}
                            onClick={() => {
                              openCreate();
                            }}
                          >
                            <Plus className="size-4" aria-hidden="true" />
                            Tạo sự kiện đầu tiên
                          </Button>
                        </>
                      )}
                    </li>
                  ) : (
                    agendaEvents.map((event) => {
                      const isPast = event.endDate < today;
                      const dateParts = parseDateKey(event.startDate);
                      return (
                        <li key={event.id}>
                          <Link
                            to={`/events/${event.id}`}
                            className={cn(
                              'flex flex-wrap items-center gap-3 rounded-inner border border-border border-l-4 bg-white p-3 transition-shadow hover:shadow-card sm:flex-nowrap',
                              EVENT_PALETTES[event.category].accentBorder,
                              (isPast || event.status === 'CANCELLED') && 'opacity-65',
                            )}
                          >
                            <span
                              className={cn(
                                'flex size-12 shrink-0 flex-col items-center justify-center rounded-inner leading-none',
                                EVENT_PALETTES[event.category].tile,
                              )}
                            >
                              <span className="text-[9px] font-semibold uppercase tracking-[0.04em]">
                                T{dateParts?.month ?? ''}
                              </span>
                              <span className="mt-0.5 font-display text-[17px] font-extrabold tabular-nums">
                                {dateParts?.day ?? ''}
                              </span>
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[13.5px] font-semibold text-navy-950">
                                {event.title}
                              </p>
                              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] leading-4 text-text-secondary">
                                <span>{formatEventWhen(event)}</span>
                                {event.location ? (
                                  <span className="inline-flex items-center gap-1">
                                    <MapPin className="size-3.5" aria-hidden="true" />
                                    {event.location}
                                  </span>
                                ) : null}
                              </p>
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                <span
                                  className={cn(
                                    'rounded-pill border px-2 py-0.5 text-[10px] font-semibold',
                                    EVENT_PALETTES[event.category].chip,
                                  )}
                                >
                                  {EVENT_CATEGORY_LABELS[event.category]}
                                </span>
                                <span
                                  className={cn(
                                    'rounded-pill border px-2 py-0.5 text-[10px] font-semibold',
                                    eventStatusChip(event.status),
                                  )}
                                >
                                  {EVENT_STATUS_LABELS[event.status]}
                                </span>
                              </div>
                            </div>
                            <div className="ml-auto shrink-0 text-right">
                              <p className="text-[10px] font-semibold uppercase tracking-[0.04em] text-text-tertiary">
                                Dự kiến
                              </p>
                              <p className="mt-0.5 font-display text-[13px] font-bold text-navy-950 tabular-nums">
                                {formatVnd(
                                  event.costLines.reduce(
                                    (sum, line) => sum + line.plannedAmount,
                                    0,
                                  ),
                                )}
                              </p>
                              <p className="mt-0.5 text-[10.5px] font-medium text-text-secondary">
                                {formatDaysUntil(event, today)}
                              </p>
                            </div>
                          </Link>
                        </li>
                      );
                    })
                  )}
                </ul>
              ) : null}

              {view !== 'agenda' && filtersActive && filteredEvents.length === 0 ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-inner border border-dashed border-border-strong bg-surface-subtle px-3 py-2.5">
                  <p className="text-[12px] leading-5 text-text-secondary">
                    Không có sự kiện nào khớp bộ lọc hiện tại. Hãy đổi bộ lọc hoặc thêm sự kiện mới.
                  </p>
                  <Button type="button" size="sm" variant="secondary" onClick={resetFilters}>
                    Xoá bộ lọc
                  </Button>
                </div>
              ) : view === 'month' && !filtersActive && monthEvents.length === 0 ? (
                // DESIGN_SYSTEM §9.7 "no events in period" helper strip.
                <p className="mt-3 rounded-inner border border-dashed border-border-strong bg-surface-subtle px-3 py-2.5 text-[12px] leading-5 text-text-secondary">
                  Chưa có sự kiện trong tháng {monthParts.month} — chạm vào một ngày để lên kế hoạch
                </p>
              ) : null}
            </section>

            <aside className="space-y-4">
              <section
                aria-labelledby="calendar-upcoming-heading"
                className="rounded-card border border-border bg-card p-4 shadow-card"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="flex size-8 items-center justify-center rounded-inner bg-warning-bg text-warning-text"
                    >
                      <Clock className="size-4" strokeWidth={2} />
                    </span>
                    <h2
                      id="calendar-upcoming-heading"
                      className="font-display text-[15px] font-bold text-navy-950"
                    >
                      Sự kiện sắp tới
                    </h2>
                  </div>
                  <span className="rounded-pill bg-warning-bg px-2 py-0.5 text-[10.5px] font-semibold text-warning-text">
                    {upcomingEvents.length}
                  </span>
                </div>

                {upcomingEvents.length === 0 ? (
                  <div className="mt-3 rounded-inner border border-dashed border-border-strong bg-surface-subtle px-3 py-3 text-center">
                    <img
                      src="/milo/SLEEPING.webp"
                      alt="Milo đang ngủ"
                      draggable={false}
                      decoding="async"
                      className="mx-auto size-14 object-contain"
                    />
                    <p className="mt-1 text-[12px] leading-5 text-text-secondary">
                      Chưa có sự kiện nào sắp tới.
                    </p>
                    {holidaySuggestions.length > 0 ? (
                      <div className="mt-2.5">
                        <p className="text-[11px] font-semibold text-navy-950">
                          Gợi ý thêm nhanh dịp lễ:
                        </p>
                        <div className="mt-1.5 flex flex-wrap justify-center gap-1.5">
                          {holidaySuggestions.slice(0, 3).map((holiday) => (
                            <button
                              key={holiday.key}
                              type="button"
                              onClick={() => {
                                openHolidayQuickAdd(holiday);
                              }}
                              aria-label={`Thêm nhanh ${holiday.title} vào ngày ${formatDateVi(holiday.date)}`}
                              className="rounded-pill border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-text-secondary transition-colors hover:bg-surface-hover hover:text-navy-950"
                            >
                              {holiday.title} · {formatDateVi(holiday.date)}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <ul className="mt-3 space-y-1.5">
                    {upcomingEvents.slice(0, 5).map((event) => (
                      <li key={event.id}>
                        <Link
                          to={`/events/${event.id}`}
                          className="flex items-center gap-2.5 rounded-inner px-1.5 py-2 transition-colors hover:bg-surface-hover"
                        >
                          <span
                            className={cn(
                              'flex size-9 shrink-0 items-center justify-center rounded-inner',
                              EVENT_PALETTES[event.category].tile,
                            )}
                            aria-hidden="true"
                          >
                            <CalendarDays className="size-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[12.5px] font-semibold text-navy-950">
                              {event.title}
                            </p>
                            <p className="truncate text-[11px] text-text-secondary">
                              {formatDateVi(event.startDate)} · {formatDaysUntil(event, today)}
                            </p>
                          </div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section
                aria-labelledby="calendar-legend-heading"
                className="rounded-card border border-border bg-card p-4 shadow-card"
              >
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="flex size-8 items-center justify-center rounded-inner bg-warning-bg text-warning-text"
                  >
                    <Target className="size-4" strokeWidth={2} />
                  </span>
                  <h2
                    id="calendar-legend-heading"
                    className="font-display text-[15px] font-bold text-navy-950"
                  >
                    Màu theo danh mục
                  </h2>
                </div>
                <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5">
                  {(Object.keys(EVENT_CATEGORY_LABELS) as EventCategory[]).map((category) => (
                    <li
                      key={category}
                      className="flex items-center gap-1.5 text-[11.5px] text-text-secondary"
                    >
                      <span
                        className={cn(
                          'size-2.5 shrink-0 rounded-full',
                          EVENT_PALETTES[category].dot,
                        )}
                        aria-hidden="true"
                      />
                      {EVENT_CATEGORY_LABELS[category]}
                    </li>
                  ))}
                </ul>
                <p className="mt-3 flex items-start gap-1.5 rounded-inner bg-surface-subtle px-3 py-2 text-[11px] leading-4 text-text-secondary">
                  <Sparkles className="mt-px size-3.5 shrink-0 text-[#f6a524]" aria-hidden="true" />
                  <span>
                    Nhắc lịch dùng thông báo trong ứng dụng. Chi phí sự kiện chỉ là kế hoạch, không
                    trừ vào số dư.
                  </span>
                </p>
              </section>
            </aside>
          </div>
        </div>
      )}

      {dialog ? (
        <LazyEventFormDialog
          event={dialog.event}
          defaultDate={dialog.date}
          prefill={dialog.prefill}
          onClose={() => {
            setDialog(null);
          }}
          onSubmit={handleSaveEvent}
          onSubmitAndOpen={handleSaveEventAndOpen}
        />
      ) : null}

      {draftDialogOpen ? (
        <EventDraftDialog
          onClose={() => {
            setDraftDialogOpen(false);
          }}
          onConfirmed={() => {
            notify('Đã tạo sự kiện');
          }}
        />
      ) : null}

      <Toast message={toast?.message ?? null} />
    </AppShell>
  );
}
