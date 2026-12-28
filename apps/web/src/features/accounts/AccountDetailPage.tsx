import { tr } from '@/lib/i18n';
import { useEffect, useState, type ReactNode } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Lock,
  Pencil,
  ReceiptText,
} from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router';
import type { AccountActivityItemDto } from '@finmate/contracts';
import { AppShell } from '@/components/layout/AppShell';
import { DataLoadState } from '@/components/layout/DataLoadState';
import { Button } from '@/components/ui/button';
import { InfoTooltip } from '@/components/ui/info-tooltip';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/features/auth/auth-context';
import { shellData } from '@/features/dashboard/shell-data';
import { Toast } from '@/features/goals/components/Toast';
import {
  ACCOUNT_TYPE_LABELS,
  TRANSACTION_TYPE_LABELS,
  formatDateDisplay,
  formatVndMoney,
  isValidDateKey,
} from '@/features/transactions/format';
import { getApiErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { AccountFormDialog } from './AccountFormDialog';
import { TRANSFER_PURPOSE_LABELS } from './account-meta';
import { AccountTypeIcon } from './AccountTypeIcon';
import {
  accountKeys,
  fetchAccount,
  fetchAccountActivity,
  invalidateAccountQueries,
  isMissingAccountError,
  retryUnlessClientError,
  updateAccount,
} from './accounts-api';
import { TransferDialog, type TransferDraft } from './TransferDialog';

interface ToastState {
  id: number;
  message: string;
}

function activityTypeLabel(item: AccountActivityItemDto): string {
  if (item.kind === 'TRANSFER') return TRANSFER_PURPOSE_LABELS[item.subtype] ?? tr('Chuyển khoản');
  return (
    TRANSACTION_TYPE_LABELS[item.subtype as keyof typeof TRANSACTION_TYPE_LABELS] ?? tr('Giao dịch')
  );
}

/**
 * `/accounts/:id`: balance composition and the unified activity feed with
 * running balances (DESIGN_SYSTEM §9.5). Date range and page live in the URL.
 */
export function AccountDetailPage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawFrom = searchParams.get('from') ?? '';
  const rawTo = searchParams.get('to') ?? '';
  const from = isValidDateKey(rawFrom) ? rawFrom : undefined;
  const to = isValidDateKey(rawTo) ? rawTo : undefined;
  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1);
  const activityParams = { from, to, page };

  const [toast, setToast] = useState<ToastState | null>(null);
  const [editing, setEditing] = useState(false);
  const [transferDialog, setTransferDialog] = useState<{ transfer?: TransferDraft } | null>(null);

  useEffect(() => {
    document.title = tr('Chi tiết tài khoản · FinMate');
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const notify = (message: string) => {
    setToast((current) => ({ id: (current?.id ?? 0) + 1, message }));
  };

  const detailQuery = useQuery({
    queryKey: accountKeys.detail(id),
    queryFn: () => fetchAccount(id),
    enabled: Boolean(user && id),
    retry: retryUnlessClientError,
  });

  const activityQuery = useQuery({
    queryKey: accountKeys.activity(id, activityParams),
    queryFn: () => fetchAccountActivity(id, activityParams),
    enabled: detailQuery.isSuccess,
    placeholderData: keepPreviousData,
  });

  const archiveMutation = useMutation({
    mutationFn: (isArchived: boolean) => updateAccount(id, { isArchived }),
    onSuccess: (_data, isArchived) => {
      invalidateAccountQueries(queryClient);
      notify(isArchived ? tr('Đã lưu trữ tài khoản.') : tr('Đã bỏ lưu trữ tài khoản.'));
    },
    onError: (error) => {
      notify(getApiErrorMessage(error, tr('Không thể cập nhật tài khoản. Vui lòng thử lại.')));
    },
  });

  const updateParams = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setSearchParams(next, { replace: true });
  };

  const account = detailQuery.data;
  const activity = activityQuery.data;
  const hasFilters = Boolean(from || to);

  const editTransfer = (item: AccountActivityItemDto) => {
    const counterpartyId = item.counterpartyAccount?.id ?? '';
    setTransferDialog({
      transfer: {
        id: item.id,
        fromAccountId: item.direction === 'OUT' ? id : counterpartyId,
        toAccountId: item.direction === 'IN' ? id : counterpartyId,
        amount: item.amount,
        transferDate: item.businessDate,
        description: item.description,
      },
    });
  };

  const backLink = (
    <Link
      to="/accounts"
      className="inline-flex min-h-11 items-center gap-1.5 text-[12.5px] font-semibold text-text-secondary hover:text-primary lg:min-h-0"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      {tr('Tài khoản')}
    </Link>
  );

  let content: ReactNode;
  if (detailQuery.isError && isMissingAccountError(detailQuery.error)) {
    content = (
      <section className="rounded-card border border-border bg-card px-6 py-10 text-center">
        <h1 className="font-display text-[20px] font-bold text-navy-950">
          {tr('Không tìm thấy tài khoản')}
        </h1>
        <p className="mx-auto mt-1 max-w-md text-[12.5px] leading-5 text-text-secondary">
          {tr('Tài khoản này không tồn tại hoặc đã bị xoá.')}
        </p>
        <Button asChild variant="secondary" className="mt-4">
          <Link to="/accounts">{tr('Quay lại danh sách tài khoản')}</Link>
        </Button>
      </section>
    );
  } else if (!account) {
    content = (
      <DataLoadState
        loading={detailQuery.isLoading}
        error={
          detailQuery.isError
            ? getApiErrorMessage(detailQuery.error, tr('Không thể tải tài khoản.'))
            : null
        }
        onRetry={() => void detailQuery.refetch()}
        label={tr('Đang tải tài khoản…')}
      />
    );
  } else {
    const { composition } = account;
    const compositionRows = [
      { label: tr('Số dư đầu kỳ'), value: composition.openingBalance },
      { label: tr('Thu nhập'), value: composition.income },
      { label: tr('Hoàn tiền'), value: composition.refunds },
      { label: tr('Chi tiêu'), value: composition.expenses },
      { label: tr('Chuyển vào'), value: composition.transfersIn },
      { label: tr('Chuyển ra'), value: composition.transfersOut },
    ];
    const rangeStart = activity ? (activity.meta.page - 1) * activity.meta.pageSize + 1 : 0;
    const rangeEnd = activity ? rangeStart + activity.data.length - 1 : 0;

    content = (
      <>
        <section aria-labelledby="account-detail-heading" className="ledger-rule">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <AccountTypeIcon type={account.type} color={account.color} />
              <div className="min-w-0">
                <h1
                  id="account-detail-heading"
                  className="break-words font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[28px]"
                >
                  {account.name}
                </h1>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-sm leading-5 text-text-secondary">
                  {ACCOUNT_TYPE_LABELS[account.type] ?? account.type}
                  {account.isArchived ? (
                    <span className="rounded-control bg-warning-bg px-2 py-0.5 text-[11px] font-semibold text-warning-text">
                      {tr('Đã lưu trữ')}
                    </span>
                  ) : null}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
                <Pencil className="size-4" aria-hidden="true" />
                {tr('Sửa')}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={archiveMutation.isPending}
                onClick={() => archiveMutation.mutate(!account.isArchived)}
              >
                {account.isArchived ? (
                  <ArchiveRestore className="size-4" aria-hidden="true" />
                ) : (
                  <Archive className="size-4" aria-hidden="true" />
                )}
                {account.isArchived ? tr('Bỏ lưu trữ') : tr('Lưu trữ')}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={account.isArchived}
                onClick={() => setTransferDialog({})}
              >
                <ArrowLeftRight className="size-4" aria-hidden="true" />
                {tr('Chuyển khoản')}
              </Button>
            </div>
          </div>
        </section>

        <section
          aria-label={tr('Số dư hiện tại')}
          className="grid gap-3 rounded-card border border-border bg-card p-4 sm:px-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-8"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-0.5">
              <p className="text-[12px] font-medium text-text-secondary">{tr('Số dư hiện tại')}</p>
              <InfoTooltip label={tr('Giải thích: Số dư hiện tại')}>
                {tr(
                  'Số dư đầu kỳ (số dư ban đầu bạn nhập khi tạo tài khoản) + Thu nhập + Hoàn tiền − Chi tiêu + Chuyển vào − Chuyển ra, như các dòng trong bảng này.',
                )}
              </InfoTooltip>
            </div>
            <p className="break-words font-display text-[30px] font-bold leading-10 tracking-[-0.02em] text-navy-950 tabular-nums">
              {formatVndMoney(account.balance)}
            </p>
            <Link
              to={`/transactions?accountId=${account.id}&period=all`}
              className="inline-flex min-h-11 items-center gap-1.5 text-[12.5px] font-semibold text-primary hover:underline lg:mt-1 lg:min-h-0"
            >
              <ReceiptText className="size-4" aria-hidden="true" />
              {tr('Xem giao dịch của tài khoản')}
            </Link>
          </div>
          {/* Two columns of three: opening balance and money in, then money out and transfers. */}
          <dl className="grid grid-flow-col grid-cols-2 grid-rows-3 gap-x-4 sm:gap-x-8">
            {compositionRows.map((row) => (
              <div
                key={row.label}
                className="flex flex-col border-t border-border py-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3 lg:[&:nth-child(3n+1)]:border-t-0"
              >
                <dt className="text-[12.5px] text-text-secondary">{row.label}</dt>
                <dd className="text-sm font-semibold text-navy-950 tabular-nums">
                  {formatVndMoney(row.value)}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section
          aria-labelledby="account-activity-heading"
          className="rounded-card border border-border bg-card"
        >
          <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-end sm:justify-between sm:px-5">
            <h2
              id="account-activity-heading"
              className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
            >
              {tr('Hoạt động')}
            </h2>
            <div className="flex flex-wrap items-end gap-2">
              <div className="space-y-1">
                <Label htmlFor="activity-from" className="text-xs text-text-secondary">
                  {tr('Từ ngày')}
                </Label>
                <Input
                  id="activity-from"
                  type="date"
                  value={from ?? ''}
                  onChange={(event) => updateParams({ from: event.target.value, page: undefined })}
                  className="w-[150px]"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="activity-to" className="text-xs text-text-secondary">
                  {tr('Đến ngày')}
                </Label>
                <Input
                  id="activity-to"
                  type="date"
                  value={to ?? ''}
                  onChange={(event) => updateParams({ to: event.target.value, page: undefined })}
                  className="w-[150px]"
                />
              </div>
              {hasFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => updateParams({ from: undefined, to: undefined, page: undefined })}
                >
                  {tr('Xóa bộ lọc')}
                </Button>
              ) : null}
            </div>
          </div>

          {!activity ? (
            <DataLoadState
              loading={activityQuery.isLoading}
              error={
                activityQuery.isError
                  ? getApiErrorMessage(activityQuery.error, tr('Không thể tải hoạt động.'))
                  : null
              }
              onRetry={() => void activityQuery.refetch()}
              label={tr('Đang tải hoạt động…')}
            />
          ) : activity.data.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-sm font-semibold text-navy-950">
                {activity.meta.total > 0
                  ? tr('Trang này không còn dữ liệu')
                  : hasFilters
                    ? tr('Không có hoạt động trong khoảng ngày này')
                    : tr('Chưa có giao dịch')}
              </p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                {activity.meta.total > 0 ? (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => updateParams({ page: undefined })}
                  >
                    {tr('Về trang đầu')}
                  </Button>
                ) : hasFilters ? null : (
                  <>
                    <Button asChild variant="secondary">
                      <Link to="/transactions?new=1">{tr('Thêm giao dịch')}</Link>
                    </Button>
                    {account.isArchived ? null : (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => setTransferDialog({})}
                      >
                        {tr('Chuyển khoản')}
                      </Button>
                    )}
                  </>
                )}
              </div>
            </div>
          ) : (
            <>
              <ul aria-label={tr('Hoạt động của tài khoản')} className="divide-y divide-border">
                {activity.data.map((item) => {
                  const isGeneralTransfer = item.kind === 'TRANSFER' && item.subtype === 'GENERAL';
                  return (
                    <li
                      key={`${item.kind}-${item.id}`}
                      className="relative flex items-start justify-between gap-3 px-4 py-2 sm:px-5 lg:items-center"
                    >
                      {/* From lg one line per entry: date and type, description, then the action. */}
                      <div className="min-w-0 lg:flex lg:flex-1 lg:items-center lg:gap-4">
                        <p className="text-[11.5px] text-text-tertiary lg:w-[250px] lg:shrink-0 lg:truncate">
                          {formatDateDisplay(item.businessDate)} · {activityTypeLabel(item)}
                          {item.category ? ` · ${item.category.name}` : ''}
                        </p>
                        {item.kind === 'TRANSACTION' ? (
                          <Link
                            to={`/transactions/${item.id}`}
                            className="block truncate text-sm font-semibold text-navy-950 after:absolute after:inset-0 hover:text-primary hover:underline"
                          >
                            {item.description}
                          </Link>
                        ) : (
                          <p className="truncate text-sm font-semibold text-navy-950">
                            {item.description}
                          </p>
                        )}
                        {isGeneralTransfer ? (
                          <button
                            type="button"
                            onClick={() => editTransfer(item)}
                            aria-label={tr('Sửa chuyển khoản {0}', item.description)}
                            className="-mb-2 inline-flex min-h-11 items-center gap-1 text-[12px] font-semibold text-primary hover:underline lg:mb-0 lg:min-h-0 lg:shrink-0"
                          >
                            <Pencil className="size-3.5" aria-hidden="true" />
                            {tr('Sửa chuyển khoản')}
                          </button>
                        ) : item.kind === 'TRANSFER' ? (
                          <Link
                            to="/savings"
                            className="-mb-2 inline-flex min-h-11 items-center gap-1 text-[12px] font-semibold text-text-secondary hover:text-primary hover:underline lg:mb-0 lg:min-h-0 lg:shrink-0"
                          >
                            <Lock className="size-3.5" aria-hidden="true" />
                            {tr('Quản lý trong Tiết kiệm')}
                          </Link>
                        ) : null}
                      </div>
                      <div className="shrink-0 text-right tabular-nums lg:flex lg:items-center">
                        <p
                          className={cn(
                            'text-sm font-bold lg:w-[130px]',
                            item.direction === 'IN' ? 'text-income' : 'text-expense',
                          )}
                        >
                          {item.direction === 'IN' ? '+' : '-'}
                          {formatVndMoney(item.amount)}
                        </p>
                        <p className="text-[11.5px] text-text-tertiary lg:w-[160px]">
                          {tr('Số dư: {0}', formatVndMoney(item.runningBalance))}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="flex flex-col gap-2 border-t border-border px-4 py-3 text-[12.5px] text-text-secondary sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <p>{tr('Hiển thị {0}–{1} trên {2}', rangeStart, rangeEnd, activity.meta.total)}</p>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => updateParams({ page: page > 2 ? String(page - 1) : undefined })}
                  >
                    <ChevronLeft className="size-4" aria-hidden="true" />
                    {tr('Trang trước')}
                  </Button>
                  <span className="tabular-nums">
                    {tr('Trang {0}/{1}', activity.meta.page, Math.max(1, activity.meta.totalPages))}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={page >= activity.meta.totalPages}
                    onClick={() => updateParams({ page: String(page + 1) })}
                  >
                    {tr('Trang sau')}
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </section>
      </>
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
        {backLink}
        {content}
      </div>

      {editing && account ? (
        <AccountFormDialog
          account={account}
          onClose={() => setEditing(false)}
          onSaved={(message) => {
            setEditing(false);
            notify(message);
          }}
        />
      ) : null}

      {transferDialog ? (
        <TransferDialog
          transfer={transferDialog.transfer}
          defaultFromAccountId={id}
          onClose={() => setTransferDialog(null)}
          onDone={(message) => {
            setTransferDialog(null);
            notify(message);
          }}
        />
      ) : null}

      <Toast message={toast?.message ?? null} />
    </AppShell>
  );
}
