import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Ban,
  CalendarDays,
  CheckCircle2,
  CircleAlert,
  PiggyBank,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
  Sparkles,
  Tag,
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
import { SummaryTile } from '@/features/goals/components/SummaryTile';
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

const PRIORITY_CHIP: Record<ShoppingPriority, string> = {
  HIGH: 'border-danger/25 bg-danger-bg text-danger-text',
  MEDIUM: 'border-[#f4d5bd] bg-[#fff3e4] text-[#a55a08]',
  LOW: 'border-border bg-surface-subtle text-text-secondary',
};

const PRIORITY_ACCENT: Record<ShoppingPriority, string> = {
  HIGH: 'border-l-[#ef6a5b]',
  MEDIUM: 'border-l-[#f6a524]',
  LOW: 'border-l-[#cbd2e1]',
};

function statusChipClass(status: ShoppingStatus): string {
  if (status === 'PURCHASED') return 'border-success/30 bg-success-bg text-success-text';
  if (status === 'CANCELLED')
    return 'border-border bg-surface-track text-text-secondary line-through';
  return 'border-warning/30 bg-warning-bg text-warning-text';
}

const prefetchItemDialog = intentPrefetch(preloadItemFormDialog);
const prefetchPurchaseDialog = intentPrefetch(preloadMarkPurchasedDialog);

function plannedDateLabel(item: ShoppingItem, today: string): string {
  if (!item.plannedDate) return 'Chưa chọn ngày';
  if (isShoppingItemOverdue(item, today)) {
    return `Quá hạn ${Math.max(1, daysBetween(item.plannedDate, today))} ngày`;
  }
  if (item.status === 'PLANNED' && item.plannedDate === today) return 'Dự kiến hôm nay';
  return `Dự kiến ${formatDateVi(item.plannedDate)}`;
}

/**
 * `/shopping` — Shopping Planner preview (docs/PRD.md §6.9): filters, sorting,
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
    document.title = 'Mua sắm · FinMate';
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
    notify(exists ? 'Đã cập nhật món đồ.' : 'Đã thêm món đồ vào kế hoạch mua sắm.');
  };

  const handlePurchase = async (details: PurchaseDetails) => {
    if (!purchaseTarget) return;
    const item = purchaseTarget;
    const linkedEvent = item.eventId ? eventById.get(item.eventId) : undefined;
    await markPurchased(item, details);
    setPurchaseTarget(null);
    notify(
      `Đã mua “${item.name}” với giá ${formatVnd(details.actualPrice)}.${
        linkedEvent ? ' Đã thêm khoản chi thực tế vào sự kiện liên kết.' : ''
      }`,
    );
  };

  const handleRevert = async (item: ShoppingItem) => {
    const linkedEvent = item.eventId ? eventById.get(item.eventId) : undefined;
    try {
      await revertPurchase(item);
      notify(
        `Đã hoàn tác mua “${item.name}” và trả lại trạng thái đang lên kế hoạch.${
          USE_PREVIEW_STORES ? '' : ' Đã xoá khoản chi đã ghi nên số dư được hoàn lại.'
        }${linkedEvent ? ' Đã gỡ khoản chi tự thêm khỏi sự kiện.' : ''}`,
      );
    } catch (error) {
      notify(getApiErrorMessage(error, 'Không thể hoàn tác mua món đồ này. Vui lòng thử lại.'));
    }
  };

  const handleCancelItem = async (item: ShoppingItem) => {
    try {
      await saveShopping({
        items: shoppingData.items.map((entry) =>
          entry.id === item.id ? { ...entry, status: 'CANCELLED' as const } : entry,
        ),
      });
      notify(`Đã huỷ món “${item.name}”.`);
    } catch (error) {
      notify(getApiErrorMessage(error, 'Không thể huỷ món đồ này. Vui lòng thử lại.'));
    }
  };

  const handleRestoreItem = async (item: ShoppingItem) => {
    try {
      await saveShopping({
        items: shoppingData.items.map((entry) =>
          entry.id === item.id ? { ...entry, status: 'PLANNED' as const } : entry,
        ),
      });
      notify(`Đã khôi phục “${item.name}” vào kế hoạch mua sắm.`);
    } catch (error) {
      notify(getApiErrorMessage(error, 'Không thể khôi phục món đồ này. Vui lòng thử lại.'));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const { id, name } = deleteTarget;
    try {
      await saveShopping({ items: shoppingData.items.filter((entry) => entry.id !== id) });
      setDeleteTarget(null);
      notify(`Đã xoá “${name}” khỏi kế hoạch mua sắm.`);
    } catch (error) {
      notify(getApiErrorMessage(error, 'Không thể xoá món đồ này. Vui lòng thử lại.'));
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
          label="Đang tải kế hoạch mua sắm…"
        />
      ) : (
        <div className="mx-auto max-w-6xl space-y-5">
          <section
            aria-labelledby="shopping-page-heading"
            className="relative overflow-hidden rounded-card border border-[#f6c6bd] p-5 shadow-card sm:p-6"
            style={{
              backgroundImage:
                'radial-gradient(420px 220px at 92% 8%, rgba(251, 113, 93, 0.28), transparent 68%), radial-gradient(340px 200px at 4% 100%, rgba(253, 186, 116, 0.32), transparent 70%), linear-gradient(115deg, #ffe8e0 0%, #fff2e8 50%, #fff8f1 100%)',
            }}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 200 200"
              className="pointer-events-none absolute -right-10 -top-12 size-56 opacity-45"
            >
              <rect
                x="44"
                y="70"
                width="112"
                height="98"
                rx="22"
                fill="none"
                stroke="#f5a895"
                strokeWidth="2"
              />
              <path
                d="M72 74V58a28 28 0 0 1 56 0v16"
                fill="none"
                stroke="#f5a895"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <circle cx="86" cy="104" r="4" fill="#f6a524" />
              <circle cx="114" cy="104" r="4" fill="#ef6a5b" />
              <path
                d="M38 58l26-8 12 22-26 8z"
                fill="none"
                stroke="#f5c48a"
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <circle cx="55" cy="58" r="3" fill="#f5c48a" />
            </svg>

            <div className="relative grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(240px,285px)] lg:items-center">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-pill border border-[#f6c6bd] bg-white/75 px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#b4442f]">
                  <Tag className="size-3.5" aria-hidden="true" />
                  Kế hoạch mua sắm
                </span>
                <h1
                  id="shopping-page-heading"
                  className="mt-2 font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[28px]"
                >
                  Mua sắm
                </h1>
                <p className="mt-0.5 max-w-[540px] text-sm leading-5 text-text-secondary">
                  Lên danh sách món muốn mua, ưu tiên và gắn với sự kiện hoặc quỹ tiết kiệm — chỉ
                  ghi chi thực tế khi bạn đã mua.
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    className="bg-[linear-gradient(135deg,#f9735f_0%,#d94f3a_100%)] shadow-[0_8px_18px_rgba(217,79,58,0.24)] hover:bg-[linear-gradient(135deg,#f47b68_0%,#c94733_100%)]"
                    {...prefetchItemDialog}
                    onClick={() => {
                      setDialog({ item: null, defaultEventId: null });
                    }}
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    Thêm món đồ
                  </Button>
                  <Link
                    to="/calendar"
                    className="inline-flex h-10 items-center gap-1.5 rounded-control border border-white/75 bg-white/70 px-3.5 text-[12.5px] font-semibold text-navy-950 transition-colors hover:bg-white"
                  >
                    <CalendarDays className="size-4" aria-hidden="true" />
                    Lịch &amp; Sự kiện
                  </Link>
                </div>
              </div>

              <div className="rounded-inner border border-white/75 bg-white/65 p-3.5 backdrop-blur-sm">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[#b4442f]">
                  Món sắp mua
                </p>
                {nextPurchase ? (
                  <>
                    <div className="mt-1.5 flex items-center gap-2">
                      <span
                        className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-[linear-gradient(140deg,#fb927f_0%,#e2533f_100%)] text-white shadow-[0_6px_14px_rgba(226,83,63,0.24)]"
                        aria-hidden="true"
                      >
                        <ShoppingBag className="size-[18px]" strokeWidth={2} />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-navy-950">
                          {nextPurchase.name}
                        </p>
                        <p className="truncate text-[11.5px] text-text-secondary tabular-nums">
                          {formatVnd(nextPurchase.estimatedPrice)} ·{' '}
                          {plannedDateLabel(nextPurchase, today)}
                        </p>
                      </div>
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <span
                        className={cn(
                          'rounded-pill border px-2 py-0.5 text-[10.5px] font-semibold',
                          PRIORITY_CHIP[nextPurchase.priority],
                        )}
                      >
                        Ưu tiên {SHOPPING_PRIORITY_LABELS[nextPurchase.priority].toLowerCase()}
                      </span>
                      {nextPurchase.eventId && eventById.get(nextPurchase.eventId) ? (
                        <span className="rounded-pill border border-[#f6c6bd] bg-white/80 px-2 py-0.5 text-[10.5px] font-semibold text-[#b4442f]">
                          Gắn sự kiện
                        </span>
                      ) : null}
                      {highPriorityCount > 0 ? (
                        <span className="rounded-pill border border-[#f6c6bd] bg-white/80 px-2 py-0.5 text-[10.5px] font-semibold text-text-secondary">
                          {highPriorityCount} món ưu tiên cao
                        </span>
                      ) : null}
                    </div>
                  </>
                ) : (
                  <p className="mt-1.5 text-[12.5px] leading-5 text-text-secondary">
                    Chưa có món nào đang lên kế hoạch. Thêm món đầu tiên để bắt đầu nhé!
                  </p>
                )}
              </div>
            </div>
          </section>

          <PageGuide
            id="shopping"
            summary="Lên danh sách món định mua cùng giá dự kiến. Chỉ khi bạn bấm “Đã mua”, FinMate mới ghi một khoản chi thật vào tài khoản."
            steps={[
              'Bấm “Thêm món đồ”, nhập tên và giá dự kiến. Ngày dự kiến mua và mức ưu tiên giúp bạn sắp xếp, lọc và biết món nào cần mua trước.',
              '“Tổng dự kiến” cộng giá dự kiến của các món đang lên kế hoạch; món đã mua hoặc đã huỷ không được tính.',
              'Đến ngày dự kiến mua, FinMate nhắc bạn trong mục thông báo; qua ngày đó mà chưa mua, món hiện “Quá hạn”.',
              'Bấm “Đã mua” và nhập giá thực tế, tài khoản, danh mục: FinMate ghi đúng một khoản chi, trừ vào số dư tài khoản và tính vào ngân sách tháng. Món gắn sự kiện còn được cộng vào chi phí thực tế của sự kiện.',
              'Ghi nhầm? “Hoàn tác mua” xoá khoản chi đó và đưa món về “Đang lên kế hoạch”. Món đã mua cần hoàn tác trước khi xoá.',
            ]}
          />

          <section
            aria-label="Tổng quan mua sắm"
            className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
          >
            <SummaryTile
              tone="shopping"
              label="Tổng dự kiến"
              value={formatVnd(summary.plannedTotal)}
              hint={`${summary.plannedItems} món đang lên kế hoạch`}
            />
            <SummaryTile
              tone="shopping"
              label="Quá hạn"
              value={String(summary.overdueCount)}
              hint={
                summary.overdueCount > 0
                  ? 'Món chưa mua đã qua ngày dự kiến.'
                  : 'Không có món nào trễ hẹn.'
              }
            />
            <SummaryTile
              tone="shopping"
              label="Đã mua tháng này"
              value={formatVnd(summary.purchasedThisMonth)}
              hint={`${summary.purchasedThisMonthCount} món · tháng ${today.slice(5, 7).replace(/^0/, '')}`}
            />
            <SummaryTile
              tone="shopping"
              label="Tiến độ mua"
              value={`${summary.purchasedSharePct}%`}
              hint={`${summary.purchasedItems} đã mua · ${summary.cancelledItems} đã huỷ`}
              progress={{ pct: summary.purchasedSharePct, label: 'Tiến độ mua sắm' }}
            />
          </section>

          <section
            aria-label="Danh sách mua sắm"
            className="rounded-card border border-border bg-card p-4 shadow-card sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-[linear-gradient(140deg,#fb927f_0%,#e2533f_100%)] text-white"
                >
                  <ShoppingBag className="size-[18px]" strokeWidth={2} />
                </span>
                <div>
                  <h2 className="font-display text-[16px] font-bold leading-6 tracking-[-0.015em] text-navy-950">
                    Danh sách mua sắm
                  </h2>
                  <p className="text-[11.5px] leading-4 text-text-secondary tabular-nums">
                    Hiển thị {sortedItems.length}/{summary.totalItems} món
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="shopping-sort"
                  className="text-[11.5px] font-semibold text-text-secondary"
                >
                  Sắp xếp
                </label>
                <Select
                  id="shopping-sort"
                  value={sort}
                  onChange={(changeEvent) => {
                    setSort(changeEvent.target.value as ShoppingSort);
                  }}
                  wrapperClassName="w-[186px]"
                  className="h-9 text-[12px]"
                >
                  {SHOPPING_SORT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="mt-3 rounded-inner border border-[#f6ddd4] bg-[#fff8f4] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[#b4442f]">
                  <Tag className="size-3.5" aria-hidden="true" />
                  Bộ lọc
                  {activeFiltersCount > 0 ? (
                    <span className="rounded-pill bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#b4442f]">
                      {activeFiltersCount}
                    </span>
                  ) : null}
                </p>
                <button
                  type="button"
                  onClick={resetFilters}
                  disabled={!filtersActive}
                  className="rounded-control px-2 py-1 text-[11.5px] font-semibold text-[#b4442f] transition-colors hover:bg-white disabled:cursor-not-allowed disabled:text-text-disabled disabled:hover:bg-transparent"
                >
                  Xoá bộ lọc
                </button>
              </div>

              <div className="mt-2.5 space-y-1">
                <label
                  htmlFor="filter-search"
                  className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-text-secondary"
                >
                  Tìm kiếm
                </label>
                <div className="relative max-w-xl">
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
                    placeholder="Tìm theo tên, ghi chú hoặc đường dẫn…"
                    className="h-9 pl-9 pr-9 text-[12px]"
                  />
                  {searchQuery ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                      }}
                      aria-label="Xoá từ khoá tìm kiếm"
                      className="absolute right-2 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-control text-text-tertiary transition-colors hover:bg-surface-hover hover:text-navy-950"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                <div className="space-y-1 xl:col-span-1">
                  <label
                    htmlFor="filter-status"
                    className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-text-secondary"
                  >
                    Trạng thái
                  </label>
                  <Select
                    id="filter-status"
                    value={statusFilter}
                    onChange={(changeEvent) => {
                      setStatusFilter(changeEvent.target.value as 'ALL' | ShoppingStatus);
                    }}
                    className="h-9 text-[12px]"
                  >
                    <option value="ALL">Tất cả trạng thái</option>
                    {SHOPPING_STATUS_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="filter-priority"
                    className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-text-secondary"
                  >
                    Ưu tiên
                  </label>
                  <Select
                    id="filter-priority"
                    value={priorityFilter}
                    onChange={(changeEvent) => {
                      setPriorityFilter(changeEvent.target.value as 'ALL' | ShoppingPriority);
                    }}
                    className="h-9 text-[12px]"
                  >
                    <option value="ALL">Tất cả ưu tiên</option>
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
                    className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-text-secondary"
                  >
                    Sự kiện
                  </label>
                  <Select
                    id="filter-event"
                    value={eventFilter}
                    onChange={(changeEvent) => {
                      setEventParam(changeEvent.target.value);
                    }}
                    className="h-9 text-[12px]"
                  >
                    <option value="ALL">Tất cả sự kiện</option>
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
                      className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-text-secondary"
                    >
                      Quỹ tiết kiệm
                    </label>
                    <Select
                      id="filter-goal"
                      value={goalFilter}
                      onChange={(changeEvent) => {
                        setGoalFilter(changeEvent.target.value);
                      }}
                      className="h-9 text-[12px]"
                    >
                      <option value="ALL">Tất cả quỹ</option>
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
                    className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-text-secondary"
                  >
                    Dự kiến từ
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
                    className="h-9 text-[12px]"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="filter-date-to"
                    className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-text-secondary"
                  >
                    Đến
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
                    className="h-9 text-[12px]"
                  />
                </div>
              </div>
            </div>

            {shoppingData.items.length === 0 ? (
              <MiloEmptyState
                className="mt-4"
                mood="saving"
                title="Lên kế hoạch cho món đồ tiếp theo"
                description="Thêm món bạn định mua cùng giá dự kiến để biết cần chuẩn bị bao nhiêu tiền. Món trong kế hoạch không ảnh hưởng số dư cho tới khi bạn đánh dấu đã mua."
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
                    Thêm món đầu tiên
                  </Button>
                }
              />
            ) : sortedItems.length === 0 ? (
              <div className="mt-4 rounded-inner border border-dashed border-border-strong bg-surface-subtle px-4 py-10 text-center">
                <span
                  aria-hidden="true"
                  className="mx-auto flex size-11 items-center justify-center rounded-inner bg-white text-[#b4442f] shadow-card"
                >
                  <ShoppingBag className="size-5" strokeWidth={2} />
                </span>
                <p className="mt-2.5 text-[13px] font-semibold text-navy-950">
                  Không có món đồ nào khớp bộ lọc
                </p>
                <p className="mx-auto mt-1 max-w-sm text-[12px] leading-5 text-text-secondary">
                  Đổi bộ lọc hoặc xoá bớt điều kiện để xem các món khác.
                </p>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  {filtersActive ? (
                    <Button type="button" size="sm" variant="secondary" onClick={resetFilters}>
                      Xoá bộ lọc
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
                    Thêm món đồ
                  </Button>
                </div>
              </div>
            ) : (
              <ul className="mt-4 space-y-2.5">
                {sortedItems.map((item) => {
                  const linkedEvent = item.eventId ? eventById.get(item.eventId) : undefined;
                  const linkedGoal = item.savingsGoalId
                    ? SAVINGS_GOAL_BY_ID.get(item.savingsGoalId)
                    : undefined;
                  const overdue = isShoppingItemOverdue(item, today);
                  const iconTile =
                    item.status === 'PURCHASED'
                      ? 'bg-success-bg text-success-text'
                      : item.status === 'CANCELLED'
                        ? 'bg-surface-track text-text-tertiary'
                        : 'bg-[linear-gradient(140deg,#ffb199_0%,#ef6a5b_100%)] text-white';
                  return (
                    <li key={item.id}>
                      <article
                        aria-label={item.name}
                        className={cn(
                          'rounded-inner border border-border border-l-4 bg-white p-3.5 shadow-[0_1px_2px_rgba(23,37,65,0.03)] transition-shadow hover:shadow-card',
                          PRIORITY_ACCENT[item.priority],
                          item.status === 'CANCELLED' && 'bg-surface-subtle/60',
                        )}
                      >
                        <div className="flex items-start gap-3">
                          <span
                            aria-hidden="true"
                            className={cn(
                              'flex size-11 shrink-0 items-center justify-center rounded-inner',
                              iconTile,
                            )}
                          >
                            {item.status === 'PURCHASED' ? (
                              <CheckCircle2 className="size-[20px]" strokeWidth={2} />
                            ) : item.status === 'CANCELLED' ? (
                              <Ban className="size-[20px]" strokeWidth={2} />
                            ) : (
                              <ShoppingBag className="size-[20px]" strokeWidth={2} />
                            )}
                          </span>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                              <div className="min-w-0">
                                <h3
                                  className={cn(
                                    'text-[13.5px] font-semibold leading-5 text-navy-950',
                                    item.status === 'CANCELLED' &&
                                      'text-text-tertiary line-through',
                                  )}
                                >
                                  {item.name}
                                </h3>
                                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={cn(
                                      'rounded-pill border px-2 py-0.5 text-[10px] font-semibold',
                                      statusChipClass(item.status),
                                    )}
                                  >
                                    {SHOPPING_STATUS_LABELS[item.status]}
                                  </span>
                                  <span
                                    className={cn(
                                      'rounded-pill border px-2 py-0.5 text-[10px] font-semibold',
                                      PRIORITY_CHIP[item.priority],
                                    )}
                                  >
                                    Ưu tiên {SHOPPING_PRIORITY_LABELS[item.priority].toLowerCase()}
                                  </span>
                                  {overdue ? (
                                    <span className="inline-flex items-center gap-1 rounded-pill border border-danger/25 bg-danger-bg px-2 py-0.5 text-[10px] font-semibold text-danger-text">
                                      <CircleAlert className="size-3" aria-hidden="true" />
                                      Quá hạn
                                    </span>
                                  ) : null}
                                </div>
                              </div>

                              <div className="text-right">
                                <p className="font-display text-[15px] font-extrabold leading-5 text-navy-950 tabular-nums">
                                  {formatVnd(item.estimatedPrice)}
                                </p>
                                {item.status === 'PURCHASED' && item.actualPrice !== null ? (
                                  <p className="text-[10.5px] leading-4 text-success-text tabular-nums">
                                    Thực tế {formatVnd(item.actualPrice)}
                                  </p>
                                ) : (
                                  <p className="text-[10px] font-semibold uppercase tracking-[0.04em] text-text-tertiary">
                                    Dự kiến
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] leading-4 text-text-secondary">
                              <span
                                className={cn(
                                  'inline-flex items-center gap-1 tabular-nums',
                                  overdue && 'font-semibold text-danger-text',
                                )}
                              >
                                <CalendarDays className="size-3.5" aria-hidden="true" />
                                {plannedDateLabel(item, today)}
                                {item.status === 'PURCHASED' && item.purchasedAt
                                  ? ` · Đã mua ${formatDateVi(item.purchasedAt)}`
                                  : ''}
                              </span>

                              {linkedEvent ? (
                                <Link
                                  to={`/events/${linkedEvent.id}`}
                                  className="inline-flex items-center gap-1 rounded-control font-semibold text-[#b4442f] transition-colors hover:bg-[#fff1eb] hover:text-[#8f3320]"
                                >
                                  <Sparkles className="size-3.5" aria-hidden="true" />
                                  {linkedEvent.title}
                                </Link>
                              ) : item.eventId ? (
                                <span className="inline-flex items-center gap-1 text-text-tertiary">
                                  <Sparkles className="size-3.5" aria-hidden="true" />
                                  Sự kiện đã xoá
                                </span>
                              ) : null}

                              {linkedGoal ? (
                                <Link
                                  to="/savings"
                                  className="inline-flex items-center gap-1 rounded-control font-semibold text-link-teal transition-colors hover:bg-success-bg"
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
                                  className="inline-flex items-center gap-1 rounded-control font-semibold text-info-text transition-colors hover:bg-info-bg"
                                >
                                  Xem sản phẩm
                                  <ArrowUpRight className="size-3.5" aria-hidden="true" />
                                </a>
                              ) : null}
                            </div>

                            {item.notes ? (
                              <p className="mt-2 whitespace-pre-line rounded-inner bg-surface-subtle px-2.5 py-1.5 text-[11.5px] leading-4 text-text-secondary">
                                {item.notes}
                              </p>
                            ) : null}

                            {item.status === 'PLANNED' ? (
                              <ShoppingMiloAdvice itemId={item.id} itemName={item.name} />
                            ) : null}

                            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                              {item.status === 'PLANNED' ? (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    aria-label={`Đánh dấu đã mua ${item.name}`}
                                    {...prefetchPurchaseDialog}
                                    onClick={() => {
                                      setPurchaseTarget(item);
                                    }}
                                    className="h-8 bg-[linear-gradient(135deg,#35b997_0%,#0e9384_100%)] px-2.5 text-[11.5px] shadow-[0_6px_12px_rgba(14,147,132,0.2)] hover:bg-[linear-gradient(135deg,#3cc3a2_0%,#0f8577_100%)]"
                                  >
                                    <CheckCircle2 className="size-3.5" aria-hidden="true" />
                                    Đã mua
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    aria-label={`Sửa ${item.name}`}
                                    {...prefetchItemDialog}
                                    onClick={() => {
                                      setDialog({ item, defaultEventId: null });
                                    }}
                                    className="h-8 px-2.5 text-[11.5px]"
                                  >
                                    <Pencil className="size-3.5" aria-hidden="true" />
                                    Sửa
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    aria-label={`Huỷ món ${item.name}`}
                                    onClick={() => {
                                      handleCancelItem(item);
                                    }}
                                    className="h-8 px-2.5 text-[11.5px]"
                                  >
                                    <Ban className="size-3.5" aria-hidden="true" />
                                    Huỷ món
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    aria-label={`Xoá ${item.name}`}
                                    onClick={() => {
                                      setDeleteTarget(item);
                                    }}
                                    className="h-8 px-2.5 text-[11.5px] text-danger-text hover:bg-danger-bg"
                                  >
                                    <Trash2 className="size-3.5" aria-hidden="true" />
                                    Xoá
                                  </Button>
                                </>
                              ) : null}

                              {item.status === 'PURCHASED' ? (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    aria-label={`Hoàn tác mua ${item.name}`}
                                    onClick={() => {
                                      handleRevert(item);
                                    }}
                                    className="h-8 px-2.5 text-[11.5px]"
                                  >
                                    <RotateCcw className="size-3.5" aria-hidden="true" />
                                    Hoàn tác mua
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    aria-label={`Sửa ${item.name}`}
                                    {...prefetchItemDialog}
                                    onClick={() => {
                                      setDialog({ item, defaultEventId: null });
                                    }}
                                    className="h-8 px-2.5 text-[11.5px]"
                                  >
                                    <Pencil className="size-3.5" aria-hidden="true" />
                                    Sửa
                                  </Button>
                                  <span className="text-[10.5px] text-text-secondary">
                                    Hoàn tác mua trước khi xoá.
                                  </span>
                                </>
                              ) : null}

                              {item.status === 'CANCELLED' ? (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    aria-label={`Khôi phục ${item.name}`}
                                    onClick={() => {
                                      handleRestoreItem(item);
                                    }}
                                    className="h-8 px-2.5 text-[11.5px]"
                                  >
                                    <RotateCcw className="size-3.5" aria-hidden="true" />
                                    Khôi phục
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    aria-label={`Sửa ${item.name}`}
                                    {...prefetchItemDialog}
                                    onClick={() => {
                                      setDialog({ item, defaultEventId: null });
                                    }}
                                    className="h-8 px-2.5 text-[11.5px]"
                                  >
                                    <Pencil className="size-3.5" aria-hidden="true" />
                                    Sửa
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    aria-label={`Xoá ${item.name}`}
                                    onClick={() => {
                                      setDeleteTarget(item);
                                    }}
                                    className="h-8 px-2.5 text-[11.5px] text-danger-text hover:bg-danger-bg"
                                  >
                                    <Trash2 className="size-3.5" aria-hidden="true" />
                                    Xoá
                                  </Button>
                                </>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </article>
                    </li>
                  );
                })}
              </ul>
            )}

            <p className="mt-4 flex items-start gap-1.5 rounded-inner bg-surface-subtle px-3 py-2 text-[11px] leading-4 text-text-secondary">
              <Sparkles className="mt-px size-3.5 shrink-0 text-[#ef6a5b]" aria-hidden="true" />
              <span>
                {USE_PREVIEW_STORES
                  ? 'Món đang lên kế hoạch không ảnh hưởng số dư hay báo cáo. Khi nối API, “Đã mua” sẽ tạo đúng một khoản chi và tự thêm chi phí cho sự kiện liên kết.'
                  : 'Món đang lên kế hoạch không ảnh hưởng số dư hay báo cáo. Khi đánh dấu “Đã mua”, FinMate tạo đúng một khoản chi và tự thêm chi phí cho sự kiện liên kết.'}
              </span>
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
        <Modal title="Xoá món đồ?" onClose={() => setDeleteTarget(null)}>
          <p className="text-sm leading-6 text-text-secondary">
            Bạn có chắc muốn xoá{' '}
            <span className="font-semibold text-navy-950">“{deleteTarget.name}”</span> khỏi kế hoạch
            mua sắm? Thao tác này không ảnh hưởng giao dịch hay sự kiện liên kết.
          </p>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={() => setDeleteTarget(null)}>
              Giữ lại
            </Button>
            <Button type="button" variant="destructive" onClick={handleDelete}>
              Xoá món đồ
            </Button>
          </div>
        </Modal>
      ) : null}

      <Toast message={toast?.message ?? null} />
    </AppShell>
  );
}
