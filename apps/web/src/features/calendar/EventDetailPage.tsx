import { tr } from '@/lib/i18n';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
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
import { SummaryPanel } from './components/SummaryPanel';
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
  type EventStatus,
} from './types';
import { useCalendar } from './useCalendar';

interface ToastState {
  id: number;
  message: string;
}

const prefetchEventDialog = intentPrefetch(preloadEventFormDialog);

/** `/events/:id`: event overview, cost breakdown, checklist, schedule, linked shopping and notes. */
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
    document.title = event ? `${event.title} · FinMate` : tr('Sự kiện · FinMate');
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
      notify(getApiErrorMessage(error, tr('Không thể lưu thay đổi. Vui lòng thử lại.')));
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
          label={tr('Đang tải sự kiện…')}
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
        <div className="mx-auto max-w-3xl rounded-card border border-border bg-card px-6 py-10 text-center">
          <h1 className="font-display text-[20px] font-bold text-navy-950">
            {tr('Không tìm thấy sự kiện')}
          </h1>
          <p className="mx-auto mt-1 max-w-md text-[12.5px] leading-5 text-text-secondary">
            {tr('Sự kiện này có thể đã bị xoá hoặc không thuộc tài khoản hiện tại.')}
          </p>
          <Link
            to="/calendar"
            className="mt-4 inline-flex h-11 items-center gap-1.5 rounded-control bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover lg:h-10"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            {tr('Về Lịch & Sự kiện')}
          </Link>
        </div>
        <Toast message={toast?.message ?? null} />
      </AppShell>
    );
  }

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
      tr('Đã chuyển trạng thái sự kiện sang “{0}”.', EVENT_STATUS_LABELS[status]),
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
          ? tr('Đã xoá sự kiện “{0}”. Các món mua sắm liên quan vẫn được giữ lại.', event.title)
          : tr('Đã xoá sự kiện “{0}”.', event.title);
      navigate('/calendar', { state: { flashToast: message } });
    } catch (error) {
      notify(getApiErrorMessage(error, tr('Không thể xoá sự kiện. Vui lòng thử lại.')));
    }
  };

  const handleAddCost = async (submitEvent: FormEvent<HTMLFormElement>) => {
    submitEvent.preventDefault();
    const errors: { title?: string; amount?: string } = {};
    const trimmed = costTitle.trim();
    const amount = Number(costDigits);
    if (!trimmed) errors.title = tr('Nhập tên khoản chi.');
    if (!costDigits || !Number.isFinite(amount) || amount <= 0) {
      errors.amount = tr('Nhập số tiền dự kiến lớn hơn 0đ.');
    } else if (amount > 1_000_000_000_000) {
      errors.amount = tr('Số tiền tối đa là 1.000.000.000.000đ.');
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
      tr('Đã thêm khoản chi phí dự kiến.'),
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
      tr('Đã xoá khoản chi “{0}”.', title),
    );
  };

  const handleAddChecklist = async (submitEvent: FormEvent<HTMLFormElement>) => {
    submitEvent.preventDefault();
    const trimmed = checkTitle.trim();
    if (!trimmed) {
      setCheckError(tr('Nhập nội dung cần làm.'));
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
      tr('Đã thêm việc vào checklist.'),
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
      target.done
        ? tr('Đã bỏ đánh dấu “{0}”.', target.title)
        : tr('Đã hoàn thành “{0}”.', target.title),
    );
  };

  const handleDeleteChecklist = (itemId: string) => {
    void persist(
      { ...event, checklist: event.checklist.filter((item) => item.id !== itemId) },
      tr('Đã xoá việc khỏi checklist.'),
    );
  };

  const handleAddSchedule = async (submitEvent: FormEvent<HTMLFormElement>) => {
    submitEvent.preventDefault();
    const trimmed = scheduleTitle.trim();
    if (!trimmed) {
      setScheduleError(tr('Nhập tên hoạt động.'));
      return;
    }
    if (!isValidDateKey(scheduleDate) || !isValidTime(scheduleTime)) {
      setScheduleError(tr('Chọn ngày và giờ bắt đầu hợp lệ.'));
      return;
    }
    if (scheduleEndTime && !isValidTime(scheduleEndTime)) {
      setScheduleError(tr('Giờ kết thúc không hợp lệ.'));
      return;
    }
    if (scheduleEndTime && scheduleEndTime < scheduleTime) {
      setScheduleError(tr('Giờ kết thúc phải sau hoặc bằng giờ bắt đầu.'));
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
      tr('Đã thêm hoạt động vào lịch trình.'),
    );
    if (!saved) return;
    setScheduleTitle('');
    setScheduleLocation('');
    setScheduleEndTime('');
  };

  const handleDeleteSchedule = (itemId: string) => {
    void persist(
      { ...event, schedule: event.schedule.filter((item) => item.id !== itemId) },
      tr('Đã xoá hoạt động khỏi lịch trình.'),
    );
  };

  return (
    <AppShell
      profile={{ displayName: user?.displayName ?? shellData.fallbackName }}
      asOfDate={shellData.asOfDate}
      notifications={shellData.notifications}
      notify={notify}
    >
      <div className="space-y-5">
        <Link
          to="/calendar"
          className="-mt-2 mb-2 inline-flex min-h-11 items-center gap-1.5 rounded-control text-[12.5px] font-semibold text-text-secondary transition-colors hover:text-navy-950 lg:mt-0 lg:min-h-0"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {tr('Quay lại Lịch & Sự kiện')}
        </Link>

        <section aria-labelledby="event-detail-heading" className="ledger-rule">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              <h1
                id="event-detail-heading"
                className="break-words font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[28px]"
              >
                {event.title}
              </h1>
              <p className="mt-1 text-sm leading-5 text-text-secondary">
                {formatEventWhen(event)}
                {event.location ? ` · ${event.location}` : ''}
                {' · '}
                <span className="font-semibold text-navy-950">{formatDaysUntil(event, today)}</span>
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[12px] text-text-secondary">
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
                <span>{tr('Nhắc: {0}', EVENT_REMINDER_LABELS[event.reminder])}</span>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {event.status === 'PLANNED' || event.status === 'POSTPONED' ? (
                <>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setStatus('COMPLETED');
                    }}
                  >
                    <CheckCircle2 className="size-4 max-sm:hidden" aria-hidden="true" />
                    <span className="max-sm:sr-only">{tr('Đánh dấu hoàn thành')}</span>
                    <span className="sm:hidden" aria-hidden="true">
                      {tr('Hoàn thành')}
                    </span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setStatus('CANCELLED');
                    }}
                  >
                    {tr('Huỷ sự kiện')}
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
                  {tr('Mở lại sự kiện')}
                </Button>
              )}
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
                <span className="max-sm:sr-only">{tr('Sửa')}</span>
              </Button>
              <button
                type="button"
                onClick={() => {
                  setDeleteOpen(true);
                }}
                aria-label={tr('Xoá sự kiện {0}', event.title)}
                className="flex size-11 items-center justify-center rounded-control text-text-secondary transition-colors hover:bg-danger-bg hover:text-danger-text lg:size-10"
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>

        <SummaryPanel
          label={tr('Tóm tắt sự kiện')}
          figures={[
            {
              label: tr('Thực tế đã chi'),
              value: formatVnd(actualTotal),
              hint: tr('{0}% chi phí dự kiến', utilizationPct),
              progress: {
                pct: utilizationPct,
                label: tr('Tỷ lệ chi thực tế sự kiện {0}', event.title),
                over: variance < 0,
              },
            },
            {
              label: tr('Chi phí dự kiến'),
              value: formatVnd(estimatedTotal),
              hint: tr('{0} khoản chi', event.costLines.length),
            },
            {
              label: tr('Chênh lệch'),
              value: formatVnd(Math.abs(variance)),
              hint:
                variance >= 0
                  ? tr('Đang trong ngân sách dự kiến.')
                  : tr('Đã vượt ngân sách dự kiến.'),
            },
            {
              label: 'Checklist',
              value: `${checklistDone}/${checklistTotal}`,
              hint: tr('{0}% việc đã hoàn thành', checklistPct),
            },
          ]}
        />

        <section
          aria-labelledby="event-costs-heading"
          className="rounded-card border border-border bg-card p-4 sm:p-5"
        >
          <div className="flex items-center gap-0.5">
            <h2
              id="event-costs-heading"
              className="font-display text-[16px] font-bold text-navy-950"
            >
              {tr('Chi phí sự kiện')}
            </h2>
            {/* Outside the h2: the region takes its name from the heading text. */}
            <InfoTooltip label={tr('Giải thích: Dự kiến và Thực tế')}>
              {tr(
                'Dự kiến là số tiền bạn lên kế hoạch cho từng khoản, không trừ vào số dư. Thực tế là số tiền của giao dịch chi đã tạo hoặc liên kết với khoản đó (trừ phần được hoàn), kể cả món mua sắm gắn sự kiện khi bạn đánh dấu đã mua.',
              )}
            </InfoTooltip>
          </div>

          {event.costLines.length === 0 ? (
            <p className="mt-3 rounded-inner border border-dashed border-border-strong bg-surface-subtle px-3.5 py-4 text-[12.5px] text-text-secondary">
              {tr(
                'Chưa có khoản chi nào. Thêm khoản dự kiến bên dưới để theo dõi ngân sách sự kiện.',
              )}
            </p>
          ) : (
            <ul className="mt-1 divide-y divide-border">
              {event.costLines.map((line) => {
                const lineVariance = line.plannedAmount - line.actualAmount;
                return (
                  <li
                    key={line.id}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2 lg:flex-nowrap"
                  >
                    <div className="min-w-0 flex-1 basis-[140px]">
                      <p className="truncate text-[13px] font-semibold text-navy-950">
                        {line.title}
                      </p>
                      {line.category ? (
                        <p className="text-[11px] text-text-tertiary">{line.category}</p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-x-3 gap-y-0.5 sm:flex-row sm:items-center">
                      <div className="text-right">
                        <p className="text-[12.5px] font-semibold text-navy-950 tabular-nums">
                          {formatVnd(line.plannedAmount)}
                        </p>
                        <p className="text-[11px] text-text-secondary tabular-nums">
                          {tr('Thực tế {0}', formatVnd(line.actualAmount))}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'rounded-control px-2 py-0.5 text-center text-[11px] font-semibold tabular-nums sm:min-w-[104px]',
                          lineVariance >= 0
                            ? 'bg-success-bg text-success-text'
                            : 'bg-danger-bg text-danger-text',
                        )}
                      >
                        {lineVariance >= 0
                          ? tr('Dư {0}', formatVnd(lineVariance))
                          : tr('Vượt {0}', formatVnd(Math.abs(lineVariance)))}
                      </span>
                    </div>
                    {/* The preview store has no ledger, so these actions are API-only. */}
                    {USE_PREVIEW_STORES ? null : (
                      <CostLineTransactionActions
                        line={line}
                        timeZone={user?.timezone ?? DEFAULT_TIMEZONE}
                        onDone={notify}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        handleDeleteCost(line.id, line.title);
                      }}
                      aria-label={tr('Xoá chi phí {0}', line.title)}
                      // The API refuses to delete a linked line (EVENT_EXPENSE_LINKED): unlink first.
                      disabled={Boolean(line.transaction)}
                      title={
                        line.transaction ? tr('Bỏ liên kết giao dịch trước khi xoá') : undefined
                      }
                      className="flex size-11 shrink-0 items-center justify-center rounded-control text-text-secondary transition-colors hover:bg-danger-bg hover:text-danger-text disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-text-secondary lg:size-10"
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <form
            noValidate
            onSubmit={handleAddCost}
            aria-label={tr('Thêm chi phí dự kiến')}
            className="mt-4 border-t border-border pt-4"
          >
            <div className="grid gap-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(160px,0.9fr)_auto] md:items-start">
              <FormField
                id="cost-title"
                label={tr('Khoản chi')}
                hint={tr('Mỗi khoản là một dòng chi phí dự kiến của sự kiện.')}
                error={costErrors.title}
              >
                {(field) => (
                  <Input
                    {...field}
                    value={costTitle}
                    onChange={(changeEvent) => {
                      setCostTitle(changeEvent.target.value);
                    }}
                    placeholder={tr('Ví dụ: Vé xe khứ hồi')}
                  />
                )}
              </FormField>
              <FormField
                id="cost-category"
                label={tr('Nhóm (tuỳ chọn)')}
                hint={
                  USE_PREVIEW_STORES
                    ? tr('Giúp bạn nhóm các khoản chi giống nhau.')
                    : tr('Danh mục chi tiêu, được điền sẵn khi bạn tạo giao dịch cho khoản này.')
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
                      placeholder={tr('Ví dụ: Di chuyển')}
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
                      <option value="">{tr('Không chọn nhóm')}</option>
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
                label={tr('Số tiền dự kiến')}
                hint={tr('Chỉ là kế hoạch, chưa trừ vào số dư.')}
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
                  {tr('Thêm khoản')}
                </Button>
              </div>
            </div>
            {costPreview ? (
              <AlertBanner tone="info" title={tr('Xem trước')} className="mt-3">
                {tr('Tổng dự kiến của sự kiện: {0} → ', formatVnd(estimatedTotal))}
                <span className="font-semibold">{formatVnd(costPreview.estimated)}</span>
                {tr(
                  '. Thực tế đã chi {0}{1}',
                  formatVnd(costPreview.actual),
                  costPreview.remaining >= 0
                    ? tr(', còn {0} trong dự kiến.', formatVnd(costPreview.remaining))
                    : tr(', đã vượt dự kiến {0}.', formatVnd(-costPreview.remaining)),
                )}
              </AlertBanner>
            ) : null}
          </form>
        </section>

        {/* Two independent stacks, so a short card never leaves a hole beside a tall one. */}
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
          <div className="space-y-5">
            <section
              aria-labelledby="event-checklist-heading"
              className="rounded-card border border-border bg-card p-4 sm:p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2
                  id="event-checklist-heading"
                  className="font-display text-[16px] font-bold text-navy-950"
                >
                  Checklist
                </h2>
                <span className="text-[12px] font-semibold text-text-secondary tabular-nums">
                  {checklistDone}/{checklistTotal}
                </span>
              </div>

              <div
                role="progressbar"
                aria-label={tr('Tiến độ checklist sự kiện {0}', event.title)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={checklistPct}
                className="mt-3 h-2 w-full overflow-hidden rounded-full bg-surface-track"
              >
                <div
                  className="h-full rounded-full bg-success"
                  style={{ width: `${checklistPct}%` }}
                />
              </div>

              {event.checklist.length === 0 ? (
                <p className="mt-3 rounded-inner border border-dashed border-border-strong bg-surface-subtle px-3 py-3 text-[12px] text-text-secondary">
                  {tr(
                    'Chưa có việc nào cần chuẩn bị. Gõ việc vào ô bên dưới rồi bấm “Thêm”; đánh dấu khi làm xong để theo dõi tiến độ.',
                  )}
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-border">
                  {event.checklist.map((item) => (
                    <li key={item.id} className="flex items-center gap-2.5 py-0.5">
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
                          'flex min-h-11 min-w-0 flex-1 cursor-pointer flex-col justify-center text-[12.5px] leading-5 lg:min-h-10',
                          item.done ? 'text-text-tertiary line-through' : 'text-navy-950',
                        )}
                      >
                        {item.title}
                        {item.dueDate ? (
                          <span className="text-[11px] text-text-tertiary">
                            {tr('Trước {0}', formatDateVi(item.dueDate))}
                          </span>
                        ) : null}
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          handleDeleteChecklist(item.id);
                        }}
                        aria-label={tr('Xoá việc {0}', item.title)}
                        className="flex size-11 shrink-0 items-center justify-center rounded-control text-text-tertiary transition-colors hover:bg-danger-bg hover:text-danger-text lg:size-10"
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
                    {tr('Thêm việc cần làm')}
                  </Label>
                  <Input
                    id="event-check-new"
                    value={checkTitle}
                    onChange={(changeEvent) => {
                      setCheckTitle(changeEvent.target.value);
                    }}
                    placeholder={tr('Ví dụ: Đặt phòng homestay')}
                    aria-invalid={checkError ? true : undefined}
                    aria-describedby={checkError ? 'event-check-error' : undefined}
                  />
                  <FieldError id="event-check-error" message={checkError} />
                </div>
                <Button
                  type="submit"
                  size="sm"
                  variant="secondary"
                  className="h-11 shrink-0 lg:h-10"
                >
                  <Plus className="size-4" aria-hidden="true" />
                  {tr('Thêm')}
                </Button>
              </form>
            </section>

            <section
              aria-labelledby="event-shopping-heading"
              className="rounded-card border border-border bg-card p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex-1 basis-[180px]">
                  <h2
                    id="event-shopping-heading"
                    className="font-display text-[16px] font-bold text-navy-950"
                  >
                    {tr('Mua sắm cho sự kiện')}
                  </h2>
                  {/* DESIGN_SYSTEM §9.8 caption. */}
                  <p className="text-[11.5px] leading-4 text-text-secondary">
                    {tr('Mục đã mua được tự động thêm vào Chi phí.')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {linkedShoppingItems.length > 0 ? (
                    <Link
                      to={`/shopping?event=${event.id}`}
                      className="inline-flex h-11 items-center gap-1 rounded-control px-2 text-[11.5px] font-semibold text-primary transition-colors hover:bg-info-bg lg:h-10"
                    >
                      {tr('Xem trong Mua sắm')}
                      <ArrowUpRight className="size-3.5" aria-hidden="true" />
                    </Link>
                  ) : null}
                  <Link
                    to={`/shopping?event=${event.id}&new=1`}
                    className="inline-flex h-11 items-center gap-1 rounded-control px-2 text-[11.5px] font-semibold text-primary transition-colors hover:bg-info-bg lg:h-10"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    {tr('Thêm món đồ')}
                  </Link>
                </div>
              </div>

              {linkedShoppingItems.length > 0 ? (
                <div className="mt-3 grid grid-cols-2 gap-3 border-y border-border py-3">
                  <div>
                    <p className="text-[12px] text-text-secondary">{tr('Còn dự kiến mua')}</p>
                    <p className="mt-0.5 font-display text-[15px] font-bold text-navy-950 tabular-nums">
                      {formatVnd(shoppingPlannedTotal)}
                    </p>
                    <p className="text-[11px] text-text-secondary">
                      {tr('{0} món đang lên kế hoạch', shoppingPlannedItems.length)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[12px] text-text-secondary">{tr('Đã mua thực tế')}</p>
                    <p className="mt-0.5 font-display text-[15px] font-bold text-navy-950 tabular-nums">
                      {formatVnd(shoppingPurchasedTotal)}
                    </p>
                    <p className="text-[11px] text-text-secondary">
                      {tr('{0} món đã mua', shoppingPurchasedItems.length)}
                    </p>
                  </div>
                </div>
              ) : null}

              {linkedShoppingItems.length === 0 ? (
                <p className="mt-3 rounded-inner border border-dashed border-border-strong bg-surface-subtle px-3 py-3 text-[12px] text-text-secondary">
                  {tr(
                    'Chưa có món đồ nào gắn với sự kiện này. Bấm “Thêm món đồ” để lên kế hoạch mua sắm cho sự kiện.',
                  )}
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-border">
                  {linkedShoppingItems.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] font-semibold text-navy-950">
                          {item.name}
                        </p>
                        <p className="text-[11px] text-text-secondary tabular-nums">
                          {formatVnd(item.actualPrice ?? item.estimatedPrice)}
                          {item.status === 'PURCHASED' ? tr(' · Đã mua') : tr(' · Dự kiến')}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'shrink-0 rounded-control px-2 py-0.5 text-[11px] font-semibold',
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

            {USE_PREVIEW_STORES ? null : (
              <AttachmentsSection ownerType="EVENT" ownerId={event.id} onNotify={notify} />
            )}
          </div>

          <div className="space-y-5">
            <section
              aria-labelledby="event-schedule-heading"
              className="rounded-card border border-border bg-card p-4 sm:p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2
                  id="event-schedule-heading"
                  className="font-display text-[16px] font-bold text-navy-950"
                >
                  {tr('Lịch trình')}
                </h2>
                <p className="text-[12px] text-text-secondary">
                  {tr('{0} hoạt động', event.schedule.length)}
                </p>
              </div>

              {event.schedule.length === 0 ? (
                <p className="mt-3 rounded-inner border border-dashed border-border-strong bg-surface-subtle px-3 py-3 text-[12px] text-text-secondary">
                  {tr(
                    'Chưa có hoạt động nào trong lịch trình. Nhập tên hoạt động, ngày và giờ bên dưới rồi bấm “Thêm hoạt động”.',
                  )}
                </p>
              ) : (
                <ol className="mt-1 divide-y divide-border">
                  {event.schedule.map((item) => (
                    <li key={item.id} className="flex items-center gap-2.5 py-1.5">
                      <div className="min-w-0 flex-1">
                        <p className="text-[12.5px] font-semibold leading-5 text-navy-950">
                          {item.title}
                        </p>
                        <p className="text-[11px] leading-4 text-text-secondary tabular-nums">
                          {formatScheduleRange(item)}
                        </p>
                        {item.location ? (
                          <p className="text-[11px] leading-4 text-text-secondary">
                            {item.location}
                          </p>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          handleDeleteSchedule(item.id);
                        }}
                        aria-label={tr('Xoá hoạt động {0}', item.title)}
                        className="flex size-11 shrink-0 items-center justify-center rounded-control text-text-tertiary transition-colors hover:bg-danger-bg hover:text-danger-text lg:size-10"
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
                aria-label={tr('Thêm hoạt động lịch trình')}
                className="mt-2 border-t border-border pt-3"
              >
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="schedule-title">{tr('Hoạt động')}</Label>
                    <Input
                      id="schedule-title"
                      value={scheduleTitle}
                      onChange={(changeEvent) => {
                        setScheduleTitle(changeEvent.target.value);
                      }}
                      placeholder={tr('Ví dụ: Ăn sáng ở chợ đêm')}
                      aria-describedby={scheduleDescribedBy}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="schedule-date">{tr('Ngày')}</Label>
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
                      <Label htmlFor="schedule-time">{tr('Bắt đầu')}</Label>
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
                      <Label htmlFor="schedule-end-time">{tr('Kết thúc')}</Label>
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
                  <div className="flex flex-wrap items-end justify-end gap-2 sm:col-span-2">
                    <div className="min-w-0 flex-1 basis-[200px] space-y-1">
                      <Label htmlFor="schedule-location">{tr('Địa điểm (tuỳ chọn)')}</Label>
                      <Input
                        id="schedule-location"
                        value={scheduleLocation}
                        onChange={(changeEvent) => {
                          setScheduleLocation(changeEvent.target.value);
                        }}
                        placeholder={tr('Ví dụ: Chợ đêm Đà Lạt')}
                      />
                    </div>
                    <Button type="submit" size="sm" variant="secondary" className="lg:h-10">
                      <Plus className="size-4" aria-hidden="true" />
                      {tr('Thêm hoạt động')}
                    </Button>
                  </div>
                </div>
                <FieldError id="schedule-error" message={scheduleError} />
              </form>
            </section>

            <section
              aria-labelledby="event-notes-heading"
              className="rounded-card border border-border bg-card p-4 sm:p-5"
            >
              <h2
                id="event-notes-heading"
                className="font-display text-[16px] font-bold text-navy-950"
              >
                {tr('Ghi chú')}
              </h2>

              <div className="mt-3 space-y-3 break-words text-[13px] leading-6 text-text-primary">
                {event.description ? (
                  <p className="whitespace-pre-line">{event.description}</p>
                ) : null}
                {event.notes ? <p className="whitespace-pre-line">{event.notes}</p> : null}
                {!event.description && !event.notes ? (
                  <p className="rounded-inner border border-dashed border-border-strong bg-surface-subtle px-3.5 py-3">
                    {tr('Chưa có ghi chú. Bạn có thể thêm mô tả hoặc ghi chú khi sửa sự kiện.')}
                  </p>
                ) : null}
              </div>
            </section>
          </div>
        </div>
      </div>

      {editOpen ? (
        <LazyEventFormDialog
          event={event}
          onClose={() => {
            setEditOpen(false);
          }}
          onSubmit={async (next) => {
            const saved = await persist(next, tr('Đã cập nhật sự kiện.'));
            if (saved) setEditOpen(false);
          }}
        />
      ) : null}

      {deleteOpen ? (
        <Modal title={tr('Xoá sự kiện?')} onClose={() => setDeleteOpen(false)}>
          <p className="text-sm leading-6 text-text-secondary">
            {tr('Bạn có chắc muốn xoá ')}
            <span className="font-semibold text-navy-950">“{event.title}”</span>
            {tr('? Các món mua sắm liên quan sẽ được giữ lại và gỡ liên kết khỏi sự kiện này.')}
          </p>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={() => setDeleteOpen(false)}>
              {tr('Giữ lại')}
            </Button>
            <Button type="button" variant="destructive" onClick={handleDelete}>
              {tr('Xoá sự kiện')}
            </Button>
          </div>
        </Modal>
      ) : null}

      <Toast message={toast?.message ?? null} />
    </AppShell>
  );
}
