import { tr } from '@/lib/i18n';
import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArchiveRestore,
  ArrowLeftRight,
  ChevronDown,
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
  { value: 'ALL', label: tr('Tất cả') },
  ...ACCOUNT_TYPES.map((value) => ({ value, label: ACCOUNT_TYPE_LABELS[value] ?? value })),
];

function parseTypeFilter(value: string | null): TypeFilter {
  return ACCOUNT_TYPES.find((type) => type === value) ?? 'ALL';
}

interface AccountRowProps {
  account: AccountDto;
  heading: 'h2' | 'h3';
  /** Row actions: right of the balance from lg, on one line of their own below it. */
  children: ReactNode;
}

function AccountRow({ account, heading: Heading, children }: AccountRowProps) {
  return (
    <article
      aria-labelledby={`account-${account.id}-name`}
      className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 sm:px-5"
    >
      <AccountTypeIcon type={account.type} color={account.color} />
      <div className="min-w-0 flex-1">
        <Heading
          id={`account-${account.id}-name`}
          className="truncate text-sm font-semibold text-navy-950"
        >
          <Link to={`/accounts/${account.id}`} className="hover:text-primary hover:underline">
            {account.name}
          </Link>
        </Heading>
        <p className="text-[12px] leading-4 text-text-secondary">
          {ACCOUNT_TYPE_LABELS[account.type] ?? account.type}
        </p>
      </div>
      <p className="shrink-0 font-display text-[16px] font-bold leading-6 tracking-[-0.015em] text-navy-950 tabular-nums">
        {formatVndMoney(account.balance)}
      </p>
      <div className="flex w-full gap-1 max-sm:justify-between max-sm:[&_svg]:hidden sm:justify-end lg:ml-4 lg:w-[380px]">
        {children}
      </div>
    </article>
  );
}

/**
 * `/accounts`: money sources with live balances (DESIGN_SYSTEM §9.5). Every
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
    document.title = tr('Tài khoản · FinMate');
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
      notify(variables.isArchived ? tr('Đã lưu trữ tài khoản.') : tr('Đã bỏ lưu trữ tài khoản.'));
    },
    onError: (error) => {
      notify(getApiErrorMessage(error, tr('Không thể cập nhật tài khoản. Vui lòng thử lại.')));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAccount(id),
    onSuccess: () => {
      invalidateAccountQueries(queryClient);
      setDeleteTarget(null);
      notify(tr('Đã xoá tài khoản.'));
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
    ? getApiErrorMessage(accountsQuery.error, tr('Không thể tải danh sách tài khoản.'))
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
      <div className="space-y-5">
        <section aria-labelledby="accounts-page-heading" className="ledger-rule">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h1
                id="accounts-page-heading"
                className="font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[28px]"
              >
                {tr('Tài khoản')}
              </h1>
              <p className="mt-1 text-sm leading-5 text-text-secondary">
                {tr('Số dư trực tiếp của tiền mặt, ngân hàng, ví điện tử và tiết kiệm.')}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => openTransfer(null)}>
                <ArrowLeftRight className="size-4" aria-hidden="true" />
                {tr('Chuyển khoản')}
              </Button>
              <Button type="button" onClick={() => setFormAccount(null)}>
                <Plus className="size-4" aria-hidden="true" />
                {tr('Thêm tài khoản')}
              </Button>
            </div>
          </div>
        </section>

        <PageGuide
          id="accounts"
          summary={tr(
            'Mỗi tài khoản là một nơi giữ tiền của bạn: tiền mặt, ngân hàng, ví điện tử hoặc tiết kiệm. Số dư được tính tự động từ giao dịch và chuyển khoản.',
          )}
          steps={[
            tr(
              'Thêm một tài khoản cho mỗi nơi giữ tiền, với số dư ban đầu là số tiền đang có; số này không được tính là thu nhập.',
            ),
            tr(
              'Số dư hiện tại = số dư ban đầu + thu nhập + hoàn tiền − chi tiêu + chuyển vào − chuyển ra. Mở một tài khoản để xem từng phần.',
            ),
            tr(
              'Chuyển khoản giữa hai tài khoản của bạn chỉ đổi chỗ tiền: bên này giảm, bên kia tăng đúng bằng nhau, nên không phải thu nhập hay chi tiêu.',
            ),
            tr(
              'Tổng tài sản ròng cộng số dư mọi tài khoản đang hoạt động; Tiền khả dụng thì không gồm tài khoản Tiết kiệm.',
            ),
            tr(
              'Tài khoản đã được dùng (có giao dịch, chuyển khoản…) không xoá được: hãy Lưu trữ để ẩn nó và bỏ khỏi các tổng.',
            ),
          ]}
        />

        {accountsQuery.isLoading || loadError ? (
          <DataLoadState
            loading={accountsQuery.isLoading}
            error={loadError}
            onRetry={() => void accountsQuery.refetch()}
            label={tr('Đang tải tài khoản…')}
          />
        ) : (
          <>
            {summary ? (
              <section
                aria-label={tr('Tổng quan số dư')}
                className="rounded-card border border-border bg-card"
              >
                <dl className="grid divide-y divide-border sm:grid-cols-[1.4fr_1fr] sm:divide-x sm:divide-y-0">
                  <div className="min-w-0 p-4">
                    <dt className="text-[12px] font-medium leading-4 text-text-secondary">
                      {tr('Tổng tài sản ròng')}
                    </dt>
                    <dd className="mt-1 break-words font-display text-[24px] font-bold leading-8 tracking-[-0.015em] text-navy-950 tabular-nums sm:text-[26px]">
                      {formatVndMoney(summary.totalBalance)}
                    </dd>
                    <dd className="mt-0.5 text-[12px] leading-4 text-text-secondary">
                      {tr('Tổng số dư các tài khoản đang hoạt động.')}
                    </dd>
                  </div>
                  <div className="min-w-0 p-4">
                    <dt className="text-[12px] font-medium leading-4 text-text-secondary">
                      {tr('Tiền khả dụng')}
                    </dt>
                    <dd className="mt-1 break-words font-display text-[16px] font-bold leading-8 tracking-[-0.015em] text-navy-950 tabular-nums">
                      {formatVndMoney(summary.liquidBalance)}
                    </dd>
                    <dd className="mt-0.5 text-[12px] leading-4 text-text-secondary">
                      {tr('Không gồm tài khoản tiết kiệm.')}
                    </dd>
                  </div>
                </dl>
              </section>
            ) : null}

            {accounts.length === 0 ? (
              <MiloEmptyState
                mood="welcome"
                title={tr('Thêm tài khoản đầu tiên')}
                description={tr(
                  'Mỗi tài khoản có số dư ban đầu, đó là tiền bạn đang có, không được tính là thu nhập. Hãy bắt đầu với nơi bạn hay dùng nhất, ví dụ ví tiền mặt hoặc tài khoản ngân hàng; sau đó bạn có thể ghi giao dịch vào đó.',
                )}
                action={
                  <Button type="button" size="sm" onClick={() => setFormAccount(null)}>
                    <Plus className="size-4" aria-hidden="true" />
                    {tr('Thêm tài khoản')}
                  </Button>
                }
              />
            ) : (
              <>
                <div
                  role="group"
                  aria-label={tr('Lọc theo loại tài khoản')}
                  className="scrollbar-none -mx-1 flex gap-2 overflow-x-auto p-1"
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
                          'inline-flex h-11 shrink-0 items-center rounded-control border px-3.5 text-[12.5px] font-semibold transition-colors lg:h-10',
                          pressed
                            ? 'border-primary bg-info-bg text-info-text'
                            : 'border-border bg-card text-text-secondary hover:bg-surface-hover',
                        )}
                      >
                        {filter.label}
                      </button>
                    );
                  })}
                </div>

                {active.length === 0 ? (
                  <section className="rounded-card border border-border bg-card px-6 py-8 text-center">
                    <p className="text-sm font-semibold text-navy-950">
                      {typeFilter === 'ALL'
                        ? tr('Chưa có tài khoản đang hoạt động')
                        : tr('Không có tài khoản phù hợp với bộ lọc')}
                    </p>
                    {typeFilter === 'ALL' ? null : (
                      <Button
                        type="button"
                        variant="secondary"
                        className="mt-3"
                        onClick={() => setTypeFilter('ALL')}
                      >
                        {tr('Xóa bộ lọc')}
                      </Button>
                    )}
                  </section>
                ) : (
                  <section
                    aria-label={tr('Tài khoản đang hoạt động')}
                    className="divide-y divide-border rounded-card border border-border bg-card"
                  >
                    {active.map((account) => (
                      <AccountRow key={account.id} account={account} heading="h2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={tr('Chuyển khoản từ {0}', account.name)}
                          onClick={() => openTransfer(account.id)}
                        >
                          <ArrowLeftRight className="size-4" aria-hidden="true" />
                          {tr('Chuyển')}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={tr('Sửa tài khoản {0}', account.name)}
                          onClick={() => setFormAccount(account)}
                        >
                          <Pencil className="size-4" aria-hidden="true" />
                          {tr('Sửa')}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={tr('Lưu trữ tài khoản {0}', account.name)}
                          disabled={archiveMutation.isPending}
                          onClick={() =>
                            archiveMutation.mutate({ id: account.id, isArchived: true })
                          }
                        >
                          <Archive className="size-4" aria-hidden="true" />
                          {tr('Lưu trữ')}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-danger-text hover:bg-danger-bg"
                          aria-label={tr('Xoá tài khoản {0}', account.name)}
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteTarget(account);
                          }}
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                          {tr('Xoá')}
                        </Button>
                      </AccountRow>
                    ))}
                  </section>
                )}

                {archived.length > 0 ? (
                  <section className="rounded-card border border-border bg-card">
                    <h2>
                      <button
                        type="button"
                        aria-expanded={showArchived}
                        aria-controls="archived-accounts-list"
                        onClick={() => setShowArchived((current) => !current)}
                        className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-sm font-semibold text-navy-950 sm:px-5"
                      >
                        {tr('Tài khoản đã lưu trữ ({0})', archived.length)}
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
                          <li key={account.id}>
                            <AccountRow account={account} heading="h3">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                aria-label={tr('Bỏ lưu trữ tài khoản {0}', account.name)}
                                disabled={archiveMutation.isPending}
                                onClick={() =>
                                  archiveMutation.mutate({ id: account.id, isArchived: false })
                                }
                              >
                                <ArchiveRestore className="size-4" aria-hidden="true" />
                                {tr('Bỏ lưu trữ')}
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="text-danger-text hover:bg-danger-bg"
                                aria-label={tr('Xoá tài khoản {0}', account.name)}
                                onClick={() => {
                                  setDeleteError(null);
                                  setDeleteTarget(account);
                                }}
                              >
                                <Trash2 className="size-4" aria-hidden="true" />
                                {tr('Xoá')}
                              </Button>
                            </AccountRow>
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
        <Modal title={tr('Xoá tài khoản?')} onClose={closeDelete}>
          <p className="text-sm leading-6 text-text-secondary">
            {tr('Bạn có chắc muốn xoá ')}
            <span className="font-semibold text-navy-950">“{deleteTarget.name}”</span>
            {tr('? Chỉ tài khoản chưa từng được dùng mới có thể xoá.')}
          </p>
          {deleteError ? (
            <div className="mt-3">
              <AlertBanner tone="danger" role="alert">
                {deleteBlocked
                  ? tr(
                      'Tài khoản đã có giao dịch nên không thể xoá. Hãy lưu trữ tài khoản này để ẩn nó khỏi danh sách.',
                    )
                  : getApiErrorMessage(
                      deleteError,
                      tr('Không thể xoá tài khoản. Vui lòng thử lại.'),
                    )}
              </AlertBanner>
            </div>
          ) : null}
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={closeDelete}>
              {tr('Giữ lại')}
            </Button>
            {deleteBlocked && !deleteTarget.isArchived ? (
              <Button
                type="button"
                disabled={archiveMutation.isPending}
                onClick={() => archiveMutation.mutate({ id: deleteTarget.id, isArchived: true })}
              >
                <Archive className="size-4" aria-hidden="true" />
                {tr('Lưu trữ tài khoản')}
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
                {tr('Xoá tài khoản')}
              </Button>
            )}
          </div>
        </Modal>
      ) : null}

      <Toast message={toast?.message ?? null} />
    </AppShell>
  );
}
