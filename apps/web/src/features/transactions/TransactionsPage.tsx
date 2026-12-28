import { tr } from '@/lib/i18n';
import { useCallback, useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  ACCOUNT_TYPES,
  DEFAULT_TIMEZONE,
  TRANSACTION_SORTS,
  TRANSACTION_TYPES,
  type TransactionListItemDto,
} from '@finmate/contracts';
import { AppShell } from '@/components/layout/AppShell';
import { DataLoadState } from '@/components/layout/DataLoadState';
import { Button } from '@/components/ui/button';
import { CategoryIcon } from '@/components/ui/category-icon';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { PageGuide } from '@/components/ui/page-guide';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/features/auth/auth-context';
import { dateKeyInZone } from '@/features/dashboard/dashboard-api';
import { shellData } from '@/features/dashboard/shell-data';
import { Toast } from '@/features/goals/components/Toast';
import { TransactionsEmptyState } from '@/features/milo/TransactionsEmptyState';
import { getApiErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import {
  fetchTransactionList,
  shouldRetryTransactionQuery,
  transactionKeys,
  useTransactionLookups,
} from './api';
import {
  ACCOUNT_TYPE_LABELS,
  AMOUNT_TONE,
  TRANSACTION_SORT_LABELS,
  TRANSACTION_TYPE_LABELS,
  formatDateDisplay,
  formatSignedTransactionAmount,
  formatVndMoney,
  isPositiveMoney,
} from './format';
import {
  DATE_PRESETS,
  DATE_PRESET_LABELS,
  parseTransactionFilters,
  toListParams,
} from './transaction-filters';
import { TransactionFormDialog } from './TransactionFormDialog';

interface ToastState {
  id: number;
  message: string;
}

const LABEL_CLASS = 'text-[12px] font-medium text-text-secondary';

function TransactionRow({ item }: { item: TransactionListItemDto }) {
  const date = formatDateDisplay(item.transactionDate);
  return (
    <li>
      <Link
        to={`/transactions/${item.id}`}
        // Inset focus outline: the list card clips anything drawn outside a row.
        className="flex items-start justify-between gap-3 px-4 py-3 -outline-offset-3 transition-colors hover:bg-surface-hover md:grid md:grid-cols-[96px_minmax(0,1fr)_minmax(0,150px)_minmax(0,150px)_140px] md:items-center md:px-5"
      >
        <span className="hidden text-[12.5px] tabular-nums text-text-secondary md:block">
          {date}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-navy-950">
            {item.description}
          </span>
          <span className="mt-0.5 block truncate text-[11.5px] text-text-tertiary md:hidden">
            {date} · {item.category.name} · {item.account.name}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-1.5 empty:hidden">
            {item.type === 'REFUND' ? (
              <span className="rounded-control bg-info-bg px-1.5 py-0.5 text-[11px] font-semibold text-info-text">
                {tr('Hoàn tiền')}
              </span>
            ) : null}
            {item.links.eventId ? (
              <span className="inline-flex items-center gap-1 rounded-control bg-surface-subtle px-1.5 py-0.5 text-[11px] font-medium text-text-secondary">
                <CalendarDays className="size-3" aria-hidden="true" />
                {tr('Sự kiện')}
              </span>
            ) : null}
            {item.links.shoppingItemId ? (
              <span className="inline-flex items-center gap-1 rounded-control bg-surface-subtle px-1.5 py-0.5 text-[11px] font-medium text-text-secondary">
                <ShoppingBag className="size-3" aria-hidden="true" />
                {tr('Mua sắm')}
              </span>
            ) : null}
            {item.type === 'EXPENSE' && isPositiveMoney(item.refundedAmount) ? (
              <span className="text-[11px] font-medium text-info-text">
                {tr('Đã hoàn {0}', formatVndMoney(item.refundedAmount))}
              </span>
            ) : null}
          </span>
        </span>
        <span className="hidden truncate text-[12.5px] text-text-secondary md:block">
          {item.category.icon ? (
            <span className="mr-1 inline-flex align-middle">
              <CategoryIcon icon={item.category.icon} className="size-3.5" />
            </span>
          ) : null}
          {item.category.name}
        </span>
        <span className="hidden truncate text-[12.5px] text-text-secondary md:block">
          {item.account.name}
        </span>
        <span
          className={cn(
            'shrink-0 text-right text-sm font-semibold tabular-nums',
            AMOUNT_TONE[item.type],
          )}
        >
          {formatSignedTransactionAmount(item.type, item.amount)}
        </span>
      </Link>
    </li>
  );
}

/**
 * `/transactions`: search, filter and page through the ledger (DESIGN_SYSTEM §9.3).
 * Every filter lives in the URL; rows open `/transactions/:id` for edit/delete/refund.
 */
export function TransactionsPage() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = parseTransactionFilters(searchParams);
  const today = dateKeyInZone(new Date(), user?.timezone ?? DEFAULT_TIMEZONE);
  const params = toListParams(filters, today);
  const lookups = useTransactionLookups();
  const [creating, setCreating] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [searchInput, setSearchInput] = useState(filters.q);
  const [syncedQ, setSyncedQ] = useState(filters.q);
  const flashToast = (location.state as { flashToast?: string } | null)?.flashToast;
  const [toast, setToast] = useState<ToastState | null>(() =>
    flashToast ? { id: 1, message: flashToast } : null,
  );

  // Follow external URL changes (clear filters, back/forward) without an effect.
  if (filters.q !== syncedQ) {
    setSyncedQ(filters.q);
    setSearchInput(filters.q);
  }
  // `?new=1` (header quick-add) opens the create dialog; an effect below strips the flag.
  const wantsNew = searchParams.get('new') === '1';
  if (wantsNew && !creating) setCreating(true);

  const listQuery = useQuery({
    queryKey: transactionKeys.list(params),
    queryFn: () => fetchTransactionList(params),
    retry: shouldRetryTransactionQuery,
    placeholderData: keepPreviousData,
  });
  const listEmpty = listQuery.data?.meta.total === 0;
  // Distinguishes “never recorded anything” from “nothing matches the filters”.
  const anyQuery = useQuery({
    queryKey: ['transactions', 'any'],
    queryFn: () => fetchTransactionList({ page: 1, pageSize: 1 }),
    enabled: listEmpty,
  });

  useEffect(() => {
    document.title = tr('Giao dịch · FinMate');
  }, []);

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

  /** Writes filter params (empty → removed); any filter change returns to page 1. */
  const updateParams = useCallback(
    (updates: Record<string, string | null>, keepPage = false) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(updates)) {
            if (value) next.set(key, value);
            else next.delete(key);
          }
          if (!keepPage) next.delete('page');
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  useEffect(() => {
    if (wantsNew) updateParams({ new: null }, true);
  }, [wantsNew, updateParams]);

  useEffect(() => {
    const next = searchInput.trim();
    if (next === filters.q) return;
    const timer = window.setTimeout(() => updateParams({ q: next || null }), 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, filters.q, updateParams]);

  const categoryName = (id: string) =>
    lookups.categories.find((category) => category.id === id)?.name ?? tr('Danh mục');
  const accountName = (id: string) =>
    lookups.accounts.find((account) => account.id === id)?.name ?? tr('Tài khoản');

  const chips: Array<{ key: string; label: string; clear: Record<string, null> }> = [];
  if (filters.q)
    chips.push({ key: 'q', label: tr('Từ khoá: “{0}”', filters.q), clear: { q: null } });
  if (filters.period !== 'this_month') {
    const label =
      filters.period === 'custom'
        ? `${filters.from ? formatDateDisplay(filters.from) : '…'} – ${filters.to ? formatDateDisplay(filters.to) : '…'}`
        : DATE_PRESET_LABELS[filters.period];
    chips.push({
      key: 'period',
      label: tr('Thời gian: {0}', label),
      clear: { period: null, from: null, to: null },
    });
  }
  if (filters.type) {
    chips.push({
      key: 'type',
      label: tr('Loại: {0}', TRANSACTION_TYPE_LABELS[filters.type]),
      clear: { type: null },
    });
  }
  if (filters.categoryId) {
    chips.push({
      key: 'categoryId',
      label: tr('Danh mục: {0}', categoryName(filters.categoryId)),
      clear: { categoryId: null },
    });
  }
  if (filters.accountId) {
    chips.push({
      key: 'accountId',
      label: tr('Tài khoản: {0}', accountName(filters.accountId)),
      clear: { accountId: null },
    });
  }
  if (filters.minAmount) {
    chips.push({
      key: 'minAmount',
      label: tr('Từ {0}', formatVndMoney(filters.minAmount)),
      clear: { minAmount: null },
    });
  }
  if (filters.maxAmount) {
    chips.push({
      key: 'maxAmount',
      label: tr('Đến {0}', formatVndMoney(filters.maxAmount)),
      clear: { maxAmount: null },
    });
  }

  // Phones: filters behind the "Bộ lọc" toggle; one in use keeps the block open.
  const moreFiltersActive =
    filters.sort !== 'date_desc' ||
    Boolean(
      filters.type ||
      filters.categoryId ||
      filters.accountId ||
      filters.minAmount ||
      filters.maxAmount,
    );
  const showMoreFilters = filtersOpen || moreFiltersActive;

  const clearFilters = () => {
    setSearchParams(filters.sort === 'date_desc' ? {} : { sort: filters.sort }, { replace: true });
  };

  const data = listQuery.data;
  const rows = data?.data ?? [];
  const meta = data?.meta;
  const firstRow = meta ? (meta.page - 1) * meta.pageSize + 1 : 0;

  let body;
  if (listQuery.isLoading || (listEmpty && anyQuery.isLoading)) {
    body = <DataLoadState loading label={tr('Đang tải giao dịch…')} />;
  } else if (listQuery.isError || !meta) {
    body = (
      <DataLoadState
        error={getApiErrorMessage(listQuery.error, tr('Không thể tải danh sách giao dịch.'))}
        onRetry={() => void listQuery.refetch()}
      />
    );
  } else if (listEmpty && anyQuery.data?.meta.total === 0) {
    body = (
      <TransactionsEmptyState
        description={tr(
          'Ghi khoản thu hoặc chi đầu tiên để theo dõi dòng tiền: số dư tài khoản, Báo cáo và Dashboard sẽ tự cập nhật. Bạn cũng có thể thiết lập số dư đầu kỳ trong Tài khoản, hoặc nhắn Milo “ăn trưa 50k” để Milo soạn sẵn cho bạn xác nhận.',
        )}
        action={
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={() => setCreating(true)}>
              <Plus className="size-4" aria-hidden="true" />
              {tr('Thêm giao dịch đầu tiên')}
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link to="/accounts">{tr('Mở Tài khoản')}</Link>
            </Button>
            <Button asChild size="sm" variant="ghost">
              <Link to="/assistant">{tr('Nhờ Milo ghi giúp')}</Link>
            </Button>
          </div>
        }
      />
    );
  } else if (rows.length === 0) {
    body = (
      <div className="rounded-card border border-border bg-card px-5 py-10 text-center">
        <p className="text-sm font-semibold text-navy-950">
          {tr('Không có giao dịch phù hợp với bộ lọc')}
        </p>
        <p className="mx-auto mt-1 max-w-md text-[12.5px] leading-5 text-text-secondary">
          {tr('Thử đổi khoảng thời gian hoặc bỏ bớt điều kiện lọc.')}
        </p>
        <Button type="button" variant="secondary" size="sm" className="mt-4" onClick={clearFilters}>
          {tr('Xoá bộ lọc')}
        </Button>
      </div>
    );
  } else {
    body = (
      <section
        aria-label={tr('Danh sách giao dịch')}
        aria-busy={listQuery.isFetching ? true : undefined}
        className="overflow-hidden rounded-card border border-border bg-card"
      >
        <div
          aria-hidden="true"
          className="hidden grid-cols-[96px_minmax(0,1fr)_minmax(0,150px)_minmax(0,150px)_140px] gap-3 border-b border-border bg-surface-subtle px-5 py-2.5 text-[11.5px] font-semibold text-text-secondary md:grid"
        >
          <span>{tr('Ngày')}</span>
          <span>{tr('Mô tả')}</span>
          <span>{tr('Danh mục')}</span>
          <span>{tr('Tài khoản')}</span>
          <span className="text-right">{tr('Số tiền')}</span>
        </div>
        <ul className="divide-y divide-border">
          {rows.map((item) => (
            <TransactionRow key={item.id} item={item} />
          ))}
        </ul>
        <div className="flex flex-col gap-2 border-t border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between md:px-5">
          <p className="text-[12px] text-text-secondary">
            {tr('Hiển thị {0}–{1} trên {2}', firstRow, firstRow + rows.length - 1, meta.total)}
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={meta.page <= 1}
              onClick={() =>
                updateParams({ page: meta.page > 2 ? String(meta.page - 1) : null }, true)
              }
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              {tr('Trước')}
            </Button>
            <span className="text-[12px] tabular-nums text-text-secondary">
              {tr('Trang {0}/{1}', meta.page, Math.max(1, meta.totalPages))}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={meta.page >= meta.totalPages}
              onClick={() => updateParams({ page: String(meta.page + 1) }, true)}
            >
              {tr('Sau')}
              <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <AppShell
      profile={{ displayName: user?.displayName ?? shellData.fallbackName }}
      asOfDate={shellData.asOfDate}
      notifications={shellData.notifications}
      notify={notify}
    >
      <div className="space-y-5">
        <section aria-labelledby="transactions-page-heading" className="ledger-rule">
          <div className="flex items-end justify-between gap-4">
            <div className="min-w-0">
              <h1
                id="transactions-page-heading"
                className="font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[28px]"
              >
                {tr('Giao dịch')}
              </h1>
              <p className="mt-1 text-sm leading-5 text-text-secondary">
                {meta
                  ? tr('{0} giao dịch · {1}', meta.total, DATE_PRESET_LABELS[filters.period])
                  : tr('Tìm, lọc và quản lý các khoản thu chi của bạn.')}
              </p>
            </div>
            <Button type="button" onClick={() => setCreating(true)} className="shrink-0">
              <Plus className="size-4" aria-hidden="true" />
              {tr('Thêm giao dịch')}
            </Button>
          </div>
        </section>

        <PageGuide
          id="transactions"
          summary={tr(
            'Nơi ghi mọi khoản tiền vào (thu nhập) và tiền ra (chi tiêu). Mỗi giao dịch tự cập nhật số dư tài khoản, Báo cáo và Dashboard; khoản chi còn được tính vào Ngân sách.',
          )}
          steps={[
            tr(
              'Bấm “Thêm giao dịch”, chọn Thu nhập (ví dụ lương) hoặc Chi tiêu (ví dụ ăn uống), rồi chọn danh mục cho biết tiền dùng vào việc gì.',
            ),
            tr(
              'Thu nhập cộng vào, chi tiêu trừ khỏi số dư tài khoản bạn chọn. Khoản chi được tính vào ngân sách của danh mục đó, nếu bạn đã đặt.',
            ),
            tr(
              'Ngày giao dịch quyết định giao dịch thuộc tháng nào trong Ngân sách, Báo cáo và Dashboard.',
            ),
            tr(
              'Được hoàn tiền? Mở khoản chi và bấm “Thêm hoàn tiền”: tiền về lại tài khoản, chi tiêu giảm và không tính là thu nhập.',
            ),
            tr(
              'Chuyển tiền giữa hai tài khoản của bạn (ví dụ rút tiền mặt) thì dùng “Chuyển khoản” ở trang Tài khoản, vì đó không phải thu hay chi.',
            ),
          ]}
        />

        <section
          aria-label={tr('Bộ lọc giao dịch')}
          className="rounded-card border border-border bg-card p-4 sm:p-5"
        >
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-6 lg:grid-cols-5">
            {/* From `sm` up, -order-1 keeps search, period and sort in the first row, before custom dates. */}
            <div className="col-span-2 space-y-1 sm:-order-1 lg:col-span-3">
              <label htmlFor="transactions-search" className={LABEL_CLASS}>
                {tr('Tìm kiếm')}
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-tertiary"
                  aria-hidden="true"
                />
                <Input
                  id="transactions-search"
                  type="search"
                  value={searchInput}
                  maxLength={200}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder={tr('Tìm theo mô tả hoặc ghi chú (ít nhất 2 ký tự)…')}
                  className="pl-9"
                />
              </div>
            </div>

            <div className="space-y-1 sm:-order-1 sm:col-span-2 lg:col-span-1">
              <label htmlFor="transactions-period" className={LABEL_CLASS}>
                {tr('Thời gian')}
              </label>
              <Select
                id="transactions-period"
                value={filters.period}
                onChange={(event) => {
                  const value = event.target.value;
                  updateParams(
                    value === 'custom'
                      ? { period: value }
                      : { period: value === 'this_month' ? null : value, from: null, to: null },
                  );
                }}
              >
                {DATE_PRESETS.map((preset) => (
                  <option key={preset} value={preset}>
                    {DATE_PRESET_LABELS[preset]}
                  </option>
                ))}
              </Select>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-end sm:hidden"
              aria-expanded={showMoreFilters}
              aria-controls="transactions-more-filters"
              // Filters in use stay in view, so there is nothing to collapse.
              disabled={moreFiltersActive}
              onClick={() => setFiltersOpen((open) => !open)}
            >
              <SlidersHorizontal className="size-4" aria-hidden="true" />
              {tr('Bộ lọc')}
            </Button>

            {filters.period === 'custom' ? (
              <>
                <div className="space-y-1 sm:col-span-3 lg:col-span-1">
                  <label htmlFor="transactions-from" className={LABEL_CLASS}>
                    {tr('Từ ngày')}
                  </label>
                  <Input
                    id="transactions-from"
                    type="date"
                    value={filters.from}
                    onChange={(event) => updateParams({ from: event.target.value || null })}
                  />
                </div>
                <div className="space-y-1 sm:col-span-3 lg:col-span-1">
                  <label htmlFor="transactions-to" className={LABEL_CLASS}>
                    {tr('Đến ngày')}
                  </label>
                  <Input
                    id="transactions-to"
                    type="date"
                    value={filters.to}
                    onChange={(event) => updateParams({ to: event.target.value || null })}
                  />
                </div>
              </>
            ) : null}

            {/* `contents`: the fields below share the grid with search and period. */}
            <div
              id="transactions-more-filters"
              className={showMoreFilters ? 'contents' : 'hidden sm:contents'}
            >
              <div className="space-y-1 sm:-order-1 sm:col-span-2 lg:col-span-1">
                <label htmlFor="transactions-sort" className={LABEL_CLASS}>
                  {tr('Sắp xếp')}
                </label>
                <Select
                  id="transactions-sort"
                  value={filters.sort}
                  onChange={(event) =>
                    updateParams({
                      sort: event.target.value === 'date_desc' ? null : event.target.value,
                    })
                  }
                >
                  {TRANSACTION_SORTS.map((sort) => (
                    <option key={sort} value={sort}>
                      {TRANSACTION_SORT_LABELS[sort]}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1 sm:col-span-2 lg:col-span-1">
                <label htmlFor="transactions-type" className={LABEL_CLASS}>
                  {tr('Loại')}
                </label>
                <Select
                  id="transactions-type"
                  value={filters.type}
                  onChange={(event) => updateParams({ type: event.target.value || null })}
                >
                  <option value="">{tr('Tất cả')}</option>
                  {TRANSACTION_TYPES.map((value) => (
                    <option key={value} value={value}>
                      {TRANSACTION_TYPE_LABELS[value]}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1 sm:col-span-2 lg:col-span-1">
                <label htmlFor="transactions-category" className={LABEL_CLASS}>
                  {tr('Danh mục')}
                </label>
                <Select
                  id="transactions-category"
                  value={filters.categoryId}
                  onChange={(event) => updateParams({ categoryId: event.target.value || null })}
                >
                  <option value="">{tr('Tất cả danh mục')}</option>
                  {(['EXPENSE', 'INCOME'] as const).map((kind) => (
                    <optgroup
                      key={kind}
                      label={kind === 'EXPENSE' ? tr('Chi tiêu') : tr('Thu nhập')}
                    >
                      {lookups.categories
                        .filter((category) => category.kind === kind)
                        .map((category) => (
                          <option key={category.id} value={category.id}>
                            {category.name}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </Select>
              </div>

              <div className="space-y-1 sm:col-span-2 lg:col-span-1">
                <label htmlFor="transactions-account" className={LABEL_CLASS}>
                  {tr('Tài khoản')}
                </label>
                <Select
                  id="transactions-account"
                  value={filters.accountId}
                  onChange={(event) => updateParams({ accountId: event.target.value || null })}
                >
                  <option value="">{tr('Tất cả tài khoản')}</option>
                  {ACCOUNT_TYPES.map((accountType) => {
                    const group = lookups.accounts.filter(
                      (account) => account.type === accountType,
                    );
                    return group.length > 0 ? (
                      <optgroup key={accountType} label={ACCOUNT_TYPE_LABELS[accountType]}>
                        {group.map((account) => (
                          <option key={account.id} value={account.id}>
                            {account.name}
                            {account.isArchived ? tr(' (đã lưu trữ)') : ''}
                          </option>
                        ))}
                      </optgroup>
                    ) : null;
                  })}
                </Select>
              </div>

              <div className="space-y-1 sm:col-span-3 lg:col-span-1">
                <label htmlFor="transactions-min-amount" className={LABEL_CLASS}>
                  {tr('Số tiền từ')}
                </label>
                <MoneyInput
                  id="transactions-min-amount"
                  value={filters.minAmount}
                  onValueChange={(digits) =>
                    updateParams({ minAmount: digits === '0' ? null : digits })
                  }
                  placeholder="0"
                />
              </div>
              <div className="space-y-1 sm:col-span-3 lg:col-span-1">
                <label htmlFor="transactions-max-amount" className={LABEL_CLASS}>
                  {tr('Số tiền đến')}
                </label>
                <MoneyInput
                  id="transactions-max-amount"
                  value={filters.maxAmount}
                  onValueChange={(digits) =>
                    updateParams({ maxAmount: digits === '0' ? null : digits })
                  }
                  placeholder={tr('Không giới hạn')}
                />
              </div>
            </div>
          </div>

          {chips.length > 0 ? (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3">
              {chips.map((chip) => (
                <span
                  key={chip.key}
                  className="inline-flex items-center gap-1 rounded-control bg-info-bg py-1 pl-2.5 pr-1 text-[12px] font-medium text-info-text"
                >
                  {chip.label}
                  <button
                    type="button"
                    aria-label={tr('Bỏ lọc {0}', chip.label)}
                    onClick={() => updateParams(chip.clear)}
                    // The padded ::after keeps the chip compact with a 44px touch target.
                    className="relative flex size-7 items-center justify-center rounded-control transition-colors after:absolute after:-inset-2 hover:bg-card"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                </span>
              ))}
              <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
                {tr('Xoá bộ lọc')}
              </Button>
            </div>
          ) : null}
        </section>

        {body}
      </div>

      {creating ? (
        <TransactionFormDialog
          onClose={() => setCreating(false)}
          onSaved={(message) => {
            setCreating(false);
            notify(message);
          }}
        />
      ) : null}

      <Toast message={toast?.message ?? null} />
    </AppShell>
  );
}
