import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlarmClock,
  ArrowLeft,
  ArrowUpRight,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Clock,
  Gift,
  Heart,
  ListChecks,
  MapPin,
  Pencil,
  Plane,
  Plus,
  ReceiptText,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Trash2,
  UserRound,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { DEFAULT_TIMEZONE, type CategoryDto } from '@finmate/contracts';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { AppShell } from '@/components/layout/AppShell';
import { DataLoadState } from '@/components/layout/DataLoadState';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { InfoTooltip } from '@/components/ui/info-tooltip';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import { AttachmentsSection } from '@/features/attachments/AttachmentsSection';
import { useAuth } from '@/features/auth/auth-context';
import { shellData } from '@/features/dashboard/shell-data';
import { formatVnd } from '@/features/dashboard/format';
import { FieldError } from '@/features/goals/components/FieldError';
import { Modal } from '@/features/goals/components/Modal';
import { ProgressRing } from '@/features/goals/components/ProgressRing';
import { SummaryTile } from '@/features/goals/components/SummaryTile';
import { Toast } from '@/features/goals/components/Toast';
import { SHOPPING_STATUS_LABELS } from '@/features/shopping/types';
import { useShopping } from '@/features/shopping/useShopping';
import { apiRequest, getApiErrorMessage } from '@/lib/api-client';
import { intentPrefetch } from '@/lib/lazy-component';
import { createPreviewId } from '@/lib/preview-id';
import { USE_PREVIEW_STORES } from '@/lib/runtime-mode';
import { cn } from '@/lib/utils';
import { CostLineTransactionActions } from './components/CostLineTransactionActions';
import { LazyEventFormDialog, preloadEventFormDialog } from './components/EventFormDialog.lazy';
import { eventCostsAfterAdding } from './cost-preview';
import {
  formatDateVi,
  formatDaysUntil,
  formatEventWhen,
  formatScheduleRange,
  isValidDateKey,
  isValidTime,
  todayDateKey,
} from './date-utils';
import { EVENT_PALETTES, eventStatusChip } from './event-styles';
import {
  EVENT_CATEGORY_LABELS,
  EVENT_REMINDER_LABELS,
  EVENT_STATUS_LABELS,
  type CalendarEvent,
  type EventCategory,
  type EventStatus,
} from './types';
import { useCalendar } from './useCalendar';

interface ToastState {
  id: number;
  message: string;
}

const CATEGORY_ICONS: Record<EventCategory, LucideIcon> = {
  HOLIDAY: Sparkles,
  BIRTHDAY: Gift,
  ANNIVERSARY: Heart,
  TRAVEL: Plane,
  APPOINTMENT: Clock,
  DEADLINE: AlarmClock,
  PERSONAL: UserRound,
  OTHER: CalendarDays,
};

const prefetchEventDialog = intentPrefetch(preloadEventFormDialog);

/** `/events/:id` — event overview, cost breakdown, checklist, schedule, linked shopping and notes. */
export function EventDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data, save, isLoading, loadError, retry } = useCalendar();
  const {
    data: shoppingData,
    save: saveShopping,
    refresh: refreshShopping,
    isLoading: shoppingLoading,
    loadError: shoppingError,
    retry: retryShopping,
  } = useShopping();
  const today = todayDateKey();
  const pageLoading = isLoading || shoppingLoading;
  const pageError = loadError ?? shoppingError;
  const retryPage = () => {
    if (loadError) retry();
    if (shoppingError) retryShopping();
  };

  const event = useMemo(
    () => data.events.find((entry) => entry.id === id) ?? null,
    [data.events, id],
  );
  const linkedShoppingItems = useMemo(
    () => shoppingData.items.filter((item) => item.eventId === id),
    [shoppingData.items, id],
  );

  const flashToast = (location.state as { flashToast?: string } | null)?.flashToast;
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(() =>
    flashToast ? { id: 1, message: flashToast } : null,
  );

  const expenseCategoriesQuery = useQuery({
    queryKey: ['categories', 'EXPENSE'],
    queryFn: () =>
      apiRequest<{ data: CategoryDto[] }>('/categories', { query: { kind: 'EXPENSE' } }),
    enabled: !USE_PREVIEW_STORES,
    staleTime: 30_000,
  });
  const expenseCategories = (expenseCategoriesQuery.data?.data ?? [])
    .filter((category) => !category.isArchived)
    .map((category) => ({ value: category.id, label: category.name }));

  const [costTitle, setCostTitle] = useState('');
  const [costCategory, setCostCategory] = useState('');
  const [costCategoryId, setCostCategoryId] = useState('');
  const [costDigits, setCostDigits] = useState('');
  const [costErrors, setCostErrors] = useState<{ title?: string; amount?: string }>({});

  const [checkTitle, setCheckTitle] = useState('');
  const [checkError, setCheckError] = useState<string | undefined>(undefined);

  const [scheduleTitle, setScheduleTitle] = useState('');
  const [scheduleDate, setScheduleDate] = useState(event?.startDate ?? today);
  const [scheduleTime, setScheduleTime] = useState('09:00');
  const [scheduleEndTime, setScheduleEndTime] = useState('');
  const [scheduleLocation, setScheduleLocation] = useState('');
  const [scheduleError, setScheduleError] = useState<string | undefined>(undefined);

  useEffect(() => {
    document.title = event ? `${event.title} · FinMate` : 'Sự kiện · FinMate';
  }, [event]);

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

  const persist = async (next: CalendarEvent, message: string): Promise<boolean> => {
    try {
      await save({
        events: data.events.map((entry) => (entry.id === next.id ? next : entry)),
      });
      notify(message);
      return true;
    } catch (error) {
      notify(getApiErrorMessage(error, 'Không thể lưu thay đổi. Vui lòng thử lại.'));
      return false;
    }
  };

  if (pageLoading || pageError) {
    return (
      <AppShell
        profile={{ displayName: user?.displayName ?? shellData.fallbackName }}
        asOfDate={shellData.asOfDate}
        notifications={shellData.notifications}
        notify={notify}
      >
        <DataLoadState
          loading={pageLoading}
          error={pageError}
          onRetry={retryPage}
          label="Đang tải sự kiện…"
        />
      </AppShell>
    );
  }

  if (!event) {
    return (
      <AppShell
        profile={{ displayName: user?.displayName ?? shellData.fallbackName }}
        asOfDate={shellData.asOfDate}
        notifications={shellData.notifications}
        notify={notify}
      >
        <div className="mx-auto max-w-3xl rounded-card border border-border bg-card px-6 py-10 text-center shadow-card">
          <span
            aria-hidden="true"
            className="mx-auto flex size-12 items-center justify-center rounded-inner bg-warning-bg text-warning-text"
          >
            <CalendarDays className="size-6" strokeWidth={2} />
          </span>
          <h1 className="mt-3 font-display text-[20px] font-bold text-navy-950">
            Không tìm thấy sự kiện
          </h1>
          <p className="mx-auto mt-1 max-w-md text-[12.5px] leading-5 text-text-secondary">
            Sự kiện này có thể đã bị xoá hoặc không thuộc tài khoản hiện tại.
          </p>
          <Link
            to="/calendar"
            className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-control bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Về Lịch &amp; Sự kiện
          </Link>
        </div>
        <Toast message={toast?.message ?? null} />
      </AppShell>
    );
  }

  const palette = EVENT_PALETTES[event.category];
  const CategoryIcon = CATEGORY_ICONS[event.category];
  const estimatedTotal = event.costLines.reduce((sum, line) => sum + line.plannedAmount, 0);
  const actualTotal = event.costLines.reduce((sum, line) => sum + line.actualAmount, 0);
  const variance = estimatedTotal - actualTotal;
  const utilizationPct = estimatedTotal > 0 ? Math.round((actualTotal / estimatedTotal) * 100) : 0;
  const costAmount = Number(costDigits);
  const costPreview =
    Number.isSafeInteger(costAmount) && costAmount > 0 && costAmount <= 1_000_000_000_000
      ? eventCostsAfterAdding(event.costLines, costAmount)
      : null;
  // One message covers the whole schedule form, so every input points at it.
  const scheduleDescribedBy = scheduleError ? 'schedule-error' : undefined;
  const checklistDone = event.checklist.filter((item) => item.done).length;
  const checklistTotal = event.checklist.length;
  const checklistPct = checklistTotal > 0 ? Math.round((checklistDone / checklistTotal) * 100) : 0;
  const shoppingPlannedItems = linkedShoppingItems.filter((item) => item.status === 'PLANNED');
  const shoppingPlannedTotal = shoppingPlannedItems.reduce(
    (sum, item) => sum + item.estimatedPrice,
    0,
  );
  const shoppingPurchasedItems = linkedShoppingItems.filter((item) => item.status === 'PURCHASED');
  const shoppingPurchasedTotal = shoppingPurchasedItems.reduce(
    (sum, item) => sum + (item.actualPrice ?? item.estimatedPrice),
    0,
  );

  const setStatus = (status: EventStatus) => {
    void persist(
      { ...event, status },
      `Đã chuyển trạng thái sự kiện sang “${EVENT_STATUS_LABELS[status]}”.`,
    );
  };

  const handleDelete = async () => {
    try {
      await save({ events: data.events.filter((entry) => entry.id !== event.id) });
      if (linkedShoppingItems.length > 0) {
        if (USE_PREVIEW_STORES) {
          await saveShopping({
            items: shoppingData.items.map((item) =>
              item.eventId === event.id ? { ...item, eventId: null, eventCostLineId: null } : item,
            ),
          });
        } else {
          // The API detaches linked shopping items when an event is deleted.
          await refreshShopping();
        }
      }
      const message =
        linkedShoppingItems.length > 0
          ? `Đã xoá sự kiện “${event.title}”. Các món mua sắm liên quan vẫn được giữ lại.`
          : `Đã xoá sự kiện “${event.title}”.`;
      navigate('/calendar', { state: { flashToast: message } });
    } catch (error) {
      notify(getApiErrorMessage(error, 'Không thể xoá sự kiện. Vui lòng thử lại.'));
    }
  };

  const handleAddCost = async (submitEvent: FormEvent<HTMLFormElement>) => {
    submitEvent.preventDefault();
    const errors: { title?: string; amount?: string } = {};
    const trimmed = costTitle.trim();
    const amount = Number(costDigits);
    if (!trimmed) errors.title = 'Nhập tên khoản chi.';
    if (!costDigits || !Number.isFinite(amount) || amount <= 0) {
      errors.amount = 'Nhập số tiền dự kiến lớn hơn 0đ.';
    } else if (amount > 1_000_000_000_000) {
      errors.amount = 'Số tiền tối đa là 1.000.000.000.000đ.';
    }
    setCostErrors(errors);
    if (Object.keys(errors).length > 0) return;
    const selectedCategory = expenseCategories.find((option) => option.value === costCategoryId);
    const categoryFields = USE_PREVIEW_STORES
      ? costCategory.trim()
        ? { category: costCategory.trim() }
        : {}
      : costCategoryId
        ? {
            categoryId: costCategoryId,
            ...(selectedCategory ? { category: selectedCategory.label } : {}),
          }
        : {};
    const saved = await persist(
      {
        ...event,
        costLines: [
          ...event.costLines,
          {
            id: createPreviewId('cost'),
            title: trimmed,
            ...categoryFields,
            plannedAmount: Math.round(amount),
            actualAmount: 0,
          },
        ],
      },
      'Đã thêm khoản chi phí dự kiến.',
    );
    if (!saved) return;
    setCostTitle('');
    setCostCategory('');
    setCostCategoryId('');
    setCostDigits('');
    setCostErrors({});
  };

  const handleDeleteCost = (lineId: string, title: string) => {
    void persist(
      { ...event, costLines: event.costLines.filter((line) => line.id !== lineId) },
      `Đã xoá khoản chi “${title}”.`,
    );
  };

  const handleAddChecklist = async (submitEvent: FormEvent<HTMLFormElement>) => {
    submitEvent.preventDefault();
    const trimmed = checkTitle.trim();
    if (!trimmed) {
      setCheckError('Nhập nội dung cần làm.');
      return;
    }
    setCheckError(undefined);
    const saved = await persist(
      {
        ...event,
        checklist: [
          ...event.checklist,
          { id: createPreviewId('chk'), title: trimmed, done: false },
        ],
      },
      'Đã thêm việc vào checklist.',
    );
    if (saved) setCheckTitle('');
  };

  const toggleChecklist = (itemId: string) => {
    const target = event.checklist.find((item) => item.id === itemId);
    if (!target) return;
    void persist(
      {
        ...event,
        checklist: event.checklist.map((item) =>
          item.id === itemId ? { ...item, done: !item.done } : item,
        ),
      },
      target.done ? `Đã bỏ đánh dấu “${target.title}”.` : `Đã hoàn thành “${target.title}”.`,
    );
  };

  const handleDeleteChecklist = (itemId: string) => {
    void persist(
      { ...event, checklist: event.checklist.filter((item) => item.id !== itemId) },
      'Đã xoá việc khỏi checklist.',
    );
  };

  const handleAddSchedule = async (submitEvent: FormEvent<HTMLFormElement>) => {
    submitEvent.preventDefault();
    const trimmed = scheduleTitle.trim();
    if (!trimmed) {
      setScheduleError('Nhập tên hoạt động.');
      return;
    }
    if (!isValidDateKey(scheduleDate) || !isValidTime(scheduleTime)) {
      setScheduleError('Chọn ngày và giờ bắt đầu hợp lệ.');
      return;
    }
    if (scheduleEndTime && !isValidTime(scheduleEndTime)) {
      setScheduleError('Giờ kết thúc không hợp lệ.');
      return;
    }
    if (scheduleEndTime && scheduleEndTime < scheduleTime) {
      setScheduleError('Giờ kết thúc phải sau hoặc bằng giờ bắt đầu.');
      return;
    }
    setScheduleError(undefined);
    const start = `${scheduleDate}T${scheduleTime}`;
    const saved = await persist(
      {
        ...event,
        schedule: [
          ...event.schedule,
          {
            id: createPreviewId('sch'),
            title: trimmed,
            start,
            ...(scheduleEndTime ? { end: `${scheduleDate}T${scheduleEndTime}` } : {}),
            ...(scheduleLocation.trim() ? { location: scheduleLocation.trim() } : {}),
          },
        ].sort((a, b) => a.start.localeCompare(b.start)),
      },
      'Đã thêm hoạt động vào lịch trình.',
    );
    if (!saved) return;
    setScheduleTitle('');
    setScheduleLocation('');
    setScheduleEndTime('');
  };

  const handleDeleteSchedule = (itemId: string) => {
    void persist(
      { ...event, schedule: event.schedule.filter((item) => item.id !== itemId) },
      'Đã xoá hoạt động khỏi lịch trình.',
    );
  };

  return (
    <AppShell
      profile={{ displayName: user?.displayName ?? shellData.fallbackName }}
      asOfDate={shellData.asOfDate}
      notifications={shellData.notifications}
      notify={notify}
    >
      <div className="mx-auto max-w-6xl space-y-5">
        <Link
          to="/calendar"
          className="inline-flex items-center gap-1.5 rounded-control px-1 py-1 text-[12.5px] font-semibold text-text-secondary transition-colors hover:text-navy-950"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Quay lại Lịch &amp; Sự kiện
        </Link>

        <section
          aria-labelledby="event-detail-heading"
          className={cn(
            'relative overflow-hidden rounded-card border p-4 shadow-card sm:p-6',
            palette.heroBorder,
          )}
          style={{ backgroundImage: palette.heroBackground }}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 200 200"
            className="pointer-events-none absolute -right-12 -top-14 size-60 opacity-40"
          >
            <circle
              cx="100"
              cy="100"
              r="88"
              fill="none"
              stroke={palette.heroRing}
              strokeWidth="2"
            />
            <circle
              cx="100"
              cy="100"
              r="64"
              fill="none"
              stroke={palette.heroRing}
              strokeWidth="2"
            />
            <circle
              cx="100"
              cy="100"
              r="40"
              fill="none"
              stroke={palette.heroRing}
              strokeWidth="2"
            />
          </svg>

          <div className="relative">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={cn(
                      'rounded-pill border px-2 py-0.5 text-[10.5px] font-semibold',
                      palette.heroChip,
                    )}
                  >
                    {EVENT_CATEGORY_LABELS[event.category]}
                  </span>
                  <span
                    className={cn(
                      'rounded-pill border px-2 py-0.5 text-[10.5px] font-semibold',
                      eventStatusChip(event.status),
                    )}
                  >
                    {EVENT_STATUS_LABELS[event.status]}
                  </span>
                  <span className="rounded-pill border border-white/75 bg-white/65 px-2 py-0.5 text-[10.5px] font-semibold text-text-secondary">
                    Nhắc: {EVENT_REMINDER_LABELS[event.reminder]}
                  </span>
                </div>

                <div className="mt-2 flex items-start gap-2.5">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'flex size-10 shrink-0 items-center justify-center rounded-inner text-white shadow-[0_8px_18px_rgba(23,37,65,0.14)]',
                      palette.heroIcon,
                    )}
                  >
                    <CategoryIcon className="size-5" strokeWidth={2} />
                  </span>
                  <div className="min-w-0">
                    <h1
                      id="event-detail-heading"
                      className="font-display text-[24px] font-bold leading-8 tracking-[-0.02em] text-navy-950 sm:text-[26px]"
                    >
                      {event.title}
                    </h1>
                    <p className="mt-1 text-[12px] leading-5 text-text-secondary">
                      {formatEventWhen(event)}
                      {event.location ? ` · ${event.location}` : ''}
                    </p>
                  </div>
                </div>

                {event.description ? (
                  <p className="mt-2 max-w-[560px] text-[12.5px] leading-5 text-text-secondary">
                    {event.description}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  {...prefetchEventDialog}
                  onClick={() => {
                    void preloadEventFormDialog();
                    setEditOpen(true);
                  }}
                >
                  <Pencil className="size-4" aria-hidden="true" />
                  Sửa
                </Button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteOpen(true);
                  }}
                  aria-label={`Xoá sự kiện ${event.title}`}
                  className="flex size-9 items-center justify-center rounded-control text-text-secondary transition-colors hover:bg-danger-bg hover:text-danger-text"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              {event.status === 'PLANNED' || event.status === 'POSTPONED' ? (
                <>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setStatus('COMPLETED');
                    }}
                  >
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                    Đánh dấu hoàn thành
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setStatus('CANCELLED');
                    }}
                  >
                    Huỷ sự kiện
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setStatus('PLANNED');
                  }}
                >
                  <RotateCcw className="size-4" aria-hidden="true" />
                  Mở lại sự kiện
                </Button>
              )}
              <span className="rounded-pill border border-white/75 bg-white/65 px-2.5 py-1 text-[11px] font-semibold text-navy-950">
                {formatDaysUntil(event, today)}
              </span>
              <span className="rounded-pill border border-white/75 bg-white/65 px-2.5 py-1 text-[11px] font-semibold text-text-secondary">
                {linkedShoppingItems.length} món mua sắm liên quan
              </span>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-4 rounded-inner border border-white/75 bg-white/65 p-3.5 backdrop-blur-sm">
              <ProgressRing
                pct={Math.min(100, utilizationPct)}
                label={`Tỷ lệ chi thực tế sự kiện ${event.title}`}
                from={palette.barFrom}
                to={palette.barTo}
                trackColor="rgba(255, 255, 255, 0.85)"
                size={88}
                strokeWidth={8}
              >
                <span className="font-display text-[19px] font-extrabold leading-none text-navy-950 tabular-nums">
                  {utilizationPct}%
                </span>
                <span className="mt-0.5 text-[9px] font-semibold uppercase tracking-[0.05em] text-text-secondary">
                  thực tế
                </span>
              </ProgressRing>
              <div className="min-w-0">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-text-tertiary">
                  Ngân sách sự kiện
                </p>
                <p className="mt-0.5 font-display text-[18px] font-extrabold leading-6 tracking-[-0.015em] text-navy-950 tabular-nums">
                  {formatVnd(actualTotal)}{' '}
                  <span className="text-[12.5px] font-semibold text-text-secondary">
                    / {formatVnd(estimatedTotal)}
                  </span>
                </p>
                <p className="mt-0.5 text-[11.5px] leading-4 text-text-secondary">
                  {variance >= 0
                    ? `Còn lại ${formatVnd(variance)} so với dự kiến.`
                    : `Vượt dự kiến ${formatVnd(Math.abs(variance))}.`}
                </p>
              </div>
            </div>
          </div>
        </section>

        <section aria-label="Tóm tắt sự kiện" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <SummaryTile
            tone="calendar"
            label="Chi phí dự kiến"
            value={formatVnd(estimatedTotal)}
            hint={`${event.costLines.length} khoản chi`}
          />
          <SummaryTile
            tone="calendar"
            label="Thực tế đã chi"
            value={formatVnd(actualTotal)}
            hint={
              USE_PREVIEW_STORES
                ? 'Từ các khoản đã ghi nhận trong bản xem trước.'
                : 'Từ các khoản chi thực tế đã ghi nhận.'
            }
          />
          <SummaryTile
            tone="calendar"
            label="Chênh lệch"
            value={formatVnd(Math.abs(variance))}
            hint={variance >= 0 ? 'Đang trong ngân sách dự kiến.' : 'Đã vượt ngân sách dự kiến.'}
          />
          <SummaryTile
            tone="calendar"
            label="Checklist"
            value={`${checklistDone}/${checklistTotal}`}
            hint={`${checklistPct}% việc đã hoàn thành`}
            progress={{ pct: checklistPct, label: `Tiến độ checklist sự kiện ${event.title}` }}
          />
        </section>

        <div className="grid gap-5 lg:grid-cols-2">
          <section
            aria-labelledby="event-costs-heading"
            className="rounded-card border border-border bg-card p-4 shadow-card sm:p-5 lg:col-span-2"
          >
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-warning-bg text-warning-text"
              >
                <Wallet className="size-[18px]" strokeWidth={2} />
              </span>
              <div>
                <h2
                  id="event-costs-heading"
                  className="font-display text-[16px] font-bold text-navy-950"
                >
                  Chi phí sự kiện
                </h2>
                <p className="text-[11.5px] leading-4 text-text-secondary">
                  Dự kiến {formatVnd(estimatedTotal)} · Thực tế {formatVnd(actualTotal)}
                </p>
              </div>
              {/* Outside the h2: the region takes its name from the heading text. */}
              <InfoTooltip label="Giải thích: Dự kiến và Thực tế" className="self-start">
                Dự kiến là số tiền bạn lên kế hoạch cho từng khoản, không trừ vào số dư. Thực tế là
                số tiền của giao dịch chi đã tạo hoặc liên kết với khoản đó (trừ phần được hoàn), kể
                cả món mua sắm gắn sự kiện khi bạn đánh dấu đã mua.
              </InfoTooltip>
            </div>

            {event.costLines.length === 0 ? (
              <p className="mt-3 rounded-inner border border-dashed border-border-strong bg-surface-subtle px-3.5 py-4 text-[12.5px] text-text-secondary">
                Chưa có khoản chi nào. Thêm khoản dự kiến bên dưới để theo dõi ngân sách sự kiện.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-border">
                {event.costLines.map((line) => {
                  const lineVariance = line.plannedAmount - line.actualAmount;
                  return (
                    <li
                      key={line.id}
                      className="flex flex-wrap items-center gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <span
                        aria-hidden="true"
                        className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-surface-subtle text-text-secondary"
                      >
                        <ReceiptText className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-semibold text-navy-950">
                          {line.title}
                        </p>
                        {line.category ? (
                          <p className="text-[11px] text-text-tertiary">{line.category}</p>
                        ) : null}
                      </div>
                      <div className="text-right">
                        <p className="text-[12.5px] font-semibold text-navy-950 tabular-nums">
                          {formatVnd(line.plannedAmount)}
                        </p>
                        <p className="text-[10.5px] text-text-secondary tabular-nums">
                          Thực tế {formatVnd(line.actualAmount)}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'w-[92px] shrink-0 rounded-pill px-2 py-0.5 text-center text-[10.5px] font-semibold tabular-nums',
                          lineVariance >= 0
                            ? 'bg-success-bg text-success-text'
                            : 'bg-danger-bg text-danger-text',
                        )}
                      >
                        {lineVariance >= 0
                          ? `Dư ${formatVnd(lineVariance)}`
                          : `Vượt ${formatVnd(Math.abs(lineVariance))}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          handleDeleteCost(line.id, line.title);
                        }}
                        aria-label={`Xoá chi phí ${line.title}`}
                        // The API refuses to delete a linked line (EVENT_EXPENSE_LINKED): unlink first.
                        disabled={Boolean(line.transaction)}
                        title={line.transaction ? 'Bỏ liên kết giao dịch trước khi xoá' : undefined}
                        className="flex size-8 shrink-0 items-center justify-center rounded-control text-text-secondary transition-colors hover:bg-danger-bg hover:text-danger-text disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-text-secondary"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </button>
                      {/* The preview store has no ledger, so these actions are API-only. */}
                      {USE_PREVIEW_STORES ? null : (
                        <CostLineTransactionActions
                          line={line}
                          timeZone={user?.timezone ?? DEFAULT_TIMEZONE}
                          onDone={notify}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            <form
              noValidate
              onSubmit={handleAddCost}
              aria-label="Thêm chi phí dự kiến"
              className="mt-4 rounded-inner border border-border bg-surface-subtle p-3.5"
            >
              <div className="grid gap-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(160px,0.9fr)_auto] md:items-start">
                <FormField
                  id="cost-title"
                  label="Khoản chi"
                  hint="Mỗi khoản là một dòng chi phí dự kiến của sự kiện."
                  error={costErrors.title}
                >
                  {(field) => (
                    <Input
                      {...field}
                      value={costTitle}
                      onChange={(changeEvent) => {
                        setCostTitle(changeEvent.target.value);
                      }}
                      placeholder="Ví dụ: Vé xe khứ hồi"
                    />
                  )}
                </FormField>
                <FormField
                  id="cost-category"
                  label="Nhóm (tuỳ chọn)"
                  hint={
                    USE_PREVIEW_STORES
                      ? 'Giúp bạn nhóm các khoản chi giống nhau.'
                      : 'Danh mục chi tiêu, được điền sẵn khi bạn tạo giao dịch cho khoản này.'
                  }
                >
                  {(field) =>
                    USE_PREVIEW_STORES ? (
                      <Input
                        {...field}
                        value={costCategory}
                        onChange={(changeEvent) => {
                          setCostCategory(changeEvent.target.value);
                        }}
                        placeholder="Ví dụ: Di chuyển"
                      />
                    ) : (
                      <Select
                        {...field}
                        value={costCategoryId}
                        disabled={expenseCategoriesQuery.isLoading}
                        onChange={(changeEvent) => {
                          setCostCategoryId(changeEvent.target.value);
                        }}
                      >
                        <option value="">Không chọn nhóm</option>
                        {expenseCategories.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </Select>
                    )
                  }
                </FormField>
                <FormField
                  id="cost-amount"
                  label="Số tiền dự kiến"
                  hint="Chỉ là kế hoạch, chưa trừ vào số dư."
                  error={costErrors.amount}
                >
                  {(field) => (
                    <MoneyInput
                      {...field}
                      value={costDigits}
                      onValueChange={setCostDigits}
                      placeholder="1.500.000"
                    />
                  )}
                </FormField>
                <div className="md:pt-[26px]">
                  <Button type="submit" variant="secondary" className="w-full md:w-auto">
                    <Plus className="size-4" aria-hidden="true" />
                    Thêm khoản
                  </Button>
                </div>
              </div>
              {costPreview ? (
                <AlertBanner tone="info" title="Xem trước" className="mt-3">
                  Tổng dự kiến của sự kiện: {formatVnd(estimatedTotal)} →{' '}
                  <span className="font-semibold">{formatVnd(costPreview.estimated)}</span>. Thực tế
                  đã chi {formatVnd(costPreview.actual)}
                  {costPreview.remaining >= 0
                    ? `, còn ${formatVnd(costPreview.remaining)} trong dự kiến.`
                    : `, đã vượt dự kiến ${formatVnd(-costPreview.remaining)}.`}
                </AlertBanner>
              ) : null}
            </form>
          </section>

          <section
            aria-labelledby="event-checklist-heading"
            className="rounded-card border border-border bg-card p-4 shadow-card sm:p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-success-bg text-success-text"
                >
                  <ListChecks className="size-[18px]" strokeWidth={2} />
                </span>
                <h2
                  id="event-checklist-heading"
                  className="font-display text-[16px] font-bold text-navy-950"
                >
                  Checklist
                </h2>
              </div>
              <span className="rounded-pill bg-success-bg px-2 py-0.5 text-[10.5px] font-semibold text-success-text tabular-nums">
                {checklistDone}/{checklistTotal}
              </span>
            </div>

            <div
              role="progressbar"
              aria-label={`Tiến độ checklist sự kiện ${event.title}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={checklistPct}
              className="mt-3 h-2 w-full overflow-hidden rounded-pill bg-surface-track"
            >
              <div
                className="h-full rounded-pill bg-[linear-gradient(90deg,#35b997_0%,#0e9384_100%)]"
                style={{ width: `${checklistPct}%` }}
              />
            </div>

            {event.checklist.length === 0 ? (
              <p className="mt-3 rounded-inner border border-dashed border-border-strong bg-surface-subtle px-3 py-3 text-[12px] text-text-secondary">
                Chưa có việc nào cần chuẩn bị. Gõ việc vào ô bên dưới rồi bấm “Thêm”; đánh dấu khi
                làm xong để theo dõi tiến độ.
              </p>
            ) : (
              <ul className="mt-3 space-y-1">
                {event.checklist.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center gap-2.5 rounded-inner px-1 py-1.5 transition-colors hover:bg-surface-hover"
                  >
                    <input
                      id={`check-${item.id}`}
                      type="checkbox"
                      checked={item.done}
                      onChange={() => {
                        toggleChecklist(item.id);
                      }}
                      className="size-4 shrink-0 accent-[var(--success)]"
                    />
                    <label
                      htmlFor={`check-${item.id}`}
                      className={cn(
                        'min-w-0 flex-1 cursor-pointer text-[12.5px] leading-5',
                        item.done ? 'text-text-tertiary line-through' : 'text-navy-950',
                      )}
                    >
                      {item.title}
                      {item.dueDate ? (
                        <span className="block text-[10.5px] text-text-tertiary">
                          Trước {formatDateVi(item.dueDate)}
                        </span>
                      ) : null}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        handleDeleteChecklist(item.id);
                      }}
                      aria-label={`Xoá việc ${item.title}`}
                      className="flex size-7 shrink-0 items-center justify-center rounded-control text-text-tertiary transition-colors hover:bg-danger-bg hover:text-danger-text"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <form noValidate onSubmit={handleAddChecklist} className="mt-3 flex gap-2">
              <div className="min-w-0 flex-1 space-y-1">
                <Label htmlFor="event-check-new" className="sr-only">
                  Thêm việc cần làm
                </Label>
                <Input
                  id="event-check-new"
                  value={checkTitle}
                  onChange={(changeEvent) => {
                    setCheckTitle(changeEvent.target.value);
                  }}
                  placeholder="Ví dụ: Đặt phòng homestay"
                  aria-invalid={checkError ? true : undefined}
                  aria-describedby={checkError ? 'event-check-error' : undefined}
                />
                <FieldError id="event-check-error" message={checkError} />
              </div>
              <Button type="submit" size="sm" variant="secondary" className="h-11 shrink-0 lg:h-10">
                <Plus className="size-4" aria-hidden="true" />
                Thêm
              </Button>
            </form>
          </section>

          <section
            aria-labelledby="event-schedule-heading"
            className="rounded-card border border-border bg-card p-4 shadow-card sm:p-5"
          >
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-info-bg text-info-text"
              >
                <CalendarClock className="size-[18px]" strokeWidth={2} />
              </span>
              <div>
                <h2
                  id="event-schedule-heading"
                  className="font-display text-[16px] font-bold text-navy-950"
                >
                  Lịch trình
                </h2>
                <p className="text-[11.5px] leading-4 text-text-secondary">
                  {event.schedule.length} hoạt động
                </p>
              </div>
            </div>

            {event.schedule.length === 0 ? (
              <p className="mt-3 rounded-inner border border-dashed border-border-strong bg-surface-subtle px-3 py-3 text-[12px] text-text-secondary">
                Chưa có hoạt động nào trong lịch trình. Nhập tên hoạt động, ngày và giờ bên dưới rồi
                bấm “Thêm hoạt động”.
              </p>
            ) : (
              <ol className="mt-3 space-y-2">
                {event.schedule.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-start gap-2.5 rounded-inner border border-border bg-surface-subtle p-2.5"
                  >
                    <span
                      aria-hidden="true"
                      className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-control bg-white text-info-text"
                    >
                      <Clock className="size-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[12.5px] font-semibold leading-5 text-navy-950">
                        {item.title}
                      </p>
                      <p className="text-[11px] leading-4 text-text-secondary tabular-nums">
                        {formatScheduleRange(item)}
                      </p>
                      {item.location ? (
                        <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] leading-4 text-text-secondary">
                          <MapPin className="size-3" aria-hidden="true" />
                          {item.location}
                        </p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        handleDeleteSchedule(item.id);
                      }}
                      aria-label={`Xoá hoạt động ${item.title}`}
                      className="flex size-7 shrink-0 items-center justify-center rounded-control text-text-tertiary transition-colors hover:bg-danger-bg hover:text-danger-text"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ol>
            )}

            <form
              noValidate
              onSubmit={handleAddSchedule}
              aria-label="Thêm hoạt động lịch trình"
              className="mt-3 rounded-inner border border-border bg-surface-subtle p-3"
            >
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="schedule-title">Hoạt động</Label>
                  <Input
                    id="schedule-title"
                    value={scheduleTitle}
                    onChange={(changeEvent) => {
                      setScheduleTitle(changeEvent.target.value);
                    }}
                    placeholder="Ví dụ: Ăn sáng ở chợ đêm"
                    aria-describedby={scheduleDescribedBy}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="schedule-date">Ngày</Label>
                  <Input
                    id="schedule-date"
                    type="date"
                    value={scheduleDate}
                    onChange={(changeEvent) => {
                      setScheduleDate(changeEvent.target.value);
                    }}
                    aria-describedby={scheduleDescribedBy}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label htmlFor="schedule-time">Bắt đầu</Label>
                    <Input
                      id="schedule-time"
                      type="time"
                      value={scheduleTime}
                      onChange={(changeEvent) => {
                        setScheduleTime(changeEvent.target.value);
                      }}
                      aria-describedby={scheduleDescribedBy}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="schedule-end-time">Kết thúc</Label>
                    <Input
                      id="schedule-end-time"
                      type="time"
                      value={scheduleEndTime}
                      onChange={(changeEvent) => {
                        setScheduleEndTime(changeEvent.target.value);
                      }}
                      aria-describedby={scheduleDescribedBy}
                    />
                  </div>
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="schedule-location">Địa điểm (tuỳ chọn)</Label>
                  <Input
                    id="schedule-location"
                    value={scheduleLocation}
                    onChange={(changeEvent) => {
                      setScheduleLocation(changeEvent.target.value);
                    }}
                    placeholder="Ví dụ: Chợ đêm Đà Lạt"
                  />
                </div>
              </div>
              <FieldError id="schedule-error" message={scheduleError} />
              <div className="mt-2.5 flex justify-end">
                <Button type="submit" size="sm" variant="secondary">
                  <Plus className="size-4" aria-hidden="true" />
                  Thêm hoạt động
                </Button>
              </div>
            </form>
          </section>

          <section
            aria-labelledby="event-shopping-heading"
            className="rounded-card border border-border bg-card p-4 shadow-card sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-danger-bg text-danger-text"
                >
                  <ShoppingBag className="size-[18px]" strokeWidth={2} />
                </span>
                <div>
                  <h2
                    id="event-shopping-heading"
                    className="font-display text-[16px] font-bold text-navy-950"
                  >
                    Mua sắm cho sự kiện
                  </h2>
                  {/* DESIGN_SYSTEM §9.8 caption. */}
                  <p className="text-[11.5px] leading-4 text-text-secondary">
                    Mục đã mua được tự động thêm vào Chi phí.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {linkedShoppingItems.length > 0 ? (
                  <Link
                    to={`/shopping?event=${event.id}`}
                    className="inline-flex h-8 items-center gap-1 rounded-control px-2 text-[11.5px] font-semibold text-[#b4442f] transition-colors hover:bg-[#fff1eb]"
                  >
                    Xem trong Mua sắm
                    <ArrowUpRight className="size-3.5" aria-hidden="true" />
                  </Link>
                ) : null}
                <Link
                  to={`/shopping?event=${event.id}&new=1`}
                  className="inline-flex h-8 items-center gap-1 rounded-control px-2 text-[11.5px] font-semibold text-link-teal transition-colors hover:bg-success-bg"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  Thêm món đồ
                </Link>
              </div>
            </div>

            {linkedShoppingItems.length > 0 ? (
              <div className="mt-3 grid gap-2 rounded-inner border border-border bg-surface-subtle p-3 sm:grid-cols-2">
                <div>
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-text-tertiary">
                    Còn dự kiến mua
                  </p>
                  <p className="mt-0.5 font-display text-[15px] font-bold text-navy-950 tabular-nums">
                    {formatVnd(shoppingPlannedTotal)}
                  </p>
                  <p className="text-[10.5px] text-text-secondary">
                    {shoppingPlannedItems.length} món đang lên kế hoạch
                  </p>
                </div>
                <div>
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-text-tertiary">
                    Đã mua thực tế
                  </p>
                  <p className="mt-0.5 font-display text-[15px] font-bold text-navy-950 tabular-nums">
                    {formatVnd(shoppingPurchasedTotal)}
                  </p>
                  <p className="text-[10.5px] text-text-secondary">
                    {shoppingPurchasedItems.length} món đã mua
                  </p>
                </div>
              </div>
            ) : null}

            {linkedShoppingItems.length === 0 ? (
              <p className="mt-3 rounded-inner border border-dashed border-border-strong bg-surface-subtle px-3 py-3 text-[12px] text-text-secondary">
                Chưa có món đồ nào gắn với sự kiện này. Bấm “Thêm món đồ” để lên kế hoạch mua sắm
                cho sự kiện.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-border">
                {linkedShoppingItems.map((item) => (
                  <li key={item.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span
                      aria-hidden="true"
                      className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-danger-bg text-danger-text"
                    >
                      <ShoppingBag className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-semibold text-navy-950">
                        {item.name}
                      </p>
                      <p className="text-[11px] text-text-secondary tabular-nums">
                        {formatVnd(item.actualPrice ?? item.estimatedPrice)}
                        {item.status === 'PURCHASED' ? ' · Đã mua' : ' · Dự kiến'}
                      </p>
                    </div>
                    <span
                      className={cn(
                        'shrink-0 rounded-pill px-2 py-0.5 text-[10.5px] font-semibold',
                        item.status === 'PURCHASED'
                          ? 'bg-success-bg text-success-text'
                          : item.status === 'CANCELLED'
                            ? 'bg-surface-track text-text-secondary'
                            : 'bg-warning-bg text-warning-text',
                      )}
                    >
                      {SHOPPING_STATUS_LABELS[item.status]}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section
            aria-labelledby="event-notes-heading"
            className="rounded-card border border-border bg-card p-4 shadow-card sm:p-5"
          >
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-accent-purple-soft text-accent-purple"
              >
                <Sparkles className="size-[18px]" strokeWidth={2} />
              </span>
              <h2
                id="event-notes-heading"
                className="font-display text-[16px] font-bold text-navy-950"
              >
                Ghi chú
              </h2>
            </div>

            <div className="mt-3 space-y-2 text-[12.5px] leading-5 text-text-secondary">
              {event.description ? (
                <p className="whitespace-pre-line rounded-inner bg-surface-subtle px-3.5 py-2.5">
                  {event.description}
                </p>
              ) : null}
              {event.notes ? (
                <p className="whitespace-pre-line rounded-inner border border-border px-3.5 py-2.5">
                  {event.notes}
                </p>
              ) : null}
              {!event.description && !event.notes ? (
                <p className="rounded-inner border border-dashed border-border-strong bg-surface-subtle px-3.5 py-3">
                  Chưa có ghi chú. Bạn có thể thêm mô tả hoặc ghi chú khi sửa sự kiện.
                </p>
              ) : null}
            </div>
          </section>

          {USE_PREVIEW_STORES ? null : (
            <AttachmentsSection ownerType="EVENT" ownerId={event.id} onNotify={notify} />
          )}
        </div>
      </div>

      {editOpen ? (
        <LazyEventFormDialog
          event={event}
          onClose={() => {
            setEditOpen(false);
          }}
          onSubmit={async (next) => {
            const saved = await persist(next, 'Đã cập nhật sự kiện.');
            if (saved) setEditOpen(false);
          }}
        />
      ) : null}

      {deleteOpen ? (
        <Modal title="Xoá sự kiện?" onClose={() => setDeleteOpen(false)}>
          <p className="text-sm leading-6 text-text-secondary">
            Bạn có chắc muốn xoá{' '}
            <span className="font-semibold text-navy-950">“{event.title}”</span>? Các món mua sắm
            liên quan sẽ được giữ lại và gỡ liên kết khỏi sự kiện này.
          </p>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={() => setDeleteOpen(false)}>
              Giữ lại
            </Button>
            <Button type="button" variant="destructive" onClick={handleDelete}>
              Xoá sự kiện
            </Button>
          </div>
        </Modal>
      ) : null}

      <Toast message={toast?.message ?? null} />
    </AppShell>
  );
}
