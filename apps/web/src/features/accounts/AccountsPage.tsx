import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArchiveRestore,
  ArrowLeftRight,
  ChevronDown,
  Landmark,
  LoaderCircle,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import {
  ACCOUNT_TYPES,
  API_ERROR_CODES,
  type AccountDto,
  type AccountType,
} from '@finmate/contracts';
import { AppShell } from '@/components/layout/AppShell';
import { DataLoadState } from '@/components/layout/DataLoadState';
import { MiloEmptyState } from '@/components/milo/MiloEmptyState';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { PageGuide } from '@/components/ui/page-guide';
import { useAuth } from '@/features/auth/auth-context';
import { shellData } from '@/features/dashboard/shell-data';
import { Modal } from '@/features/goals/components/Modal';
import { SummaryTile } from '@/features/goals/components/SummaryTile';
import { Toast } from '@/features/goals/components/Toast';
import { ACCOUNT_TYPE_LABELS, formatVndMoney } from '@/features/transactions/format';
import { ApiError, getApiErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { AccountFormDialog } from './AccountFormDialog';
import { AccountTypeIcon } from './AccountTypeIcon';
import {
  accountKeys,
  deleteAccount,
  fetchAccounts,
  invalidateAccountQueries,
  updateAccount,
} from './accounts-api';
import { TransferDialog } from './TransferDialog';

interface ToastState {
  id: number;
  message: string;
}

type TypeFilter = AccountType | 'ALL';

const FILTERS: ReadonlyArray<{ value: TypeFilter; label: string }> = [
  { value: 'ALL', label: 'Tất cả' },
  ...ACCOUNT_TYPES.map((value) => ({ value, label: ACCOUNT_TYPE_LABELS[value] ?? value })),
];

function parseTypeFilter(value: string | null): TypeFilter {
  return ACCOUNT_TYPES.find((type) => type === value) ?? 'ALL';
}

/**
 * `/accounts` — money sources with live balances (DESIGN_SYSTEM §9.5). Every
 * figure comes from `GET /accounts`; the type filter is URL-synced (`?type=`).
 */
export function AccountsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const typeFilter = parseTypeFilter(searchParams.get('type'));
  const [toast, setToast] = useState<ToastState | null>(null);
  const [formAccount, setFormAccount] = useState<AccountDto | null | undefined>(undefined);
  const [transferFrom, setTransferFrom] = useState<string | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AccountDto | null>(null);
  const [deleteError, setDeleteError] = useState<unknown>(null);
  const [showArchived, setShowArchived] = useState(false);

  useEffect(() => {
    document.title = 'Tài khoản · FinMate';
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const notify = (message: string) => {
    setToast((current) => ({ id: (current?.id ?? 0) + 1, message }));
  };

  const accountsQuery = useQuery({
    queryKey: accountKeys.list,
    queryFn: fetchAccounts,
    enabled: Boolean(user),
  });

  const archiveMutation = useMutation({
    mutationFn: ({ id, isArchived }: { id: string; isArchived: boolean }) =>
      updateAccount(id, { isArchived }),
    onSuccess: (_data, variables) => {
      invalidateAccountQueries(queryClient);
      setDeleteTarget(null);
      notify(variables.isArchived ? 'Đã lưu trữ tài khoản.' : 'Đã bỏ lưu trữ tài khoản.');
    },
    onError: (error) => {
      notify(getApiErrorMessage(error, 'Không thể cập nhật tài khoản. Vui lòng thử lại.'));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAccount(id),
    onSuccess: () => {
      invalidateAccountQueries(queryClient);
      setDeleteTarget(null);
      notify('Đã xoá tài khoản.');
    },
    onError: (error) => setDeleteError(error),
  });

  const setTypeFilter = (value: TypeFilter) => {
    setSearchParams(value === 'ALL' ? {} : { type: value }, { replace: true });
  };

  const openTransfer = (fromAccountId: string | null) => {
    setTransferFrom(fromAccountId);
    setTransferOpen(true);
  };

  const closeDelete = () => {
    if (deleteMutation.isPending || archiveMutation.isPending) return;
    setDeleteTarget(null);
    setDeleteError(null);
  };

  const accounts = accountsQuery.data?.data ?? [];
  const summary = accountsQuery.data?.summary;
  const matchesFilter = (account: AccountDto) =>
    typeFilter === 'ALL' || account.type === typeFilter;
  const active = accounts.filter((account) => !account.isArchived && matchesFilter(account));
  const archived = accounts.filter((account) => account.isArchived && matchesFilter(account));
  const loadError = accountsQuery.isError
    ? getApiErrorMessage(accountsQuery.error, 'Không thể tải danh sách tài khoản.')
    : null;
  const deleteBlocked =
    deleteError instanceof ApiError && deleteError.code === API_ERROR_CODES.ACCOUNT_HAS_ACTIVITY;

  return (
    <AppShell
      profile={{ displayName: user?.displayName ?? shellData.fallbackName }}
      asOfDate={shellData.asOfDate}
      notifications={shellData.notifications}
      notify={notify}
    >
      <div className="mx-auto max-w-5xl space-y-5">
        <section
          aria-labelledby="accounts-page-heading"
          className="relative overflow-hidden rounded-card border border-[#c9d6fb] p-5 shadow-card sm:p-6"
          style={{
            backgroundImage:
              'radial-gradient(360px 200px at 92% 0%, rgba(79, 125, 243, 0.22), transparent 70%), radial-gradient(320px 180px at 0% 100%, rgba(53, 185, 151, 0.12), transparent 72%), linear-gradient(120deg, #e6edff 0%, #f3f6ff 52%, #eefaf5 100%)',
          }}
        >
          <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="flex size-12 shrink-0 items-center justify-center rounded-inner bg-[linear-gradient(140deg,#4f7df3_0%,#3e6be0_100%)] text-white shadow-[0_10px_22px_rgba(62,107,224,0.28)]"
              >
                <Landmark className="size-6" strokeWidth={2} />
              </span>
              <div>
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-info-text">
                  Nguồn tiền
                </p>
                <h1
                  id="accounts-page-heading"
                  className="mt-0.5 font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[28px]"
                >
                  Tài khoản
                </h1>
                <p className="mt-0.5 max-w-[520px] text-sm leading-5 text-text-secondary">
                  Số dư trực tiếp của tiền mặt, ngân hàng, ví điện tử và tiết kiệm.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => openTransfer(null)}>
                <ArrowLeftRight className="size-4" aria-hidden="true" />
                Chuyển khoản
              </Button>
              <Button type="button" onClick={() => setFormAccount(null)}>
                <Plus className="size-4" aria-hidden="true" />
                Thêm tài khoản
              </Button>
            </div>
          </div>
        </section>

        <PageGuide
          id="accounts"
          summary="Mỗi tài khoản là một nơi giữ tiền của bạn: tiền mặt, ngân hàng, ví điện tử hoặc tiết kiệm. Số dư được tính tự động từ giao dịch và chuyển khoản."
          steps={[
            'Thêm một tài khoản cho mỗi nơi giữ tiền, với số dư ban đầu là số tiền đang có — số này không được tính là thu nhập.',
            'Số dư hiện tại = số dư ban đầu + thu nhập + hoàn tiền − chi tiêu + chuyển vào − chuyển ra. Mở một tài khoản để xem từng phần.',
            'Chuyển khoản giữa hai tài khoản của bạn chỉ đổi chỗ tiền: bên này giảm, bên kia tăng đúng bằng nhau, nên không phải thu nhập hay chi tiêu.',
            'Tổng tài sản ròng cộng số dư mọi tài khoản đang hoạt động; Tiền khả dụng thì không gồm tài khoản Tiết kiệm.',
            'Tài khoản đã được dùng (có giao dịch, chuyển khoản…) không xoá được: hãy Lưu trữ để ẩn nó và bỏ khỏi các tổng.',
          ]}
        />

        {accountsQuery.isLoading || loadError ? (
          <DataLoadState
            loading={accountsQuery.isLoading}
            error={loadError}
            onRetry={() => void accountsQuery.refetch()}
            label="Đang tải tài khoản…"
          />
        ) : (
          <>
            {summary ? (
              <section aria-label="Tổng quan số dư" className="grid gap-4 sm:grid-cols-2">
                <SummaryTile
                  label="Tổng tài sản ròng"
                  value={formatVndMoney(summary.totalBalance)}
                  hint="Tổng số dư các tài khoản đang hoạt động."
                />
                <SummaryTile
                  label="Tiền khả dụng"
                  value={formatVndMoney(summary.liquidBalance)}
                  hint="Không gồm tài khoản tiết kiệm."
                />
              </section>
            ) : null}

            {accounts.length === 0 ? (
              <MiloEmptyState
                mood="welcome"
                title="Thêm tài khoản đầu tiên"
                description="Mỗi tài khoản có số dư ban đầu — đó là tiền bạn đang có, không được tính là thu nhập. Hãy bắt đầu với nơi bạn hay dùng nhất, ví dụ ví tiền mặt hoặc tài khoản ngân hàng; sau đó bạn có thể ghi giao dịch vào đó."
                action={
                  <Button type="button" size="sm" onClick={() => setFormAccount(null)}>
                    <Plus className="size-4" aria-hidden="true" />
                    Thêm tài khoản
                  </Button>
                }
              />
            ) : (
              <>
                <div
                  role="group"
                  aria-label="Lọc theo loại tài khoản"
                  className="flex flex-wrap gap-2"
                >
                  {FILTERS.map((filter) => {
                    const pressed = typeFilter === filter.value;
                    return (
                      <button
                        key={filter.value}
                        type="button"
                        aria-pressed={pressed}
                        onClick={() => setTypeFilter(filter.value)}
                        className={cn(
                          'rounded-pill border px-3 py-1.5 text-[12.5px] font-semibold transition-colors',
                          pressed
                            ? 'border-primary bg-info-bg text-primary'
                            : 'border-border bg-card text-text-secondary hover:bg-surface-hover',
                        )}
                      >
                        {filter.label}
                      </button>
                    );
                  })}
                </div>

                {active.length === 0 ? (
                  <section className="rounded-card border border-border bg-card px-6 py-8 text-center shadow-card">
                    <p className="text-sm font-semibold text-navy-950">
                      {typeFilter === 'ALL'
                        ? 'Chưa có tài khoản đang hoạt động'
                        : 'Không có tài khoản phù hợp với bộ lọc'}
                    </p>
                    {typeFilter === 'ALL' ? null : (
                      <Button
                        type="button"
                        variant="secondary"
                        className="mt-3"
                        onClick={() => setTypeFilter('ALL')}
                      >
                        Xóa bộ lọc
                      </Button>
                    )}
                  </section>
                ) : (
                  <section
                    aria-label="Tài khoản đang hoạt động"
                    className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
                  >
                    {active.map((account) => (
                      <article
                        key={account.id}
                        aria-labelledby={`account-${account.id}-name`}
                        className="flex flex-col rounded-card border border-border bg-card p-4 shadow-card"
                      >
                        <div className="flex items-start gap-3">
                          <AccountTypeIcon type={account.type} color={account.color} />
                          <div className="min-w-0 flex-1">
                            <h3
                              id={`account-${account.id}-name`}
                              className="truncate text-sm font-semibold text-navy-950"
                            >
                              <Link
                                to={`/accounts/${account.id}`}
                                className="hover:text-primary hover:underline"
                              >
                                {account.name}
                              </Link>
                            </h3>
                            <p className="text-[12px] leading-4 text-text-secondary">
                              {ACCOUNT_TYPE_LABELS[account.type] ?? account.type}
                            </p>
                          </div>
                        </div>
                        <p className="mt-3 font-display text-[22px] font-extrabold leading-8 tracking-[-0.015em] text-navy-950 tabular-nums">
                          {formatVndMoney(account.balance)}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-1 border-t border-border pt-3">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Chuyển khoản từ ${account.name}`}
                            onClick={() => openTransfer(account.id)}
                          >
                            <ArrowLeftRight className="size-4" aria-hidden="true" />
                            Chuyển
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Sửa tài khoản ${account.name}`}
                            onClick={() => setFormAccount(account)}
                          >
                            <Pencil className="size-4" aria-hidden="true" />
                            Sửa
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Lưu trữ tài khoản ${account.name}`}
                            disabled={archiveMutation.isPending}
                            onClick={() =>
                              archiveMutation.mutate({ id: account.id, isArchived: true })
                            }
                          >
                            <Archive className="size-4" aria-hidden="true" />
                            Lưu trữ
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-danger-text hover:bg-danger-bg"
                            aria-label={`Xoá tài khoản ${account.name}`}
                            onClick={() => {
                              setDeleteError(null);
                              setDeleteTarget(account);
                            }}
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                            Xoá
                          </Button>
                        </div>
                      </article>
                    ))}
                  </section>
                )}

                {archived.length > 0 ? (
                  <section className="rounded-card border border-border bg-card shadow-card">
                    <h2>
                      <button
                        type="button"
                        aria-expanded={showArchived}
                        aria-controls="archived-accounts-list"
                        onClick={() => setShowArchived((current) => !current)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-sm font-semibold text-navy-950 sm:px-6"
                      >
                        Tài khoản đã lưu trữ ({archived.length})
                        <ChevronDown
                          className={cn(
                            'size-4 text-text-tertiary transition-transform',
                            !showArchived && '-rotate-90',
                          )}
                          aria-hidden="true"
                        />
                      </button>
                    </h2>
                    {showArchived ? (
                      <ul
                        id="archived-accounts-list"
                        className="divide-y divide-border border-t border-border"
                      >
                        {archived.map((account) => (
                          <li
                            key={account.id}
                            className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <AccountTypeIcon type={account.type} color={account.color} />
                              <div className="min-w-0">
                                <Link
                                  to={`/accounts/${account.id}`}
                                  className="block truncate text-sm font-semibold text-navy-950 hover:text-primary hover:underline"
                                >
                                  {account.name}
                                </Link>
                                <p className="text-[12px] text-text-secondary tabular-nums">
                                  {ACCOUNT_TYPE_LABELS[account.type] ?? account.type} ·{' '}
                                  {formatVndMoney(account.balance)}
                                </p>
                              </div>
                            </div>
                            <div className="flex gap-1">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                aria-label={`Bỏ lưu trữ tài khoản ${account.name}`}
                                disabled={archiveMutation.isPending}
                                onClick={() =>
                                  archiveMutation.mutate({ id: account.id, isArchived: false })
                                }
                              >
                                <ArchiveRestore className="size-4" aria-hidden="true" />
                                Bỏ lưu trữ
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="text-danger-text hover:bg-danger-bg"
                                aria-label={`Xoá tài khoản ${account.name}`}
                                onClick={() => {
                                  setDeleteError(null);
                                  setDeleteTarget(account);
                                }}
                              >
                                <Trash2 className="size-4" aria-hidden="true" />
                                Xoá
                              </Button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </section>
                ) : null}
              </>
            )}
          </>
        )}
      </div>

      {formAccount !== undefined ? (
        <AccountFormDialog
          account={formAccount}
          onClose={() => setFormAccount(undefined)}
          onSaved={(message) => {
            setFormAccount(undefined);
            notify(message);
          }}
        />
      ) : null}

      {transferOpen ? (
        <TransferDialog
          defaultFromAccountId={transferFrom ?? undefined}
          onClose={() => setTransferOpen(false)}
          onDone={(message) => {
            setTransferOpen(false);
            notify(message);
          }}
        />
      ) : null}

      {deleteTarget ? (
        <Modal title="Xoá tài khoản?" onClose={closeDelete}>
          <p className="text-sm leading-6 text-text-secondary">
            Bạn có chắc muốn xoá{' '}
            <span className="font-semibold text-navy-950">“{deleteTarget.name}”</span>? Chỉ tài
            khoản chưa từng được dùng mới có thể xoá.
          </p>
          {deleteError ? (
            <div className="mt-3">
              <AlertBanner tone="danger" role="alert">
                {deleteBlocked
                  ? 'Tài khoản đã có giao dịch nên không thể xoá. Hãy lưu trữ tài khoản này để ẩn nó khỏi danh sách.'
                  : getApiErrorMessage(deleteError, 'Không thể xoá tài khoản. Vui lòng thử lại.')}
              </AlertBanner>
            </div>
          ) : null}
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={closeDelete}>
              Giữ lại
            </Button>
            {deleteBlocked && !deleteTarget.isArchived ? (
              <Button
                type="button"
                disabled={archiveMutation.isPending}
                onClick={() => archiveMutation.mutate({ id: deleteTarget.id, isArchived: true })}
              >
                <Archive className="size-4" aria-hidden="true" />
                Lưu trữ tài khoản
              </Button>
            ) : (
              <Button
                type="button"
                variant="destructive"
                disabled={deleteMutation.isPending || deleteBlocked}
                onClick={() => {
                  setDeleteError(null);
                  deleteMutation.mutate(deleteTarget.id);
                }}
              >
                {deleteMutation.isPending ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Trash2 className="size-4" aria-hidden="true" />
                )}
                Xoá tài khoản
              </Button>
            )}
          </div>
        </Modal>
      ) : null}

      <Toast message={toast?.message ?? null} />
    </AppShell>
  );
}
