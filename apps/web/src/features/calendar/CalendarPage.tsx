import { tr } from '@/lib/i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Lightbulb,
  MapPin,
  MessageCircle,
  Plus,
  ShoppingBag,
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
import { Toast } from '@/features/goals/components/Toast';
import { getApiErrorMessage } from '@/lib/api-client';
import { intentPrefetch } from '@/lib/lazy-component';
import { createPreviewId } from '@/lib/preview-id';
import { cn } from '@/lib/utils';
import { moneyStringToNumber } from './calendar-api';
import { EventDraftDialog } from './components/EventDraftDialog';
import { LazyEventFormDialog, preloadEventFormDialog } from './components/EventFormDialog.lazy';
import { HolidayCatalogCard } from './components/HolidayCatalogCard';
import { SummaryPanel } from './components/SummaryPanel';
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
  if (daysUntil <= 0) return tr('Hôm nay');
  if (daysUntil === 1) return tr('Ngày mai');
  return tr('Còn {0} ngày', daysUntil);
}

const WEEKDAYS = [tr('T2'), tr('T3'), tr('T4'), tr('T5'), tr('T6'), tr('T7'), tr('CN')];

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

function EventRow({ event, detail }: { event: CalendarEvent; detail: string }) {
  return (
    <Link
      to={`/events/${event.id}`}
      className="flex items-start gap-2.5 px-1 py-2.5 transition-colors hover:bg-surface-hover"
    >
      <span
        className={cn('mt-1.5 size-2 shrink-0 rounded-full', EVENT_PALETTES[event.category].dot)}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-semibold text-navy-950">{event.title}</p>
        <p className="truncate text-[12px] tabular-nums text-text-secondary">{detail}</p>
      </div>
    </Link>
  );
}

/**
 * `/calendar`: Life Planner & Calendar preview with month/week/day/agenda views,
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
  const today = todayDateKey();
  const monthParts =
    parseMonthKey(searchParams.get('month')) ?? parseMonthKey(monthKeyFromDate(today))!;
  const monthKey = `${monthParts.year}-${String(monthParts.month).padStart(2, '0')}`;
  const defaultFocus = monthKey === monthKeyFromDate(today) ? today : `${monthKey}-01`;
  const rawDate = searchParams.get('date');
  const focusDate = rawDate && isValidDateKey(rawDate) ? rawDate : defaultFocus;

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
    document.title = tr('Lịch & Sự kiện · FinMate');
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

  const upcomingEvents = data.events
    .filter(
      (event) =>
        event.endDate >= today && (event.status === 'PLANNED' || event.status === 'POSTPONED'),
    )
    .sort(compareEvents);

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

  const monthWeeks = buildMonthGrid(monthParts.year, monthParts.month);
  const weekDays = buildWeekDays(focusDate);

  const periodTitle =
    view === 'month'
      ? formatMonthTitle(monthParts.year, monthParts.month)
      : view === 'week'
        ? formatWeekTitle(weekDays)
        : view === 'day'
          ? formatLongDayVi(focusDate)
          : tr('Sự kiện sắp tới');

  const navLabels =
    view === 'week'
      ? { prev: tr('Tuần trước'), next: tr('Tuần sau') }
      : view === 'day'
        ? { prev: tr('Ngày trước'), next: tr('Ngày sau') }
        : { prev: tr('Tháng trước'), next: tr('Tháng sau') };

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
      notify(exists ? tr('Đã cập nhật sự kiện.') : tr('Đã thêm sự kiện mới.'));
    } catch (error) {
      notify(
        getApiErrorMessage(error, tr('Không thể lưu sự kiện. Vui lòng kiểm tra lại và thử lại.')),
      );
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
        state: { flashToast: exists ? tr('Đã cập nhật sự kiện.') : tr('Đã thêm sự kiện mới.') },
      });
    } catch (error) {
      notify(
        getApiErrorMessage(error, tr('Không thể lưu sự kiện. Vui lòng kiểm tra lại và thử lại.')),
      );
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
        error: getApiErrorMessage(
          error,
          tr('Milo chưa lập được kế hoạch lúc này. Vui lòng thử lại.'),
        ),
      });
    }
  };

  const cancelHolidayPlan = () => {
    planRequestRef.current += 1;
    setPlanState(null);
  };

  const agendaEvents = useMemo(() => filteredEvents.slice().sort(compareEvents), [filteredEvents]);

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
          label={tr('Đang tải lịch & sự kiện…')}
        />
      ) : (
        <div className="space-y-5">
          <section aria-labelledby="calendar-page-heading" className="ledger-rule">
            {/* The description spans the full width under the h1 and actions, so it stays on one line. */}
            <div className="grid gap-x-6 gap-y-1 lg:grid-cols-[minmax(0,1fr)_auto]">
              <h1
                id="calendar-page-heading"
                className="font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[28px]"
              >
                {tr('Lịch & Sự kiện')}
              </h1>
              <p className="text-sm leading-5 text-text-secondary lg:col-span-2 lg:row-start-2">
                {tr(
                  'Sắp xếp sự kiện, chuyến đi và cột mốc quan trọng, kèm chi phí dự kiến, checklist và lời nhắc để bạn không bỏ lỡ.',
                )}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2 lg:col-start-2 lg:row-start-1 lg:mt-0">
                <Button
                  type="button"
                  {...prefetchEventDialog}
                  onClick={() => {
                    openCreate(view === 'day' ? focusDate : undefined);
                  }}
                >
                  <Plus className="size-4 max-sm:hidden" aria-hidden="true" />
                  {tr('Thêm sự kiện')}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setDraftDialogOpen(true);
                  }}
                >
                  <MessageCircle className="size-4 max-sm:hidden" aria-hidden="true" />
                  {tr('Tạo bằng trợ lý')}
                </Button>
                <Button asChild variant="ghost" className="max-sm:px-3.5">
                  <Link to="/shopping">
                    <ShoppingBag className="size-4 sm:hidden" aria-hidden="true" />
                    <span className="max-sm:sr-only">{tr('Danh sách mua sắm')}</span>
                  </Link>
                </Button>
              </div>
            </div>
          </section>

          <PageGuide
            id="calendar"
            summary={tr(
              'Lên lịch sự kiện, chuyến đi và ngày lễ kèm chi phí dự kiến, checklist và lời nhắc. Chi phí dự kiến chỉ là kế hoạch, không trừ vào số dư.',
            )}
            steps={[
              tr(
                'Tạo sự kiện bằng “Thêm sự kiện”, bấm vào một ngày trên lịch, hoặc “Tạo bằng trợ lý” để mô tả bằng lời rồi kiểm tra bản nháp trước khi lưu.',
              ),
              tr(
                'Mở một sự kiện để thêm từng khoản chi phí dự kiến. Ô “Chi phí dự kiến” ở trên cộng các khoản của những sự kiện đang lên kế hoạch hoặc hoãn lại.',
              ),
              tr(
                'Khi đã chi tiền, dùng “Tạo giao dịch” trên khoản đó để ghi khoản chi thật (trừ vào số dư), hoặc “Liên kết giao dịch có sẵn” nếu bạn đã ghi trước.',
              ),
              tr(
                'Chọn “Nhắc trước” khi tạo sự kiện: đến lúc đó FinMate gửi thông báo “Sự kiện sắp tới”. Sự kiện đã hoàn thành hoặc đã huỷ không được nhắc.',
              ),
              tr(
                'Ngày lễ và sinh nhật: Milo tự thêm ngày lễ Việt Nam vào lịch trước một năm, kèm sinh nhật của bạn nếu đã nhập ngày sinh ở Cài đặt → Hồ sơ. Sự kiện nào bạn xoá sẽ không bị thêm lại; muốn thêm lại ngày lễ thì dùng thẻ “Ngày lễ Việt Nam”.',
              ),
            ]}
          />

          <SummaryPanel
            label={tr('Tổng quan lịch và sự kiện')}
            figures={[
              {
                label: tr('Chi phí dự kiến'),
                value: formatVnd(plannedCost),
                hint: tr('Từ các sự kiện đang lên kế hoạch.'),
              },
              {
                label: tr('Sự kiện tháng {0}', monthParts.month),
                value: String(monthEvents.length),
                hint: tr(
                  '{0} sự kiện đang theo dõi',
                  monthEvents.filter((event) => event.status !== 'CANCELLED').length,
                ),
              },
              {
                label: tr('Sự kiện sắp tới'),
                value: String(upcomingEvents.length),
                hint: tr('Chưa hoàn thành hoặc chưa huỷ.'),
              },
              {
                label: 'Checklist',
                value: `${checklistTotals.done}/${checklistTotals.total}`,
                hint: tr('{0}% việc đã hoàn thành', checklistTotals.pct),
                progress: { pct: checklistTotals.pct, label: tr('Tiến độ checklist sự kiện') },
              },
            ]}
          />

          <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(280px,330px)]">
            <section
              aria-label={tr('Lịch sự kiện')}
              className="rounded-card border border-border bg-card p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-1 gap-y-2">
                <h2 className="font-display text-[16px] font-bold leading-6 tracking-[-0.015em] text-navy-950">
                  {periodTitle}
                </h2>
                <div
                  role="group"
                  aria-label={tr('Điều hướng thời gian')}
                  className="flex items-center gap-1 sm:gap-1.5"
                >
                  <button
                    type="button"
                    aria-label={navLabels.prev}
                    onClick={() => {
                      shiftPeriod(-1);
                    }}
                    className="flex size-11 items-center justify-center rounded-control border border-border bg-card text-text-secondary transition-colors hover:bg-surface-hover hover:text-navy-950 lg:size-10"
                  >
                    <ChevronLeft className="size-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={goToday}
                    className="h-11 rounded-control border border-border bg-card px-1.5 text-[11.5px] sm:px-3 font-semibold text-text-secondary transition-colors hover:bg-surface-hover hover:text-navy-950 lg:h-10"
                  >
                    {tr('Hôm nay')}
                  </button>
                  <button
                    type="button"
                    aria-label={navLabels.next}
                    onClick={() => {
                      shiftPeriod(1);
                    }}
                    className="flex size-11 items-center justify-center rounded-control border border-border bg-card text-text-secondary transition-colors hover:bg-surface-hover hover:text-navy-950 lg:size-10"
                  >
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <div
                  role="group"
                  aria-label={tr('Chế độ xem lịch')}
                  className="flex items-center gap-1 rounded-inner border border-border bg-surface-subtle p-1 max-sm:w-full"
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
                          'h-11 rounded-control px-3 text-[12px] font-semibold transition-colors max-sm:flex-1 lg:h-10',
                          active
                            ? 'bg-primary text-primary-foreground'
                            : 'text-text-secondary hover:bg-surface-hover hover:text-navy-950',
                        )}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2 max-sm:w-full">
                  <Select
                    aria-label={tr('Lọc theo danh mục')}
                    value={categoryFilter}
                    onChange={(event) => {
                      setCategoryFilter(event.target.value as 'ALL' | EventCategory);
                    }}
                    wrapperClassName="max-sm:flex-1 sm:w-[158px]"
                    className="text-[12px]"
                  >
                    <option value="ALL">{tr('Tất cả danh mục')}</option>
                    {EVENT_CATEGORY_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                  <Select
                    aria-label={tr('Lọc theo trạng thái')}
                    value={statusFilter}
                    onChange={(event) => {
                      setStatusFilter(event.target.value as 'ALL' | EventStatus);
                    }}
                    wrapperClassName="max-sm:flex-1 sm:w-[158px]"
                    className="text-[12px]"
                  >
                    <option value="ALL">{tr('Tất cả trạng thái')}</option>
                    {EVENT_STATUS_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              {view === 'month' ? (
                <>
                  <table
                    aria-label={tr('Lịch tháng {0} năm {1}', monthParts.month, monthParts.year)}
                    className="mt-3 w-full table-fixed border-separate border-spacing-0.5 sm:border-spacing-1"
                  >
                    <thead>
                      <tr>
                        {WEEKDAYS.map((weekday) => (
                          <th
                            key={weekday}
                            scope="col"
                            className="pb-1 text-center text-[11px] font-semibold text-text-tertiary"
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
                                    'flex min-h-14 flex-col rounded-inner border sm:min-h-[76px] sm:p-1',
                                    inMonth
                                      ? 'border-border bg-card'
                                      : 'border-transparent bg-surface-subtle/60',
                                    isToday && 'border-primary ring-1 ring-primary/30',
                                  )}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        openCreate(date);
                                      }}
                                      aria-label={tr('Thêm sự kiện ngày {0}', formatDateVi(date))}
                                      title={tr('Thêm sự kiện vào ngày này')}
                                      className={cn(
                                        'flex h-11 w-full items-center justify-center rounded-control text-[11px] font-bold tabular-nums transition-colors sm:w-11 lg:size-10',
                                        isToday
                                          ? 'bg-primary text-primary-foreground'
                                          : inMonth
                                            ? 'text-navy-950 hover:bg-surface-hover'
                                            : 'text-text-tertiary hover:bg-surface-hover',
                                      )}
                                    >
                                      {dayNumber}
                                    </button>
                                    {dayEvents.length > 0 ? (
                                      <span className="pr-1 text-[11px] font-semibold tabular-nums text-text-tertiary max-sm:hidden">
                                        {dayEvents.length}
                                      </span>
                                    ) : null}
                                  </div>

                                  {/* Below sm a title cannot fit a cell: colour bars here, titles in the list below. */}
                                  <div className="space-y-1 max-sm:px-1 max-sm:pb-1">
                                    {dayEvents.slice(0, 3).map((event) => (
                                      <Link
                                        key={`${date}-${event.id}`}
                                        to={`/events/${event.id}`}
                                        className={cn(
                                          'block truncate rounded-control border px-1.5 py-1 text-[11px] font-semibold leading-4 transition-colors hover:border-current max-sm:h-2 max-sm:border-0 max-sm:bg-current max-sm:p-0 max-sm:indent-[-999px]',
                                          eventChipClass(event),
                                        )}
                                        title={`${event.title} · ${formatEventWhen(event)}`}
                                      >
                                        {event.allDay ? '' : `${event.startTime} `}
                                        {event.title}
                                      </Link>
                                    ))}
                                    {dayEvents.length > 3 ? (
                                      <p className="truncate px-1 text-[11px] font-semibold text-text-tertiary">
                                        {tr('+{0} sự kiện', dayEvents.length - 3)}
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
                  <ul
                    aria-label={tr('Sự kiện trong tháng {0}', monthParts.month)}
                    className="mt-2 divide-y divide-border sm:hidden"
                  >
                    {agendaEvents
                      .filter((event) => event.startDate <= monthEnd && event.endDate >= monthStart)
                      .map((event) => (
                        <li key={event.id}>
                          <EventRow event={event} detail={formatEventWhen(event)} />
                        </li>
                      ))}
                  </ul>
                </>
              ) : null}

              {view === 'week' ? (
                <div
                  aria-label={tr('Lịch tuần {0}', periodTitle)}
                  className="mt-4 grid gap-2 md:grid-cols-7"
                >
                  {weekDays.map((date) => {
                    const dayEvents = eventsOnDate(filteredEvents, date);
                    const isToday = date === today;
                    return (
                      <div
                        key={date}
                        className={cn(
                          'flex flex-col rounded-inner border p-2 md:min-h-[150px]',
                          isToday
                            ? 'border-primary bg-card ring-1 ring-primary/30'
                            : 'border-border bg-card',
                        )}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <div>
                            <p className="text-[11px] font-semibold text-text-tertiary">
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
                            aria-label={tr('Thêm sự kiện ngày {0}', formatDateVi(date))}
                            className="flex size-11 items-center justify-center rounded-control text-text-tertiary transition-colors hover:bg-surface-hover hover:text-navy-950 lg:size-10"
                          >
                            <Plus className="size-3.5" aria-hidden="true" />
                          </button>
                        </div>
                        <div className="mt-2 space-y-1.5">
                          {dayEvents.length === 0 ? (
                            <p className="text-[11px] text-text-tertiary">{tr('Trống')}</p>
                          ) : (
                            dayEvents.map((event) => (
                              <Link
                                key={event.id}
                                to={`/events/${event.id}`}
                                className={cn(
                                  'block rounded-control border px-2 py-1.5 text-[11px] font-semibold leading-4 transition-colors hover:border-current',
                                  eventChipClass(event),
                                )}
                              >
                                <span className="block truncate">{event.title}</span>
                                <span className="block font-medium">
                                  {event.allDay ? tr('Cả ngày') : event.startTime}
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
                      <p className="text-[11px] font-semibold text-text-secondary">
                        {weekdayShortVi(focusDate)} · {formatDateVi(focusDate)}
                      </p>
                      <p className="mt-0.5 text-[12px] text-text-secondary">
                        {tr(
                          '{0} sự kiện trong ngày',
                          eventsOnDate(filteredEvents, focusDate).length,
                        )}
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
                      {tr('Thêm vào ngày này')}
                    </Button>
                  </div>
                  <ul className="mt-3 divide-y divide-border">
                    {eventsOnDate(filteredEvents, focusDate).length === 0 ? (
                      <li className="rounded-inner border border-dashed border-border-strong px-4 py-8 text-center text-[12.5px] text-text-secondary">
                        {tr('Chưa có sự kiện nào trong ngày này.')}
                      </li>
                    ) : (
                      eventsOnDate(filteredEvents, focusDate).map((event) => (
                        <li key={event.id}>
                          <Link
                            to={`/events/${event.id}`}
                            className="flex items-start gap-3 px-1 py-3 transition-colors hover:bg-surface-hover"
                          >
                            <span
                              className={cn(
                                'flex size-10 shrink-0 items-center justify-center rounded-inner text-[11px] font-bold tabular-nums',
                                EVENT_PALETTES[event.category].tile,
                              )}
                            >
                              {event.allDay ? tr('Cả ngày') : event.startTime}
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
                                    'rounded-control border px-2 py-0.5 text-[11px] font-semibold',
                                    EVENT_PALETTES[event.category].chip,
                                  )}
                                >
                                  {EVENT_CATEGORY_LABELS[event.category]}
                                </span>
                                <span
                                  className={cn(
                                    'rounded-control border px-2 py-0.5 text-[11px] font-semibold',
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
                <ul className="mt-4 divide-y divide-border">
                  {agendaEvents.length === 0 ? (
                    <li className="rounded-inner border border-dashed border-border-strong px-4 py-8 text-center text-[12.5px] text-text-secondary">
                      {filtersActive ? (
                        <>
                          <p>{tr('Không có sự kiện nào khớp bộ lọc hiện tại.')}</p>
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            className="mt-3"
                            onClick={resetFilters}
                          >
                            {tr('Xoá bộ lọc')}
                          </Button>
                        </>
                      ) : (
                        <>
                          <p>
                            {tr(
                              'Chưa có sự kiện nào. Tạo sự kiện đầu tiên hoặc thêm ngày lễ từ thẻ “Ngày lễ Việt Nam” ở dưới.',
                            )}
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
                            {tr('Tạo sự kiện đầu tiên')}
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
                              'flex flex-wrap items-center gap-3 px-1 py-3 transition-colors hover:bg-surface-hover sm:flex-nowrap',
                              (isPast || event.status === 'CANCELLED') && 'opacity-65',
                            )}
                          >
                            <span
                              className={cn(
                                'flex size-12 shrink-0 flex-col items-center justify-center rounded-inner leading-none',
                                EVENT_PALETTES[event.category].tile,
                              )}
                            >
                              <span className="text-[11px] font-semibold">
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
                                    'rounded-control border px-2 py-0.5 text-[11px] font-semibold',
                                    EVENT_PALETTES[event.category].chip,
                                  )}
                                >
                                  {EVENT_CATEGORY_LABELS[event.category]}
                                </span>
                                <span
                                  className={cn(
                                    'rounded-control border px-2 py-0.5 text-[11px] font-semibold',
                                    eventStatusChip(event.status),
                                  )}
                                >
                                  {EVENT_STATUS_LABELS[event.status]}
                                </span>
                              </div>
                            </div>
                            <div className="ml-auto shrink-0 text-right">
                              <p className="text-[11px] text-text-tertiary">{tr('Dự kiến')}</p>
                              <p className="mt-0.5 font-display text-[13px] font-bold text-navy-950 tabular-nums">
                                {formatVnd(
                                  event.costLines.reduce(
                                    (sum, line) => sum + line.plannedAmount,
                                    0,
                                  ),
                                )}
                              </p>
                              <p className="mt-0.5 text-[11px] font-medium text-text-secondary">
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
                    {tr(
                      'Không có sự kiện nào khớp bộ lọc hiện tại. Hãy đổi bộ lọc hoặc thêm sự kiện mới.',
                    )}
                  </p>
                  <Button type="button" size="sm" variant="secondary" onClick={resetFilters}>
                    {tr('Xoá bộ lọc')}
                  </Button>
                </div>
              ) : view === 'month' && !filtersActive && monthEvents.length === 0 ? (
                // DESIGN_SYSTEM §9.7 "no events in period" helper strip.
                <p className="mt-3 rounded-inner border border-dashed border-border-strong bg-surface-subtle px-3 py-2.5 text-[12px] leading-5 text-text-secondary">
                  {tr(
                    'Chưa có sự kiện trong tháng {0}. Chạm vào một ngày để lên kế hoạch',
                    monthParts.month,
                  )}
                </p>
              ) : null}
            </section>

            <aside className="grid items-start gap-5 md:grid-cols-2 xl:grid-cols-1">
              <section
                aria-labelledby="calendar-upcoming-heading"
                className="rounded-card border border-border bg-card p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2
                    id="calendar-upcoming-heading"
                    className="font-display text-[15px] font-bold text-navy-950"
                  >
                    {tr('Sự kiện sắp tới')}
                  </h2>
                  <span className="rounded-control bg-surface-track px-2 py-0.5 text-[11px] font-semibold tabular-nums text-text-secondary">
                    {upcomingEvents.length}
                  </span>
                </div>

                {upcomingEvents.length === 0 ? (
                  <div className="mt-3 rounded-inner border border-dashed border-border-strong bg-surface-subtle px-3 py-3 text-center">
                    <img
                      src="/milo/SLEEPING.webp"
                      alt={tr('Milo đang ngủ')}
                      width={56}
                      height={56}
                      draggable={false}
                      decoding="async"
                      className="mx-auto size-14 object-contain"
                    />
                    <p className="mt-1 text-[12px] leading-5 text-text-secondary">
                      {tr('Chưa có sự kiện nào sắp tới.')}
                    </p>
                    {holidaySuggestions.length > 0 ? (
                      <div className="mt-2.5">
                        <p className="text-[11px] font-semibold text-navy-950">
                          {tr('Gợi ý thêm nhanh dịp lễ:')}
                        </p>
                        <div className="mt-1.5 flex flex-wrap justify-center gap-1.5">
                          {holidaySuggestions.slice(0, 3).map((holiday) => (
                            <button
                              key={holiday.key}
                              type="button"
                              onClick={() => {
                                openHolidayQuickAdd(holiday);
                              }}
                              aria-label={tr(
                                'Thêm nhanh {0} vào ngày {1}',
                                holiday.title,
                                formatDateVi(holiday.date),
                              )}
                              className="inline-flex h-11 items-center rounded-control border border-border bg-card px-3 text-[11px] font-medium text-text-secondary transition-colors hover:bg-surface-hover hover:text-navy-950 lg:h-10"
                            >
                              {holiday.title} · {formatDateVi(holiday.date)}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <ul className="mt-2 divide-y divide-border">
                    {upcomingEvents.slice(0, 5).map((event) => (
                      <li key={event.id}>
                        <EventRow
                          event={event}
                          detail={`${formatDateVi(event.startDate)} · ${formatDaysUntil(event, today)}`}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section
                aria-labelledby="calendar-legend-heading"
                className="rounded-card border border-border bg-card p-4"
              >
                <h2
                  id="calendar-legend-heading"
                  className="font-display text-[15px] font-bold text-navy-950"
                >
                  {tr('Màu theo danh mục')}
                </h2>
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
                <p className="mt-3 border-t border-border pt-3 text-[12px] leading-4 text-text-secondary">
                  {tr(
                    'Nhắc lịch dùng thông báo trong ứng dụng. Chi phí sự kiện chỉ là kế hoạch, không trừ vào số dư.',
                  )}
                </p>
              </section>
            </aside>
          </div>

          <section
            aria-labelledby="calendar-holidays-heading"
            className="rounded-card border border-border bg-card p-4 sm:p-5"
          >
            <h2
              id="calendar-holidays-heading"
              className="font-display text-[16px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
            >
              {tr('Milo gợi ý dịp lễ sắp tới')}
            </h2>
            <p className="mt-0.5 text-[12.5px] leading-5 text-text-secondary">
              {tr(
                'Milo tự thêm các dịp lễ (ngày Dương lịch và Âm lịch được tính chính xác) vào lịch của bạn trước một năm. Bấm “Milo lập kế hoạch” để có ngân sách và checklist gợi ý.',
              )}
            </p>

            {holidaysLoading ? (
              <p className="mt-3 text-[12.5px] text-text-secondary">
                {tr('Milo đang tìm các dịp lễ sắp tới…')}
              </p>
            ) : holidaysError ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-inner border border-dashed border-border-strong bg-surface-subtle px-3 py-2.5">
                <p className="text-[12.5px] text-text-secondary">{holidaysError}</p>
                <Button type="button" size="sm" variant="secondary" onClick={retryHolidays}>
                  {tr('Thử lại')}
                </Button>
              </div>
            ) : upcomingHolidayCards.length === 0 ? (
              <p className="mt-3 text-[12.5px] leading-5 text-text-secondary">
                {tr('Không có dịp lễ nào trong khoảng tới. Bạn vẫn có thể tự thêm sự kiện mới.')}
              </p>
            ) : (
              <ul className="mt-3 grid gap-x-8 lg:grid-cols-2">
                {upcomingHolidayCards.map((holiday) => (
                  <li key={holiday.key} className="border-t border-border">
                    <article
                      aria-label={holiday.title}
                      className="flex flex-col gap-2 py-3 md:flex-row md:items-center md:gap-3"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <img
                          src={MILO_IMAGES[holiday.miloMood]}
                          alt={MILO_ALT_TEXT[holiday.miloMood]}
                          width={40}
                          height={40}
                          draggable={false}
                          decoding="async"
                          className="size-10 shrink-0 object-contain"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-[13.5px] font-semibold leading-5 text-navy-950">
                            {holiday.title}
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] leading-4 text-text-secondary">
                            <span className="tabular-nums">
                              {formatDateVi(holiday.date)}
                              {holiday.lunarLabel ? ` · ${holiday.lunarLabel}` : ''}
                            </span>
                            <span className="font-semibold text-navy-950">
                              {formatHolidayCountdown(holiday.daysUntil)}
                            </span>
                            <span
                              className={cn(
                                'rounded-control border px-2 py-0.5 text-[11px] font-semibold',
                                EVENT_PALETTES[holiday.category].chip,
                              )}
                            >
                              {EVENT_CATEGORY_LABELS[holiday.category]}
                            </span>
                            {holiday.isAdded || hiddenHolidayKeys.has(holiday.key) ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-success-text">
                                <CalendarCheck className="size-3.5" aria-hidden="true" />
                                {tr('Đã có trong lịch')}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2 pl-[52px] md:pl-0 lg:flex-col lg:items-stretch 2xl:flex-row">
                        {holiday.isAdded || hiddenHolidayKeys.has(holiday.key) ? null : (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              openHolidayQuickAdd(holiday);
                            }}
                          >
                            <Plus className="size-3.5" aria-hidden="true" />
                            {tr('Thêm nhanh')}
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
                          <Lightbulb className="size-3.5" aria-hidden="true" />
                          {tr('Milo lập kế hoạch')}
                        </Button>
                      </div>
                    </article>
                  </li>
                ))}
              </ul>
            )}

            {planState?.status === 'loading' ? (
              <div className="mt-3 border-t border-border pt-3">
                <MiloLoader
                  variant="chat"
                  message={tr('Milo đang tính ngân sách & checklist...')}
                />
              </div>
            ) : null}

            {planState?.status === 'error' ? (
              <div
                role="alert"
                className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-inner border border-danger/30 bg-danger-bg px-3.5 py-2.5"
              >
                <p className="text-[12.5px] text-danger-text">{planState.error}</p>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    void handlePlanHoliday(planState.holiday);
                  }}
                >
                  {tr('Thử lại')}
                </Button>
              </div>
            ) : null}

            {planState?.status === 'ready' ? (
              <section
                aria-label={tr('Kế hoạch Milo cho {0}', planState.holiday.title)}
                className="mt-3 rounded-inner border border-border bg-surface-subtle p-3.5"
              >
                <div className="flex items-start gap-3">
                  <img
                    src={MILO_IMAGES[planState.plan.miloMood]}
                    alt={MILO_ALT_TEXT[planState.plan.miloMood]}
                    width={48}
                    height={48}
                    draggable={false}
                    decoding="async"
                    className="size-12 shrink-0 object-contain"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold text-navy-950">
                      {tr('Kế hoạch của Milo · {0}', planState.holiday.title)}
                    </p>
                    <p className="mt-1 text-[12.5px] leading-5 text-text-secondary">
                      {planState.plan.miloAdvice}
                    </p>
                  </div>
                </div>

                <dl className="mt-3 divide-y divide-border border-y border-border text-[12.5px] leading-5">
                  <div className="flex justify-between gap-3 py-2">
                    <dt className="text-text-secondary">{tr('Ngân sách gợi ý')}</dt>
                    <dd className="font-semibold tabular-nums text-navy-950">
                      {formatVnd(moneyStringToNumber(planState.plan.suggestedBudget))}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 py-2">
                    <dt className="text-text-secondary">{tr('Tiết kiệm mỗi tuần')}</dt>
                    <dd className="font-semibold tabular-nums text-navy-950">
                      {formatVnd(moneyStringToNumber(planState.plan.weeklySavingTarget))}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 py-2">
                    <dt className="text-text-secondary">{tr('Ngày diễn ra')}</dt>
                    <dd className="font-semibold tabular-nums text-navy-950">
                      {formatDateVi(planState.plan.date)}
                    </dd>
                  </div>
                </dl>

                <p className="mt-3 text-[12.5px] font-semibold text-navy-950">
                  {tr('Checklist gợi ý')}
                </p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[12.5px] leading-5 text-text-secondary">
                  {planState.plan.checklist.map((item, index) => (
                    <li key={`${planState.holiday.key}-plan-${index}`}>{item}</li>
                  ))}
                </ul>

                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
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
                    {plannedHolidayEvent ? tr('Áp dụng vào sự kiện') : tr('Áp dụng & Tạo sự kiện')}
                  </Button>
                  <Button type="button" size="sm" variant="secondary" onClick={cancelHolidayPlan}>
                    {tr('Huỷ')}
                  </Button>
                  <p className="text-[12px] leading-4 text-text-secondary">
                    {tr('Bạn sẽ xem lại và có thể chỉnh sửa trước khi lưu vào lịch.')}
                  </p>
                </div>
              </section>
            ) : null}
          </section>

          <HolidayCatalogCard key={monthParts.year} year={monthParts.year} notify={notify} />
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
            notify(tr('Đã tạo sự kiện'));
          }}
        />
      ) : null}

      <Toast message={toast?.message ?? null} />
    </AppShell>
  );
}
