import { tr } from '@/lib/i18n';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Ban,
  CalendarDays,
  CheckCircle2,
  PiggyBank,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { AppShell } from '@/components/layout/AppShell';
import { DataLoadState } from '@/components/layout/DataLoadState';
import { MiloEmptyState } from '@/components/milo/MiloEmptyState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageGuide } from '@/components/ui/page-guide';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/features/auth/auth-context';
import {
  daysBetween,
  formatDateVi,
  isValidDateKey,
  todayDateKey,
} from '@/features/calendar/date-utils';
import { useCalendar } from '@/features/calendar/useCalendar';
import { shellData } from '@/features/dashboard/shell-data';
import { formatVnd } from '@/features/dashboard/format';
import { Modal } from '@/features/goals/components/Modal';
import { Toast } from '@/features/goals/components/Toast';
import { intentPrefetch } from '@/lib/lazy-component';
import { getApiErrorMessage } from '@/lib/api-client';
import { USE_PREVIEW_STORES } from '@/lib/runtime-mode';
import { cn } from '@/lib/utils';
import { LazyItemFormDialog, preloadItemFormDialog } from './components/ItemFormDialog.lazy';
import {
  LazyMarkPurchasedDialog,
  preloadMarkPurchasedDialog,
} from './components/MarkPurchasedDialog.lazy';
import type { PurchaseDetails } from './components/MarkPurchasedDialog';
import { PREVIEW_SAVINGS_GOALS } from './purchase-options';
import {
  isShoppingItemOverdue,
  matchesShoppingSearch,
  sortShoppingItems,
  summarizeShopping,
} from './shopping-calculations';
import { ShoppingMiloAdvice } from './ShoppingMiloAdvice';
import {
  SHOPPING_PRIORITY_LABELS,
  SHOPPING_PRIORITY_OPTIONS,
  SHOPPING_SORT_OPTIONS,
  SHOPPING_STATUS_LABELS,
  SHOPPING_STATUS_OPTIONS,
  type ShoppingItem,
  type ShoppingPriority,
  type ShoppingSort,
  type ShoppingStatus,
} from './types';
import { useShopping } from './useShopping';

interface ToastState {
  id: number;
  message: string;
}

// Funds offered for the item link/filter; see PREVIEW_SAVINGS_GOALS for why API mode has none yet.
const SAVINGS_GOAL_OPTIONS = USE_PREVIEW_STORES ? PREVIEW_SAVINGS_GOALS : [];
const SAVINGS_GOAL_BY_ID = new Map(SAVINGS_GOAL_OPTIONS.map((goal) => [goal.id, goal]));

const NEUTRAL_CHIP = 'border-border bg-surface-subtle text-text-secondary';

// Only a high priority is tinted; red stays reserved for overdue items.
const PRIORITY_CHIP: Record<ShoppingPriority, string> = {
  HIGH: 'border-warning/30 bg-warning-bg text-warning-text',
  MEDIUM: NEUTRAL_CHIP,
  LOW: NEUTRAL_CHIP,
};

function statusChipClass(status: ShoppingStatus): string {
  if (status === 'PURCHASED') return 'border-success/30 bg-success-bg text-success-text';
  if (status === 'CANCELLED')
    return 'border-border bg-surface-track text-text-secondary line-through';
  return NEUTRAL_CHIP;
}

// Phones hide the label of secondary actions, so one line holds every button; aria-label names them.
const ROW_ACTION = 'min-w-11 px-2.5 text-[12px] sm:min-w-0';

const prefetchItemDialog = intentPrefetch(preloadItemFormDialog);
const prefetchPurchaseDialog = intentPrefetch(preloadMarkPurchasedDialog);

function plannedDateLabel(item: ShoppingItem, today: string): string {
  if (!item.plannedDate) return tr('Chưa chọn ngày');
  if (isShoppingItemOverdue(item, today)) {
    return tr('Quá hạn {0} ngày', Math.max(1, daysBetween(item.plannedDate, today)));
  }
  if (item.status === 'PLANNED' && item.plannedDate === today) return tr('Dự kiến hôm nay');
  return tr('Dự kiến {0}', formatDateVi(item.plannedDate));
}

/**
 * `/shopping`: Shopping Planner preview (docs/PRD.md §6.9): filters, sorting,
 * summary totals, planned/purchased/cancelled items, mark purchased and revert.
 * Planned items never affect balances in the preview.
 */
export function ShoppingPage() {
  const { user } = useAuth();
  const {
    data: shoppingData,
    save: saveShopping,
    markPurchased,
    revertPurchase,
    isLoading: shoppingLoading,
    loadError: shoppingError,
    retry: retryShopping,
  } = useShopping();
  const {
    data: calendarData,
    isLoading: calendarLoading,
    loadError: calendarError,
    retry: retryCalendar,
  } = useCalendar();
  const [searchParams, setSearchParams] = useSearchParams();
  const today = todayDateKey();

  const eventById = useMemo(
    () => new Map(calendarData.events.map((event) => [event.id, event])),
    [calendarData.events],
  );

  // The event filter is URL-driven so refreshes and shared links round-trip.
  // Unknown/deleted event ids degrade to "all events" and get cleaned below.
  const rawEventParam = searchParams.get('event');
  const eventFilter =
    rawEventParam !== null && eventById.has(rawEventParam) ? rawEventParam : 'ALL';

  const [statusFilter, setStatusFilter] = useState<'ALL' | ShoppingStatus>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | ShoppingPriority>('ALL');
  const [goalFilter, setGoalFilter] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sort, setSort] = useState<ShoppingSort>('DATE_ASC');
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [dialog, setDialog] = useState<{
    item: ShoppingItem | null;
    defaultEventId?: string | null;
  } | null>(() =>
    searchParams.get('new') === '1'
      ? { item: null, defaultEventId: eventFilter === 'ALL' ? null : eventFilter }
      : null,
  );
  const [purchaseTarget, setPurchaseTarget] = useState<ShoppingItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ShoppingItem | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  // Quick-add while already on this page: the param appears after mount.
  if (searchParams.get('new') === '1' && dialog === null) {
    setDialog({ item: null, defaultEventId: eventFilter === 'ALL' ? null : eventFilter });
  }

  useEffect(() => {
    document.title = tr('Mua sắm · FinMate');
  }, []);

  useEffect(() => {
    const hasNew = searchParams.get('new') === '1';
    const invalidEvent = rawEventParam !== null && !eventById.has(rawEventParam);
    if (!hasNew && !invalidEvent) return;
    const next = new URLSearchParams(searchParams);
    if (hasNew) next.delete('new');
    if (invalidEvent) next.delete('event');
    setSearchParams(next, { replace: true });
  }, [eventById, rawEventParam, searchParams, setSearchParams]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const notify = (message: string) => {
    setToast((current) => ({ id: (current?.id ?? 0) + 1, message }));
  };

  const isLoading = shoppingLoading || calendarLoading;
  const loadError = shoppingError ?? calendarError;
  const retryLoad = () => {
    if (shoppingError) retryShopping();
    if (calendarError) retryCalendar();
  };

  const summary = useMemo(
    () => summarizeShopping(shoppingData.items, today),
    [shoppingData.items, today],
  );

  const activeFiltersCount = [
    statusFilter !== 'ALL',
    priorityFilter !== 'ALL',
    eventFilter !== 'ALL',
    goalFilter !== 'ALL',
    dateFrom !== '',
    dateTo !== '',
    searchQuery.trim() !== '',
  ].filter(Boolean).length;
  const filtersActive = activeFiltersCount > 0;
  // Phones fold these filters behind “Bộ lọc”; one in use keeps the panel open.
  const filterPanelOpen =
    filtersOpen ||
    priorityFilter !== 'ALL' ||
    eventFilter !== 'ALL' ||
    goalFilter !== 'ALL' ||
    dateFrom !== '' ||
    dateTo !== '';

  const filteredItems = useMemo(
    () =>
      shoppingData.items.filter((item) => {
        if (!matchesShoppingSearch(item, searchQuery)) return false;
        if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
        if (priorityFilter !== 'ALL' && item.priority !== priorityFilter) return false;
        if (eventFilter !== 'ALL' && item.eventId !== eventFilter) return false;
        if (goalFilter !== 'ALL' && item.savingsGoalId !== goalFilter) return false;
        if (dateFrom || dateTo) {
          if (!item.plannedDate) return false;
          if (dateFrom && item.plannedDate < dateFrom) return false;
          if (dateTo && item.plannedDate > dateTo) return false;
        }
        return true;
      }),
    [
      shoppingData.items,
      searchQuery,
      statusFilter,
      priorityFilter,
      eventFilter,
      goalFilter,
      dateFrom,
      dateTo,
    ],
  );

  const sortedItems = useMemo(() => sortShoppingItems(filteredItems, sort), [filteredItems, sort]);

  const nextPurchase = useMemo(() => {
    const planned = shoppingData.items
      .filter((item) => item.status === 'PLANNED')
      .slice()
      .sort((a, b) => {
        const aDate = a.plannedDate ?? '9999-12-31';
        const bDate = b.plannedDate ?? '9999-12-31';
        return aDate.localeCompare(bDate) || a.name.localeCompare(b.name);
      });
    return planned[0] ?? null;
  }, [shoppingData.items]);

  const highPriorityCount = useMemo(
    () =>
      shoppingData.items.filter((item) => item.status === 'PLANNED' && item.priority === 'HIGH')
        .length,
    [shoppingData.items],
  );

  const setEventParam = (value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value === 'ALL') next.delete('event');
    else next.set('event', value);
    setSearchParams(next, { replace: true });
  };

  const resetFilters = () => {
    setStatusFilter('ALL');
    setPriorityFilter('ALL');
    setGoalFilter('ALL');
    setDateFrom('');
    setDateTo('');
    setSearchQuery('');
    setEventParam('ALL');
  };

  const handleSaveItem = async (next: ShoppingItem) => {
    const exists = shoppingData.items.some((entry) => entry.id === next.id);
    await saveShopping({
      items: exists
        ? shoppingData.items.map((entry) => (entry.id === next.id ? next : entry))
        : [...shoppingData.items, next],
    });
    setDialog(null);
    notify(exists ? tr('Đã cập nhật món đồ.') : tr('Đã thêm món đồ vào kế hoạch mua sắm.'));
  };

  const handlePurchase = async (details: PurchaseDetails) => {
    if (!purchaseTarget) return;
    const item = purchaseTarget;
    const linkedEvent = item.eventId ? eventById.get(item.eventId) : undefined;
    await markPurchased(item, details);
    setPurchaseTarget(null);
    notify(
      tr(
        'Đã mua “{0}” với giá {1}.{2}',
        item.name,
        formatVnd(details.actualPrice),
        linkedEvent ? tr(' Đã thêm khoản chi thực tế vào sự kiện liên kết.') : '',
      ),
    );
  };

  const handleRevert = async (item: ShoppingItem) => {
    const linkedEvent = item.eventId ? eventById.get(item.eventId) : undefined;
    try {
      await revertPurchase(item);
      notify(
        tr(
          'Đã hoàn tác mua “{0}” và trả lại trạng thái đang lên kế hoạch.{1}{2}',
          item.name,
          USE_PREVIEW_STORES ? '' : tr(' Đã xoá khoản chi đã ghi nên số dư được hoàn lại.'),
          linkedEvent ? tr(' Đã gỡ khoản chi tự thêm khỏi sự kiện.') : '',
        ),
      );
    } catch (error) {
      notify(getApiErrorMessage(error, tr('Không thể hoàn tác mua món đồ này. Vui lòng thử lại.')));
    }
  };

  const handleCancelItem = async (item: ShoppingItem) => {
    try {
      await saveShopping({
        items: shoppingData.items.map((entry) =>
          entry.id === item.id ? { ...entry, status: 'CANCELLED' as const } : entry,
        ),
      });
      notify(tr('Đã huỷ món “{0}”.', item.name));
    } catch (error) {
      notify(getApiErrorMessage(error, tr('Không thể huỷ món đồ này. Vui lòng thử lại.')));
    }
  };

  const handleRestoreItem = async (item: ShoppingItem) => {
    try {
      await saveShopping({
        items: shoppingData.items.map((entry) =>
          entry.id === item.id ? { ...entry, status: 'PLANNED' as const } : entry,
        ),
      });
      notify(tr('Đã khôi phục “{0}” vào kế hoạch mua sắm.', item.name));
    } catch (error) {
      notify(getApiErrorMessage(error, tr('Không thể khôi phục món đồ này. Vui lòng thử lại.')));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const { id, name } = deleteTarget;
    try {
      await saveShopping({ items: shoppingData.items.filter((entry) => entry.id !== id) });
      setDeleteTarget(null);
      notify(tr('Đã xoá “{0}” khỏi kế hoạch mua sắm.', name));
    } catch (error) {
      notify(getApiErrorMessage(error, tr('Không thể xoá món đồ này. Vui lòng thử lại.')));
    }
  };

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
          onRetry={retryLoad}
          label={tr('Đang tải kế hoạch mua sắm…')}
        />
      ) : (
        <div className="space-y-5">
          <section aria-labelledby="shopping-page-heading" className="ledger-rule">
            {/* From sm the actions sit beside the title, so the description gets the full width. */}
            <div className="sm:grid sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <h1
                id="shopping-page-heading"
                className="font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[28px]"
              >
                {tr('Mua sắm')}
              </h1>
              <p className="mt-1 text-sm leading-5 text-text-secondary sm:col-span-2 sm:row-start-2">
                {tr(
                  'Lên danh sách món muốn mua, ưu tiên và gắn với sự kiện hoặc quỹ tiết kiệm. Chỉ ghi chi thực tế khi bạn đã mua.',
                )}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2 sm:col-start-2 sm:row-start-1 sm:mt-0">
                <Button asChild variant="outline">
                  <Link to="/calendar">
                    <CalendarDays className="size-4" aria-hidden="true" />
                    {tr('Lịch & Sự kiện')}
                  </Link>
                </Button>
                <Button
                  type="button"
                  {...prefetchItemDialog}
                  onClick={() => {
                    setDialog({ item: null, defaultEventId: null });
                  }}
                >
                  <Plus className="size-4" aria-hidden="true" />
                  {tr('Thêm món đồ')}
                </Button>
              </div>
            </div>
          </section>

          <PageGuide
            id="shopping"
            summary={tr(
              'Lên danh sách món định mua cùng giá dự kiến. Chỉ khi bạn bấm “Đã mua”, FinMate mới ghi một khoản chi thật vào tài khoản.',
            )}
            steps={[
              tr(
                'Bấm “Thêm món đồ”, nhập tên và giá dự kiến. Ngày dự kiến mua và mức ưu tiên giúp bạn sắp xếp, lọc và biết món nào cần mua trước.',
              ),
              tr(
                '“Tổng dự kiến” cộng giá dự kiến của các món đang lên kế hoạch; món đã mua hoặc đã huỷ không được tính.',
              ),
              tr(
                'Đến ngày dự kiến mua, FinMate nhắc bạn trong mục thông báo; qua ngày đó mà chưa mua, món hiện “Quá hạn”.',
              ),
              tr(
                'Bấm “Đã mua” và nhập giá thực tế, tài khoản, danh mục: FinMate ghi đúng một khoản chi, trừ vào số dư tài khoản và tính vào ngân sách tháng. Món gắn sự kiện còn được cộng vào chi phí thực tế của sự kiện.',
              ),
              tr(
                'Ghi nhầm? “Hoàn tác mua” xoá khoản chi đó và đưa món về “Đang lên kế hoạch”. Món đã mua cần hoàn tác trước khi xoá.',
              ),
            ]}
          />

          <section
            aria-label={tr('Tổng quan mua sắm')}
            className="grid rounded-card border border-border bg-card md:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] md:divide-x md:divide-border"
          >
            <div className="min-w-0 p-4 sm:px-5 xl:grid xl:grid-cols-2 xl:divide-x xl:divide-border">
              <div className="min-w-0 xl:pr-5">
                <p className="text-[12px] font-semibold text-text-secondary">
                  {tr('Tổng dự kiến')}
                </p>
                <p className="mt-1 font-display text-[28px] font-extrabold leading-9 tracking-[-0.02em] text-navy-950 tabular-nums sm:text-[32px] sm:leading-10">
                  {formatVnd(summary.plannedTotal)}
                </p>
                <p className="mt-0.5 text-[12.5px] leading-5 text-text-secondary">
                  {tr('{0} món đang lên kế hoạch', summary.plannedItems)}
                </p>
              </div>

              <div className="mt-3 min-w-0 border-t border-border pt-3 xl:mt-0 xl:border-t-0 xl:pl-5 xl:pt-0">
                <p className="text-[12px] font-semibold text-text-secondary">{tr('Món sắp mua')}</p>
                {nextPurchase ? (
                  <>
                    <p className="mt-1 truncate text-sm font-semibold text-navy-950">
                      {nextPurchase.name}
                    </p>
                    <p className="text-[12px] leading-5 text-text-secondary tabular-nums">
                      {tr(
                        '{0} · {1} · Ưu tiên {2}{3}',
                        formatVnd(nextPurchase.estimatedPrice),
                        plannedDateLabel(nextPurchase, today),
                        SHOPPING_PRIORITY_LABELS[nextPurchase.priority].toLowerCase(),
                        nextPurchase.eventId && eventById.get(nextPurchase.eventId)
                          ? tr(' · Gắn sự kiện')
                          : '',
                      )}
                    </p>
                    {highPriorityCount > 0 ? (
                      <p className="text-[12px] leading-5 text-text-secondary">
                        {tr('{0} món ưu tiên cao', highPriorityCount)}
                      </p>
                    ) : null}
                  </>
                ) : (
                  <p className="mt-1 text-[12.5px] leading-5 text-text-secondary">
                    {tr('Chưa có món nào đang lên kế hoạch. Thêm món đầu tiên để bắt đầu nhé!')}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-col divide-y divide-border border-t border-border md:border-t-0 xl:grid xl:grid-cols-3 xl:divide-x xl:divide-y-0">
              <div className="flex flex-1 items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5 xl:flex-col xl:items-start xl:justify-start xl:py-4">
                <div>
                  <p className="text-[12px] font-semibold text-text-secondary">{tr('Quá hạn')}</p>
                  <p className="mt-0.5 text-[11.5px] leading-4 text-text-secondary">
                    {summary.overdueCount > 0
                      ? tr('Món chưa mua đã qua ngày dự kiến.')
                      : tr('Không có món nào trễ hẹn.')}
                  </p>
                </div>
                <p
                  className={cn(
                    'font-display text-[17px] font-bold leading-6 tabular-nums',
                    summary.overdueCount > 0 ? 'text-danger-text' : 'text-navy-950',
                  )}
                >
                  {summary.overdueCount}
                </p>
              </div>
              <div className="flex flex-1 items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5 xl:flex-col xl:items-start xl:justify-start xl:py-4">
                <div>
                  <p className="text-[12px] font-semibold text-text-secondary">
                    {tr('Đã mua tháng này')}
                  </p>
                  <p className="mt-0.5 text-[11.5px] leading-4 text-text-secondary">
                    {tr(
                      '{0} món · tháng {1}',
                      summary.purchasedThisMonthCount,
                      today.slice(5, 7).replace(/^0/, ''),
                    )}
                  </p>
                </div>
                <p className="font-display text-[17px] font-bold leading-6 text-navy-950 tabular-nums">
                  {formatVnd(summary.purchasedThisMonth)}
                </p>
              </div>
              <div className="flex-1 px-4 py-2.5 xl:py-4">
                <div className="flex items-center justify-between gap-x-4 gap-y-1 xl:flex-col xl:items-start">
                  <div>
                    <p className="text-[12px] font-semibold text-text-secondary">
                      {tr('Tiến độ mua')}
                    </p>
                    <p className="mt-0.5 text-[11.5px] leading-4 text-text-secondary">
                      {tr(
                        '{0} đã mua · {1} đã huỷ',
                        summary.purchasedItems,
                        summary.cancelledItems,
                      )}
                    </p>
                  </div>
                  <p className="font-display text-[17px] font-bold leading-6 text-navy-950 tabular-nums">
                    {summary.purchasedSharePct}%
                  </p>
                </div>
                <div
                  role="progressbar"
                  aria-label={tr('Tiến độ mua sắm')}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={summary.purchasedSharePct}
                  className="mt-2 h-2 w-full overflow-hidden rounded-full bg-surface-track"
                >
                  <div
                    className="h-full rounded-full bg-success"
                    style={{ width: `${summary.purchasedSharePct}%` }}
                  />
                </div>
              </div>
            </div>
          </section>

          <section
            aria-label={tr('Danh sách mua sắm')}
            className="rounded-card border border-border bg-card p-4 sm:p-5"
          >
            {/* One toolbar: heading, search, status and sort; the other filters sit in the row below. */}
            <div className="flex flex-wrap items-end gap-x-3 gap-y-2.5">
              <div className="mr-auto">
                <h2 className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950">
                  {tr('Danh sách mua sắm')}
                </h2>
                <p className="text-[12px] leading-4 text-text-secondary tabular-nums">
                  {tr('Hiển thị {0}/{1} món', sortedItems.length, summary.totalItems)}
                  {filtersActive ? <span>{tr(' · {0} bộ lọc', activeFiltersCount)}</span> : null}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="sm:hidden"
                aria-expanded={filterPanelOpen}
                aria-controls="shopping-filters"
                onClick={() => setFiltersOpen(!filterPanelOpen)}
              >
                <SlidersHorizontal className="size-4" aria-hidden="true" />
                {tr('Bộ lọc')}
              </Button>

              <div className="basis-full space-y-1 sm:min-w-[180px] sm:max-w-sm sm:flex-1 sm:basis-0">
                <label
                  htmlFor="filter-search"
                  className="text-[11px] font-semibold text-text-secondary"
                >
                  {tr('Tìm kiếm')}
                </label>
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-tertiary"
                    aria-hidden="true"
                  />
                  <Input
                    id="filter-search"
                    type="search"
                    value={searchQuery}
                    onChange={(changeEvent) => {
                      setSearchQuery(changeEvent.target.value);
                    }}
                    placeholder={tr('Tìm theo tên, ghi chú hoặc đường dẫn…')}
                    className="pl-9 pr-12 text-[12px] lg:pr-10"
                  />
                  {searchQuery ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                      }}
                      aria-label={tr('Xoá từ khoá tìm kiếm')}
                      className="absolute right-0.5 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-control text-text-tertiary transition-colors hover:bg-surface-hover hover:text-navy-950 lg:size-9"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="grid basis-full grid-cols-2 gap-2.5 sm:basis-auto sm:grid-cols-[164px_186px]">
                <div className="space-y-1">
                  <label
                    htmlFor="filter-status"
                    className="text-[11px] font-semibold text-text-secondary"
                  >
                    {tr('Trạng thái')}
                  </label>
                  <Select
                    id="filter-status"
                    value={statusFilter}
                    onChange={(changeEvent) => {
                      setStatusFilter(changeEvent.target.value as 'ALL' | ShoppingStatus);
                    }}
                    className="text-[12px]"
                  >
                    <option value="ALL">{tr('Tất cả trạng thái')}</option>
                    {SHOPPING_STATUS_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="shopping-sort"
                    className="text-[11px] font-semibold text-text-secondary"
                  >
                    {tr('Sắp xếp')}
                  </label>
                  <Select
                    id="shopping-sort"
                    value={sort}
                    onChange={(changeEvent) => {
                      setSort(changeEvent.target.value as ShoppingSort);
                    }}
                    className="text-[12px]"
                  >
                    {SHOPPING_SORT_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
            </div>

            <div
              id="shopping-filters"
              className={cn(
                'mt-2.5 grid grid-cols-2 items-end gap-2.5 sm:grid-cols-3 md:grid-cols-[repeat(4,minmax(0,1fr))_auto]',
                !filterPanelOpen && 'max-sm:hidden',
              )}
            >
              <div className="space-y-1">
                <label
                  htmlFor="filter-priority"
                  className="text-[11px] font-semibold text-text-secondary"
                >
                  {tr('Ưu tiên')}
                </label>
                <Select
                  id="filter-priority"
                  value={priorityFilter}
                  onChange={(changeEvent) => {
                    setPriorityFilter(changeEvent.target.value as 'ALL' | ShoppingPriority);
                  }}
                  className="text-[12px]"
                >
                  <option value="ALL">{tr('Tất cả ưu tiên')}</option>
                  {SHOPPING_PRIORITY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="filter-event"
                  className="text-[11px] font-semibold text-text-secondary"
                >
                  {tr('Sự kiện')}
                </label>
                <Select
                  id="filter-event"
                  value={eventFilter}
                  onChange={(changeEvent) => {
                    setEventParam(changeEvent.target.value);
                  }}
                  className="text-[12px]"
                >
                  <option value="ALL">{tr('Tất cả sự kiện')}</option>
                  {calendarData.events.map((event) => (
                    <option key={event.id} value={event.id}>
                      {event.title}
                    </option>
                  ))}
                </Select>
              </div>

              {USE_PREVIEW_STORES ? (
                <div className="space-y-1">
                  <label
                    htmlFor="filter-goal"
                    className="text-[11px] font-semibold text-text-secondary"
                  >
                    {tr('Quỹ tiết kiệm')}
                  </label>
                  <Select
                    id="filter-goal"
                    value={goalFilter}
                    onChange={(changeEvent) => {
                      setGoalFilter(changeEvent.target.value);
                    }}
                    className="text-[12px]"
                  >
                    <option value="ALL">{tr('Tất cả quỹ')}</option>
                    {SAVINGS_GOAL_OPTIONS.map((goal) => (
                      <option key={goal.id} value={goal.id}>
                        {goal.name}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : null}

              <div className="space-y-1">
                <label
                  htmlFor="filter-date-from"
                  className="text-[11px] font-semibold text-text-secondary"
                >
                  {tr('Dự kiến từ')}
                </label>
                <Input
                  id="filter-date-from"
                  type="date"
                  value={dateFrom}
                  onChange={(changeEvent) => {
                    setDateFrom(
                      isValidDateKey(changeEvent.target.value) ? changeEvent.target.value : '',
                    );
                  }}
                  className="text-[12px]"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="filter-date-to"
                  className="text-[11px] font-semibold text-text-secondary"
                >
                  {tr('Đến')}
                </label>
                <Input
                  id="filter-date-to"
                  type="date"
                  value={dateTo}
                  onChange={(changeEvent) => {
                    setDateTo(
                      isValidDateKey(changeEvent.target.value) ? changeEvent.target.value : '',
                    );
                  }}
                  className="text-[12px]"
                />
              </div>

              <button
                type="button"
                onClick={resetFilters}
                disabled={!filtersActive}
                className="col-span-2 inline-flex min-h-11 items-center justify-center rounded-control px-2.5 py-1 text-[11.5px] font-semibold text-info-text transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:text-text-disabled disabled:hover:bg-transparent sm:col-span-1 lg:min-h-10"
              >
                {tr('Xoá bộ lọc')}
              </button>
            </div>

            {shoppingData.items.length === 0 ? (
              <MiloEmptyState
                className="mt-4"
                mood="saving"
                title={tr('Lên kế hoạch cho món đồ tiếp theo')}
                description={tr(
                  'Thêm món bạn định mua cùng giá dự kiến để biết cần chuẩn bị bao nhiêu tiền. Món trong kế hoạch không ảnh hưởng số dư cho tới khi bạn đánh dấu đã mua.',
                )}
                action={
                  <Button
                    type="button"
                    size="sm"
                    {...prefetchItemDialog}
                    onClick={() => {
                      setDialog({ item: null, defaultEventId: null });
                    }}
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    {tr('Thêm món đầu tiên')}
                  </Button>
                }
              />
            ) : sortedItems.length === 0 ? (
              <div className="mt-4 border-t border-border px-4 py-10 text-center">
                <p className="text-sm font-semibold text-navy-950">
                  {tr('Không có món đồ nào khớp bộ lọc')}
                </p>
                <p className="mx-auto mt-1 max-w-sm text-[12px] leading-5 text-text-secondary">
                  {tr('Đổi bộ lọc hoặc xoá bớt điều kiện để xem các món khác.')}
                </p>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  {filtersActive ? (
                    <Button type="button" size="sm" variant="secondary" onClick={resetFilters}>
                      {tr('Xoá bộ lọc')}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    {...prefetchItemDialog}
                    onClick={() => {
                      setDialog({ item: null, defaultEventId: null });
                    }}
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    {tr('Thêm món đồ')}
                  </Button>
                </div>
              </div>
            ) : (
              <ul className="mt-4 divide-y divide-border border-t border-border">
                {sortedItems.map((item) => {
                  const linkedEvent = item.eventId ? eventById.get(item.eventId) : undefined;
                  const linkedGoal = item.savingsGoalId
                    ? SAVINGS_GOAL_BY_ID.get(item.savingsGoalId)
                    : undefined;
                  const overdue = isShoppingItemOverdue(item, today);
                  return (
                    <li key={item.id}>
                      <article aria-label={item.name} className="py-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
                            <h3
                              className={cn(
                                'break-words text-sm font-semibold leading-5 text-navy-950',
                                item.status === 'CANCELLED' && 'text-text-tertiary line-through',
                              )}
                            >
                              {item.name}
                            </h3>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={cn(
                                  'rounded-control border px-2 py-0.5 text-[11px] font-semibold',
                                  statusChipClass(item.status),
                                )}
                              >
                                {SHOPPING_STATUS_LABELS[item.status]}
                              </span>
                              <span
                                className={cn(
                                  'rounded-control border px-2 py-0.5 text-[11px] font-semibold',
                                  PRIORITY_CHIP[item.priority],
                                )}
                              >
                                {tr(
                                  'Ưu tiên {0}',
                                  SHOPPING_PRIORITY_LABELS[item.priority].toLowerCase(),
                                )}
                              </span>
                            </div>
                          </div>

                          <div className="shrink-0 text-right sm:flex sm:flex-row-reverse sm:items-baseline sm:gap-1.5">
                            <p className="font-display text-[15px] font-extrabold leading-5 text-navy-950 tabular-nums">
                              {formatVnd(item.estimatedPrice)}
                            </p>
                            {item.status === 'PURCHASED' && item.actualPrice !== null ? (
                              <p className="text-[11.5px] leading-4 text-success-text tabular-nums">
                                {tr('Thực tế {0}', formatVnd(item.actualPrice))}
                              </p>
                            ) : (
                              <p className="text-[11.5px] leading-4 text-text-tertiary">
                                {tr('Dự kiến')}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* From sm: details left, every action right; Milo's answer wraps below at full width. */}
                        <div className="mt-1.5 flex flex-col gap-x-4 gap-y-2 sm:flex-row sm:flex-wrap sm:items-center">
                          <div className="min-w-0 sm:min-w-[180px] sm:flex-1">
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] leading-4 text-text-secondary">
                              <span
                                className={cn(
                                  'tabular-nums',
                                  overdue && 'font-semibold text-danger-text',
                                )}
                              >
                                {plannedDateLabel(item, today)}
                                {item.status === 'PURCHASED' && item.purchasedAt
                                  ? tr(' · Đã mua {0}', formatDateVi(item.purchasedAt))
                                  : ''}
                              </span>

                              {linkedEvent ? (
                                <Link
                                  to={`/events/${linkedEvent.id}`}
                                  className="inline-flex min-h-11 items-center gap-1 font-semibold text-info-text hover:underline lg:min-h-6"
                                >
                                  <CalendarDays className="size-3.5" aria-hidden="true" />
                                  {linkedEvent.title}
                                </Link>
                              ) : item.eventId ? (
                                <span className="inline-flex items-center gap-1 text-text-tertiary">
                                  <CalendarDays className="size-3.5" aria-hidden="true" />
                                  {tr('Sự kiện đã xoá')}
                                </span>
                              ) : null}

                              {linkedGoal ? (
                                <Link
                                  to="/savings"
                                  className="inline-flex min-h-11 items-center gap-1 font-semibold text-info-text hover:underline lg:min-h-6"
                                >
                                  <PiggyBank className="size-3.5" aria-hidden="true" />
                                  {linkedGoal.name}
                                </Link>
                              ) : null}

                              {item.url ? (
                                <a
                                  href={item.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex min-h-11 items-center gap-1 font-semibold text-info-text hover:underline lg:min-h-6"
                                >
                                  {tr('Xem sản phẩm')}
                                  <ArrowUpRight className="size-3.5" aria-hidden="true" />
                                </a>
                              ) : null}
                            </div>

                            {item.notes ? (
                              <p className="mt-0.5 whitespace-pre-line text-[12.5px] leading-[18px] text-text-secondary">
                                {item.notes}
                              </p>
                            ) : null}
                          </div>

                          {item.status === 'PLANNED' ? (
                            <ShoppingMiloAdvice itemId={item.id} itemName={item.name}>
                              <Button
                                type="button"
                                size="sm"
                                aria-label={tr('Đánh dấu đã mua {0}', item.name)}
                                {...prefetchPurchaseDialog}
                                onClick={() => {
                                  setPurchaseTarget(item);
                                }}
                                className={ROW_ACTION}
                              >
                                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                                {tr('Đã mua')}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                aria-label={tr('Sửa {0}', item.name)}
                                {...prefetchItemDialog}
                                onClick={() => {
                                  setDialog({ item, defaultEventId: null });
                                }}
                                className={ROW_ACTION}
                              >
                                <Pencil className="size-3.5" aria-hidden="true" />
                                <span className="hidden sm:inline">{tr('Sửa')}</span>
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                aria-label={tr('Huỷ món {0}', item.name)}
                                onClick={() => {
                                  handleCancelItem(item);
                                }}
                                className={ROW_ACTION}
                              >
                                <Ban className="size-3.5" aria-hidden="true" />
                                <span className="hidden sm:inline">{tr('Huỷ món')}</span>
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                aria-label={tr('Xoá {0}', item.name)}
                                onClick={() => {
                                  setDeleteTarget(item);
                                }}
                                className={cn(ROW_ACTION, 'text-danger-text hover:bg-danger-bg')}
                              >
                                <Trash2 className="size-3.5" aria-hidden="true" />
                                <span className="hidden sm:inline">{tr('Xoá')}</span>
                              </Button>
                            </ShoppingMiloAdvice>
                          ) : null}

                          {item.status === 'PURCHASED' ? (
                            <div className="flex shrink-0 items-center gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                aria-label={tr('Hoàn tác mua {0}', item.name)}
                                onClick={() => {
                                  handleRevert(item);
                                }}
                                className={ROW_ACTION}
                              >
                                <RotateCcw className="size-3.5" aria-hidden="true" />
                                {tr('Hoàn tác mua')}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                aria-label={tr('Sửa {0}', item.name)}
                                {...prefetchItemDialog}
                                onClick={() => {
                                  setDialog({ item, defaultEventId: null });
                                }}
                                className={ROW_ACTION}
                              >
                                <Pencil className="size-3.5" aria-hidden="true" />
                                <span className="hidden sm:inline">{tr('Sửa')}</span>
                              </Button>
                              <span className="text-[11.5px] text-text-secondary">
                                {tr('Hoàn tác mua trước khi xoá.')}
                              </span>
                            </div>
                          ) : null}

                          {item.status === 'CANCELLED' ? (
                            <div className="flex shrink-0 items-center gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                aria-label={tr('Khôi phục {0}', item.name)}
                                onClick={() => {
                                  handleRestoreItem(item);
                                }}
                                className={ROW_ACTION}
                              >
                                <RotateCcw className="size-3.5" aria-hidden="true" />
                                {tr('Khôi phục')}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                aria-label={tr('Sửa {0}', item.name)}
                                {...prefetchItemDialog}
                                onClick={() => {
                                  setDialog({ item, defaultEventId: null });
                                }}
                                className={ROW_ACTION}
                              >
                                <Pencil className="size-3.5" aria-hidden="true" />
                                <span className="hidden sm:inline">{tr('Sửa')}</span>
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                aria-label={tr('Xoá {0}', item.name)}
                                onClick={() => {
                                  setDeleteTarget(item);
                                }}
                                className={cn(ROW_ACTION, 'text-danger-text hover:bg-danger-bg')}
                              >
                                <Trash2 className="size-3.5" aria-hidden="true" />
                                <span className="hidden sm:inline">{tr('Xoá')}</span>
                              </Button>
                            </div>
                          ) : null}
                        </div>
                      </article>
                    </li>
                  );
                })}
              </ul>
            )}

            <p className="border-t border-border pt-3 text-[12px] leading-[18px] text-text-secondary">
              {USE_PREVIEW_STORES
                ? tr(
                    'Món đang lên kế hoạch không ảnh hưởng số dư hay báo cáo. Khi nối API, “Đã mua” sẽ tạo đúng một khoản chi và tự thêm chi phí cho sự kiện liên kết.',
                  )
                : tr(
                    'Món đang lên kế hoạch không ảnh hưởng số dư hay báo cáo. Khi đánh dấu “Đã mua”, FinMate tạo đúng một khoản chi và tự thêm chi phí cho sự kiện liên kết.',
                  )}
            </p>
          </section>
        </div>
      )}

      {dialog ? (
        <LazyItemFormDialog
          item={dialog.item}
          events={calendarData.events}
          savingsGoals={SAVINGS_GOAL_OPTIONS}
          defaultEventId={dialog.defaultEventId}
          plannedTotal={summary.plannedTotal}
          onClose={() => {
            setDialog(null);
          }}
          onSubmit={handleSaveItem}
        />
      ) : null}

      {purchaseTarget ? (
        <LazyMarkPurchasedDialog
          item={purchaseTarget}
          eventTitle={
            purchaseTarget.eventId ? (eventById.get(purchaseTarget.eventId)?.title ?? null) : null
          }
          onClose={() => {
            setPurchaseTarget(null);
          }}
          onSubmit={handlePurchase}
        />
      ) : null}

      {deleteTarget ? (
        <Modal title={tr('Xoá món đồ?')} onClose={() => setDeleteTarget(null)}>
          <p className="text-sm leading-6 text-text-secondary">
            {tr('Bạn có chắc muốn xoá ')}
            <span className="font-semibold text-navy-950">“{deleteTarget.name}”</span>
            {tr(
              ' khỏi kế hoạch mua sắm? Thao tác này không ảnh hưởng giao dịch hay sự kiện liên kết.',
            )}
          </p>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={() => setDeleteTarget(null)}>
              {tr('Giữ lại')}
            </Button>
            <Button type="button" variant="destructive" onClick={handleDelete}>
              {tr('Xoá món đồ')}
            </Button>
          </div>
        </Modal>
      ) : null}

      <Toast message={toast?.message ?? null} />
    </AppShell>
  );
}
