import { tr } from '@/lib/i18n';
import { useEffect, useState, type ReactNode } from 'react';
import { ArrowDownToLine, ArrowLeft, ArrowUpFromLine, Pencil, Trash2 } from 'lucide-react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import type { SavingsContributionDto, SavingsDirection } from '@finmate/contracts';
import { AppShell } from '@/components/layout/AppShell';
import { DataLoadState } from '@/components/layout/DataLoadState';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/auth-context';
import { shellData } from '@/features/dashboard/shell-data';
import { SavingsGoalCelebrationModal } from '@/features/milo/SavingsGoalCelebrationModal';
import { TransactionsEmptyState } from '@/features/milo/TransactionsEmptyState';
import {
  formatDateDisplay,
  formatVndMoney,
  isPositiveMoney,
  todayDateKey,
} from '@/features/transactions/format';
import { ApiError, getApiErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { Modal } from './components/Modal';
import { SavingsEntryDialog } from './components/SavingsEntryDialog';
import { SavingsGoalFormDialog } from './components/SavingsGoalFormDialog';
import { SummaryTile } from './components/SummaryTile';
import { Toast } from './components/Toast';
import {
  SAVINGS_GOAL_STATUS_LABELS,
  SAVINGS_GOAL_TYPE_LABELS,
  barPercent,
  contributionToast,
  formatDeadlineHint,
  formatPercent,
  reachedTarget,
  statusBadgeClass,
} from './format';
import {
  deleteContribution,
  deleteSavingsGoal,
  fetchContributions,
  fetchSavingsGoal,
  goalKeys,
  invalidateGoalQueries,
} from './goals-api';

interface ToastState {
  id: number;
  message: string;
}

/**
 * `/savings/:id`: one fund from `GET /savings-goals/:id` with its paginated
 * contribution history. Contributions/withdrawals are transfers; balances and
 * running balances come from the API.
 */
export function SavingsDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const today = todayDateKey();

  const [page, setPage] = useState(1);
  const [editOpen, setEditOpen] = useState(false);
  const [entryDialog, setEntryDialog] = useState<{
    direction: SavingsDirection;
    contribution: SavingsContributionDto | null;
  } | null>(null);
  const [deleteGoalOpen, setDeleteGoalOpen] = useState(false);
  const [contributionToDelete, setContributionToDelete] = useState<SavingsContributionDto | null>(
    null,
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const [celebrationName, setCelebrationName] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const goalQuery = useQuery({
    queryKey: goalKeys.savingsDetail(id),
    queryFn: () => fetchSavingsGoal(id),
  });
  const contributionsQuery = useQuery({
    queryKey: goalKeys.contributions(id, page),
    queryFn: () => fetchContributions(id, page),
    placeholderData: keepPreviousData,
    enabled: goalQuery.isSuccess,
  });
  const goal = goalQuery.data;

  useEffect(() => {
    document.title = goal ? `${goal.name} · FinMate` : tr('Tiết kiệm · FinMate');
  }, [goal]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const notify = (message: string) => {
    setToast((current) => ({ id: (current?.id ?? 0) + 1, message }));
  };

  const handleDeleteGoal = async () => {
    setActionError(null);
    try {
      await deleteSavingsGoal(id);
      navigate('/savings', { replace: true });
      void invalidateGoalQueries(queryClient);
    } catch (error) {
      setActionError(getApiErrorMessage(error, tr('Không thể xoá quỹ. Vui lòng thử lại.')));
    }
  };

  const handleDeleteContribution = async () => {
    if (!contributionToDelete) return;
    setActionError(null);
    try {
      await deleteContribution(contributionToDelete.id);
      await invalidateGoalQueries(queryClient);
      setContributionToDelete(null);
      setPage(1);
      notify(tr('Đã xoá giao dịch khỏi lịch sử quỹ.'));
    } catch (error) {
      setActionError(getApiErrorMessage(error, tr('Không thể xoá giao dịch. Vui lòng thử lại.')));
    }
  };

  const appShell = (children: ReactNode) => (
    <AppShell
      profile={{ displayName: user?.displayName ?? shellData.fallbackName }}
      asOfDate={shellData.asOfDate}
      notifications={shellData.notifications}
      notify={notify}
    >
      {children}
    </AppShell>
  );

  if (goalQuery.isPending) {
    return appShell(<DataLoadState loading label={tr('Đang tải quỹ tiết kiệm…')} />);
  }

  if (!goal) {
    const error = goalQuery.error;
    // 422 = malformed id in the URL; both mean there is no such fund for this user.
    const notFound = error instanceof ApiError && (error.status === 404 || error.status === 422);
    if (!notFound) {
      return appShell(
        <DataLoadState
          error={getApiErrorMessage(error, tr('Không thể tải quỹ tiết kiệm.'))}
          onRetry={() => void goalQuery.refetch()}
        />,
      );
    }
    return appShell(
      <div className="max-w-3xl">
        <section
          aria-labelledby="savings-not-found-heading"
          className="rounded-card border border-border bg-card px-6 py-10 text-center"
        >
          <h1
            id="savings-not-found-heading"
            className="font-display text-[20px] font-bold leading-7 tracking-[-0.015em] text-navy-950"
          >
            {tr('Không tìm thấy quỹ tiết kiệm')}
          </h1>
          <p className="mx-auto mt-1 max-w-[420px] text-[12.5px] leading-5 text-text-secondary">
            {tr('Quỹ có thể đã bị xoá hoặc đường dẫn không đúng.')}
          </p>
          <Button asChild className="mt-4">
            <Link to="/savings">{tr('Về danh sách quỹ')}</Link>
          </Button>
        </section>
      </div>,
    );
  }

  const barPct = barPercent(goal.progressPercent);
  const canWithdraw = isPositiveMoney(goal.currentBalance);
  const hasHistory = goal.recentContributions.length > 0;
  const rows = contributionsQuery.data?.data ?? [];
  const meta = contributionsQuery.data?.meta;

  return appShell(
    <div className="space-y-5">
      <section aria-labelledby="savings-detail-heading" className="space-y-5">
        <div className="ledger-rule">
          <Link
            to="/savings"
            className="inline-flex min-h-11 items-center gap-1.5 text-[12.5px] font-semibold text-text-secondary transition-colors hover:text-navy-950 lg:mb-1 lg:min-h-0"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            {tr('Danh sách quỹ tiết kiệm')}
          </Link>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <h1
                id="savings-detail-heading"
                className="break-words font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[28px]"
              >
                {goal.name}
              </h1>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] leading-5 text-text-secondary">
                <span
                  className={cn(
                    'rounded-control border px-2 py-0.5 text-[11px] font-semibold leading-4',
                    statusBadgeClass(goal.status),
                  )}
                >
                  {SAVINGS_GOAL_STATUS_LABELS[goal.status]}
                </span>
                <span>
                  {SAVINGS_GOAL_TYPE_LABELS[goal.type]}
                  {' · '}
                  {goal.deadline
                    ? tr(
                        'Hạn {0} · {1}',
                        formatDateDisplay(goal.deadline),
                        formatDeadlineHint(goal.deadline, today),
                      )
                    : tr('Không có hạn chót, tích lũy theo tốc độ của bạn.')}
                </span>
              </p>
              {goal.annualGoal ? (
                <p className="text-[13px] leading-5 text-text-secondary">
                  {tr('Thuộc mục tiêu năm: ')}
                  <Link
                    to={`/goals?year=${goal.annualGoal.planYear}`}
                    className="font-semibold text-info-text underline underline-offset-2"
                  >
                    {goal.annualGoal.title} · {goal.annualGoal.planYear}
                  </Link>
                </p>
              ) : null}
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button
                type="button"
                onClick={() => {
                  setEntryDialog({ direction: 'CONTRIBUTE', contribution: null });
                }}
                disabled={goal.status !== 'ACTIVE'}
              >
                <ArrowDownToLine className="size-4" aria-hidden="true" />
                {tr('Nạp tiền')}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setEntryDialog({ direction: 'WITHDRAW', contribution: null });
                }}
                disabled={!canWithdraw}
                title={canWithdraw ? tr('Rút tiền từ quỹ') : tr('Quỹ chưa có số dư để rút')}
              >
                <ArrowUpFromLine className="size-4" aria-hidden="true" />
                {tr('Rút tiền')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => {
                  setEditOpen(true);
                }}
                aria-label={tr('Sửa quỹ {0}', goal.name)}
                className="text-text-secondary hover:text-navy-950"
              >
                <Pencil className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>

        <div className="grid rounded-card border border-border bg-card lg:grid-cols-2">
          <div className="p-4 sm:px-5">
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-display text-[28px] font-bold leading-9 tracking-[-0.02em] text-navy-950 tabular-nums sm:text-[32px] sm:leading-10">
                {formatVndMoney(goal.currentBalance)}
              </span>
              <span className="text-[13px] font-medium text-text-secondary tabular-nums">
                / {formatVndMoney(goal.targetAmount)}
              </span>
            </p>
            <div
              role="progressbar"
              aria-label={tr('Tiến độ quỹ {0}', goal.name)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={barPct}
              className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-surface-track"
            >
              <div className="h-full rounded-full bg-success" style={{ width: `${barPct}%` }} />
            </div>
            <p className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[13px] leading-5 text-text-secondary tabular-nums">
              <span className="font-semibold text-navy-950">
                {formatPercent(goal.progressPercent)}
              </span>
              <span>
                {isPositiveMoney(goal.remainingAmount)
                  ? tr('Còn {0}', formatVndMoney(goal.remainingAmount))
                  : tr('Đã đạt mục tiêu')}
              </span>
            </p>
          </div>

          <div className="grid grid-cols-2 divide-x divide-border border-t border-border lg:border-l lg:border-t-0">
            <SummaryTile
              variant="cell"
              label={tr('Cần mỗi tháng')}
              value={
                goal.monthlyNeeded === null
                  ? goal.deadline
                    ? tr('Đã qua hạn')
                    : tr('Không có hạn')
                  : goal.monthlyNeeded === '0.00'
                    ? tr('Đã đủ mục tiêu')
                    : formatVndMoney(goal.monthlyNeeded)
              }
              info={tr(
                'Số tiền còn thiếu chia đều cho số tháng từ tháng này đến tháng hạn chót (tính cả hai tháng), làm tròn lên. Quỹ không có hạn chót thì không tính.',
              )}
            />
            <div className="relative min-w-0 p-4 sm:px-5">
              <p className="text-[12px] font-medium leading-4 text-text-secondary">
                {tr('Tài khoản tiết kiệm')}
              </p>
              <Link
                to={`/accounts/${goal.linkedAccount.id}`}
                className="mt-1 block truncate text-[14px] font-semibold leading-6 text-info-text underline underline-offset-2 after:absolute after:inset-0"
              >
                {goal.linkedAccount.name}
              </Link>
              <p className="text-[12px] leading-4 text-text-secondary tabular-nums">
                {tr('Số dư tài khoản {0}', formatVndMoney(goal.linkedAccount.balance))}
              </p>
            </div>
          </div>

          {goal.notes ? (
            <p className="whitespace-pre-line break-words border-t border-border px-4 py-3 text-[13px] lg:col-span-2 leading-5 text-text-secondary sm:px-5">
              {goal.notes}
            </p>
          ) : null}
        </div>
      </section>

      <section
        aria-labelledby="savings-history-heading"
        className="rounded-card border border-border bg-card p-4 sm:p-5"
      >
        <div className="flex items-baseline justify-between gap-2">
          <h2
            id="savings-history-heading"
            className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
          >
            {tr('Lịch sử nạp / rút')}
          </h2>
          {meta ? (
            <span className="shrink-0 text-[12px] font-medium text-text-secondary tabular-nums">
              {tr('{0} giao dịch', meta.total)}
            </span>
          ) : null}
        </div>
        <p className="text-[12px] leading-4 text-text-secondary">
          {tr('Mới nhất trước, kèm số dư quỹ sau mỗi giao dịch.')}
        </p>

        {contributionsQuery.isError ? (
          <AlertBanner tone="danger" className="mt-4">
            {getApiErrorMessage(contributionsQuery.error, tr('Không thể tải lịch sử nạp/rút.'))}
          </AlertBanner>
        ) : !meta ? (
          <p className="mt-4 text-[12.5px] text-text-secondary">{tr('Đang tải lịch sử…')}</p>
        ) : meta.total === 0 ? (
          <TransactionsEmptyState
            className="mt-4"
            title={tr('Chưa có giao dịch nào')}
            description={tr(
              'Quỹ này chưa có khoản nạp hay rút nào. Bắt đầu bằng nút “Nạp tiền” để Milo cùng bạn theo dõi tiến độ nhé.',
            )}
            action={
              goal.status === 'ACTIVE' ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setEntryDialog({ direction: 'CONTRIBUTE', contribution: null });
                  }}
                >
                  <ArrowDownToLine className="size-4" aria-hidden="true" />
                  {tr('Nạp khoản đầu tiên')}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            {/* Below sm each row becomes a stacked grid; explicit roles keep it a table for screen readers. */}
            <div className="mt-2 sm:mt-4 sm:overflow-x-auto">
              <table
                role="table"
                className="block w-full border-collapse text-left text-[12.5px] sm:table sm:min-w-[640px]"
              >
                <caption className="sr-only">{tr('Lịch sử nạp rút quỹ {0}', goal.name)}</caption>
                <thead className="hidden sm:table-header-group">
                  <tr className="border-b border-border text-[12px] font-medium text-text-secondary">
                    <th scope="col" className="py-2 pr-3">
                      {tr('Ngày')}
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      {tr('Loại')}
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      {tr('Từ → Đến')}
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      {tr('Ghi chú')}
                    </th>
                    <th scope="col" className="py-2 pr-3 text-right">
                      {tr('Số tiền')}
                    </th>
                    <th scope="col" className="py-2 pr-3 text-right">
                      {tr('Số dư sau')}
                    </th>
                    <th scope="col" className="py-2 text-right">
                      <span className="sr-only">{tr('Thao tác')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody role="rowgroup" className="block sm:table-row-group">
                  {rows.map((row) => {
                    const isContribution = row.direction === 'CONTRIBUTE';
                    const rowLabel = tr(
                      '{0} {1} ngày {2}',
                      isContribution ? tr('khoản nạp') : tr('khoản rút'),
                      formatVndMoney(row.amount),
                      formatDateDisplay(row.contributionDate),
                    );
                    return (
                      <tr
                        key={row.id}
                        role="row"
                        className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 border-b border-border py-2.5 last:border-0 sm:table-row"
                      >
                        <td
                          role="cell"
                          className="col-start-1 row-start-2 text-text-secondary tabular-nums sm:py-2.5 sm:pr-3"
                        >
                          {formatDateDisplay(row.contributionDate)}
                        </td>
                        <td
                          role="cell"
                          className="col-start-1 row-start-1 font-medium text-navy-950 sm:py-2.5 sm:pr-3"
                        >
                          {isContribution ? tr('Nạp tiền') : tr('Rút tiền')}
                        </td>
                        <td
                          role="cell"
                          className="col-start-1 row-start-3 text-text-secondary sm:max-w-[150px] sm:truncate sm:py-2.5 sm:pr-3 xl:max-w-[320px]"
                          title={`${row.fromAccount.name} → ${row.toAccount.name}`}
                        >
                          {row.fromAccount.name} → {row.toAccount.name}
                        </td>
                        <td
                          role="cell"
                          className={cn(
                            'col-span-2 col-start-1 row-start-4 break-words text-text-secondary sm:max-w-[120px] sm:truncate sm:py-2.5 sm:pr-3 xl:max-w-[260px]',
                            !row.note && 'max-sm:hidden',
                          )}
                          title={row.note ?? undefined}
                        >
                          {row.note ?? '-'}
                        </td>
                        <td
                          role="cell"
                          className={cn(
                            'col-start-2 row-start-1 text-right font-semibold tabular-nums sm:py-2.5 sm:pr-3',
                            isContribution ? 'text-success-text' : 'text-navy-950',
                          )}
                        >
                          {isContribution ? '+' : '−'}
                          {formatVndMoney(row.amount)}
                        </td>
                        <td
                          role="cell"
                          className="col-start-2 row-start-2 text-right font-medium text-navy-950 tabular-nums sm:py-2.5 sm:pr-3"
                        >
                          <span className="font-normal text-text-secondary sm:hidden">
                            {tr('Số dư sau ')}
                          </span>
                          {formatVndMoney(row.runningBalance)}
                        </td>
                        <td
                          role="cell"
                          className="col-start-2 row-start-3 -mr-3 text-right sm:mr-0 sm:py-0.5"
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEntryDialog({ direction: row.direction, contribution: row });
                              }}
                              aria-label={tr('Sửa {0}', rowLabel)}
                              className="flex size-11 items-center justify-center rounded-control text-text-secondary transition-colors lg:size-10 hover:bg-surface-hover hover:text-navy-950"
                            >
                              <Pencil className="size-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setActionError(null);
                                setContributionToDelete(row);
                              }}
                              aria-label={tr('Xoá {0}', rowLabel)}
                              className="flex size-11 items-center justify-center rounded-control text-text-secondary transition-colors lg:size-10 hover:bg-danger-bg hover:text-danger-text"
                            >
                              <Trash2 className="size-4" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {meta.totalPages > 1 ? (
              <div className="mt-3 flex items-center justify-end gap-2 text-[12px] text-text-secondary">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={page <= 1}
                  onClick={() => setPage((current) => current - 1)}
                >
                  {tr('Trang trước')}
                </Button>
                <span className="tabular-nums">
                  {tr('Trang {0}/{1}', meta.page, meta.totalPages)}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={page >= meta.totalPages}
                  onClick={() => setPage((current) => current + 1)}
                >
                  {tr('Trang sau')}
                </Button>
              </div>
            ) : null}
          </>
        )}
      </section>

      <section className="flex flex-col items-start gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-[14px] font-bold leading-5 text-navy-950">
            {tr('Xoá quỹ tiết kiệm')}
          </h2>
          <p className="mt-0.5 text-[12px] leading-5 text-text-secondary">
            {hasHistory
              ? tr(
                  'Quỹ đã có giao dịch nên không thể xoá. Bạn có thể đổi trạng thái sang “Đã đóng” để dừng nạp thêm.',
                )
              : tr('Quỹ chưa có giao dịch nên có thể xoá. Hành động này không thể hoàn tác.')}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={hasHistory}
          onClick={() => {
            setActionError(null);
            setDeleteGoalOpen(true);
          }}
          className="shrink-0 text-danger-text hover:bg-danger-bg"
        >
          <Trash2 className="size-4" aria-hidden="true" />
          {tr('Xoá quỹ')}
        </Button>
      </section>

      {editOpen ? (
        <SavingsGoalFormDialog
          goal={goal}
          onClose={() => {
            setEditOpen(false);
          }}
          onSaved={(message) => {
            setEditOpen(false);
            notify(message);
          }}
        />
      ) : null}

      {entryDialog ? (
        <SavingsEntryDialog
          goal={goal}
          direction={entryDialog.direction}
          contribution={entryDialog.contribution}
          onClose={() => {
            setEntryDialog(null);
          }}
          onSaved={(result) => {
            const { direction, contribution } = entryDialog;
            setEntryDialog(null);
            notify(
              contribution
                ? tr('Đã cập nhật giao dịch quỹ.')
                : contributionToast(direction, result),
            );
            if (reachedTarget(goal, result)) setCelebrationName(goal.name);
          }}
        />
      ) : null}

      {deleteGoalOpen ? (
        <Modal title={tr('Xoá quỹ tiết kiệm?')} onClose={() => setDeleteGoalOpen(false)}>
          {actionError ? (
            <AlertBanner tone="danger" role="alert" className="mb-3">
              {actionError}
            </AlertBanner>
          ) : null}
          <p className="text-sm leading-6 text-text-secondary">
            {tr('Bạn có chắc muốn xoá quỹ ')}
            <span className="font-semibold text-navy-950">“{goal.name}”</span>
            {tr('? Quỹ sẽ được gỡ khỏi mục tiêu năm liên kết và không thể khôi phục.')}
          </p>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={() => setDeleteGoalOpen(false)}>
              {tr('Giữ lại')}
            </Button>
            <Button type="button" variant="destructive" onClick={() => void handleDeleteGoal()}>
              {tr('Xoá quỹ')}
            </Button>
          </div>
        </Modal>
      ) : null}

      {contributionToDelete ? (
        <Modal title={tr('Xoá giao dịch quỹ?')} onClose={() => setContributionToDelete(null)}>
          {actionError ? (
            <AlertBanner tone="danger" role="alert" className="mb-3">
              {actionError}
            </AlertBanner>
          ) : null}
          <p className="text-sm leading-6 text-text-secondary">
            {tr(
              'Xoá {0} ',
              contributionToDelete.direction === 'CONTRIBUTE' ? tr('khoản nạp') : tr('khoản rút'),
            )}
            <span className="font-semibold text-navy-950">
              {formatVndMoney(contributionToDelete.amount)}
            </span>
            {tr(
              ' ngày {0}? Lệnh chuyển khoản đi kèm cũng bị xoá và số dư quỹ được tính lại.',
              formatDateDisplay(contributionToDelete.contributionDate),
            )}
          </p>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={() => setContributionToDelete(null)}>
              {tr('Giữ lại')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void handleDeleteContribution()}
            >
              {tr('Xoá giao dịch')}
            </Button>
          </div>
        </Modal>
      ) : null}

      {celebrationName ? (
        <SavingsGoalCelebrationModal
          goalName={celebrationName}
          onClose={() => {
            setCelebrationName(null);
          }}
        />
      ) : null}

      <Toast message={toast?.message ?? null} />
    </div>,
  );
}
