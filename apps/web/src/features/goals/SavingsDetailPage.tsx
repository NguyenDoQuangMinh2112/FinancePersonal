import { useEffect, useState, type ReactNode } from 'react';
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpFromLine,
  Pencil,
  PiggyBank,
  Trash2,
} from 'lucide-react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import type { SavingsContributionDto, SavingsDirection, SavingsGoalType } from '@finmate/contracts';
import { AppShell } from '@/components/layout/AppShell';
import { DataLoadState } from '@/components/layout/DataLoadState';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { InfoTooltip } from '@/components/ui/info-tooltip';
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

interface FundHighlight {
  border: string;
  backgroundImage: string;
  iconBackground: string;
  ringStroke: string;
  barFrom: string;
  barTo: string;
  chipTone: string;
}

type FundTint = 'mint' | 'blue' | 'purple' | 'neutral';

const FUND_HIGHLIGHTS: Record<FundTint, FundHighlight> = {
  mint: {
    border: 'border-[#bfe7d8]',
    backgroundImage:
      'radial-gradient(360px 200px at 92% 0%, rgba(53, 185, 151, 0.3), transparent 70%), linear-gradient(120deg, #e2f8ef 0%, #f1fcf7 55%, #e8f3ff 100%)',
    iconBackground: 'bg-[linear-gradient(140deg,#35b997_0%,#0e9384_100%)]',
    ringStroke: '#9adcc8',
    barFrom: '#35b997',
    barTo: '#0e9384',
    chipTone: 'border-[#bfe7d8] bg-white/70 text-success-text',
  },
  blue: {
    border: 'border-[#c8dafc]',
    backgroundImage:
      'radial-gradient(360px 200px at 92% 0%, rgba(79, 125, 243, 0.26), transparent 70%), linear-gradient(120deg, #e4edff 0%, #f1f6ff 55%, #eef9ff 100%)',
    iconBackground: 'bg-[linear-gradient(140deg,#4f7df3_0%,#3559c7_100%)]',
    ringStroke: '#a9c2fb',
    barFrom: '#4f7df3',
    barTo: '#3559c7',
    chipTone: 'border-[#c8dafc] bg-white/70 text-info-text',
  },
  purple: {
    border: 'border-[#e2d5fb]',
    backgroundImage:
      'radial-gradient(360px 200px at 92% 0%, rgba(167, 139, 250, 0.28), transparent 70%), linear-gradient(120deg, #f0eaff 0%, #f8f4ff 55%, #fff2e9 100%)',
    iconBackground: 'bg-[linear-gradient(140deg,#a78bfa_0%,#7c5cf0_100%)]',
    ringStroke: '#cdbdf8',
    barFrom: '#a78bfa',
    barTo: '#7c5cf0',
    chipTone: 'border-[#e2d5fb] bg-white/70 text-[#5b4bc4]',
  },
  neutral: {
    border: 'border-[#d5daeb]',
    backgroundImage:
      'radial-gradient(360px 200px at 92% 0%, rgba(53, 185, 151, 0.16), transparent 70%), linear-gradient(120deg, #eef1fa 0%, #f6f8ff 55%, #eefaf6 100%)',
    iconBackground: 'bg-[linear-gradient(140deg,#4f7df3_0%,#35b997_100%)]',
    ringStroke: '#c5d0ea',
    barFrom: '#4f7df3',
    barTo: '#35b997',
    chipTone: 'border-[#d5daeb] bg-white/70 text-text-secondary',
  },
};

/** Each fund type gets a hero tint so detail pages read at a glance. */
const TYPE_TINT: Record<SavingsGoalType, FundTint> = {
  EMERGENCY: 'mint',
  VACATION: 'blue',
  GADGET: 'purple',
  HOME: 'purple',
  EDUCATION: 'neutral',
  RETIREMENT: 'neutral',
  OTHER: 'neutral',
};

/**
 * `/savings/:id` — one fund from `GET /savings-goals/:id` with its paginated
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
    document.title = goal ? `${goal.name} · FinMate` : 'Tiết kiệm · FinMate';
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
      setActionError(getApiErrorMessage(error, 'Không thể xoá quỹ. Vui lòng thử lại.'));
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
      notify('Đã xoá giao dịch khỏi lịch sử quỹ.');
    } catch (error) {
      setActionError(getApiErrorMessage(error, 'Không thể xoá giao dịch. Vui lòng thử lại.'));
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
    return appShell(<DataLoadState loading label="Đang tải quỹ tiết kiệm…" />);
  }

  if (!goal) {
    const error = goalQuery.error;
    // 422 = malformed id in the URL; both mean there is no such fund for this user.
    const notFound = error instanceof ApiError && (error.status === 404 || error.status === 422);
    if (!notFound) {
      return appShell(
        <DataLoadState
          error={getApiErrorMessage(error, 'Không thể tải quỹ tiết kiệm.')}
          onRetry={() => void goalQuery.refetch()}
        />,
      );
    }
    return appShell(
      <div className="mx-auto max-w-3xl">
        <section
          aria-labelledby="savings-not-found-heading"
          className="rounded-card border border-border bg-card px-6 py-10 text-center shadow-card"
        >
          <span
            aria-hidden="true"
            className="mx-auto flex size-12 items-center justify-center rounded-inner bg-surface-subtle text-text-secondary"
          >
            <PiggyBank className="size-6" strokeWidth={2} />
          </span>
          <h1
            id="savings-not-found-heading"
            className="mt-3 font-display text-[20px] font-bold leading-7 tracking-[-0.015em] text-navy-950"
          >
            Không tìm thấy quỹ tiết kiệm
          </h1>
          <p className="mx-auto mt-1 max-w-[420px] text-[12.5px] leading-5 text-text-secondary">
            Quỹ có thể đã bị xoá hoặc đường dẫn không đúng.
          </p>
          <Button asChild className="mt-4">
            <Link to="/savings">Về danh sách quỹ</Link>
          </Button>
        </section>
      </div>,
    );
  }

  const barPct = barPercent(goal.progressPercent);
  const canWithdraw = isPositiveMoney(goal.currentBalance);
  const hasHistory = goal.recentContributions.length > 0;
  const highlight = FUND_HIGHLIGHTS[TYPE_TINT[goal.type]];
  const rows = contributionsQuery.data?.data ?? [];
  const meta = contributionsQuery.data?.meta;

  return appShell(
    <div className="mx-auto max-w-4xl space-y-5">
      <Link
        to="/savings"
        className="inline-flex items-center gap-1.5 rounded-control px-1 py-1 text-[12.5px] font-semibold text-text-secondary transition-colors hover:text-navy-950"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Danh sách quỹ tiết kiệm
      </Link>

      <section
        aria-labelledby="savings-detail-heading"
        className={cn(
          'relative overflow-hidden rounded-card border p-4 shadow-card sm:p-6',
          highlight.border,
        )}
        style={{ backgroundImage: highlight.backgroundImage }}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 200 200"
          className="pointer-events-none absolute -right-12 -top-14 size-60 opacity-40"
        >
          {[88, 64, 40].map((radius) => (
            <circle
              key={radius}
              cx="100"
              cy="100"
              r={radius}
              fill="none"
              stroke={highlight.ringStroke}
              strokeWidth="2"
            />
          ))}
        </svg>

        <div className="relative">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={cn(
                    'rounded-pill border px-2 py-0.5 text-[10.5px] font-semibold',
                    highlight.chipTone,
                  )}
                >
                  {SAVINGS_GOAL_TYPE_LABELS[goal.type]}
                </span>
                <span
                  className={cn(
                    'rounded-pill border px-2 py-0.5 text-[10.5px] font-semibold',
                    statusBadgeClass(goal.status),
                  )}
                >
                  {SAVINGS_GOAL_STATUS_LABELS[goal.status]}
                </span>
              </div>
              <div className="mt-2 flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className={cn(
                    'flex size-10 shrink-0 items-center justify-center rounded-inner text-white shadow-[0_8px_18px_rgba(23,37,65,0.14)]',
                    highlight.iconBackground,
                  )}
                >
                  <PiggyBank className="size-5" strokeWidth={2} />
                </span>
                <h1
                  id="savings-detail-heading"
                  className="font-display text-[24px] font-bold leading-8 tracking-[-0.02em] text-navy-950 sm:text-[26px]"
                >
                  {goal.name}
                </h1>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-text-secondary">
                {goal.deadline
                  ? `Hạn ${formatDateDisplay(goal.deadline)} · ${formatDeadlineHint(goal.deadline, today)}`
                  : 'Không có hạn chót — tích lũy theo tốc độ của bạn.'}
              </p>
              {goal.annualGoal ? (
                <p className="mt-0.5 text-[12px] leading-5 text-text-secondary">
                  Thuộc mục tiêu năm:{' '}
                  <Link
                    to={`/goals?year=${goal.annualGoal.planYear}`}
                    className="font-semibold text-link-teal hover:underline"
                  >
                    {goal.annualGoal.title} · {goal.annualGoal.planYear}
                  </Link>
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setEntryDialog({ direction: 'CONTRIBUTE', contribution: null });
                }}
                disabled={goal.status !== 'ACTIVE'}
              >
                <ArrowDownToLine className="size-4" aria-hidden="true" />
                Nạp tiền
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  setEntryDialog({ direction: 'WITHDRAW', contribution: null });
                }}
                disabled={!canWithdraw}
                title={canWithdraw ? 'Rút tiền từ quỹ' : 'Quỹ chưa có số dư để rút'}
              >
                <ArrowUpFromLine className="size-4" aria-hidden="true" />
                Rút tiền
              </Button>
              <button
                type="button"
                onClick={() => {
                  setEditOpen(true);
                }}
                aria-label={`Sửa quỹ ${goal.name}`}
                className="flex size-9 items-center justify-center rounded-control text-text-secondary transition-colors hover:bg-white/70 hover:text-navy-950"
              >
                <Pencil className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(220px,280px)] lg:items-center">
            <div>
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-display text-[30px] font-extrabold leading-9 tracking-[-0.02em] text-navy-950 tabular-nums">
                  {formatVndMoney(goal.currentBalance)}
                </span>
                <span className="text-[13px] font-medium text-text-secondary tabular-nums">
                  / {formatVndMoney(goal.targetAmount)}
                </span>
              </p>
              <div
                role="progressbar"
                aria-label={`Tiến độ quỹ ${goal.name}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={barPct}
                className="mt-2.5 h-3 w-full overflow-hidden rounded-pill bg-white/75"
              >
                <div
                  className="h-full rounded-pill"
                  style={{
                    width: `${barPct}%`,
                    backgroundImage: `linear-gradient(90deg, ${highlight.barFrom} 0%, ${highlight.barTo} 100%)`,
                  }}
                />
              </div>
              <p className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[12px] leading-5 text-text-secondary">
                <span className="font-semibold text-navy-950">
                  {formatPercent(goal.progressPercent)}
                </span>
                <span>
                  {isPositiveMoney(goal.remainingAmount)
                    ? `Còn ${formatVndMoney(goal.remainingAmount)}`
                    : 'Đã đạt mục tiêu'}
                </span>
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[12px]">
              <div className="col-span-2 rounded-inner border border-white/75 bg-white/70 p-3">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-text-secondary">
                  Tài khoản tiết kiệm
                </p>
                <Link
                  to={`/accounts/${goal.linkedAccount.id}`}
                  className="mt-1 block truncate font-display text-[14px] font-bold text-navy-950 hover:underline"
                >
                  {goal.linkedAccount.name}
                </Link>
                <p className="text-[11.5px] text-text-secondary tabular-nums">
                  Số dư tài khoản {formatVndMoney(goal.linkedAccount.balance)}
                </p>
              </div>
              <div className="col-span-2 rounded-inner border border-white/75 bg-white/70 p-3">
                <div className="flex items-center gap-1">
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-text-secondary">
                    Cần mỗi tháng
                  </p>
                  <InfoTooltip label="Giải thích: Cần mỗi tháng" className="-my-1">
                    Số tiền còn thiếu chia đều cho số tháng từ tháng này đến tháng hạn chót (tính cả
                    hai tháng), làm tròn lên. Quỹ không có hạn chót thì không tính.
                  </InfoTooltip>
                </div>
                <p className="mt-1 font-display text-[14px] font-bold text-navy-950 tabular-nums">
                  {goal.monthlyNeeded === null
                    ? goal.deadline
                      ? 'Đã qua hạn'
                      : 'Không có hạn'
                    : goal.monthlyNeeded === '0.00'
                      ? 'Đã đủ mục tiêu'
                      : formatVndMoney(goal.monthlyNeeded)}
                </p>
              </div>
            </div>
          </div>

          {goal.notes ? (
            <p className="mt-4 rounded-inner border border-white/75 bg-white/65 px-3 py-2 text-[12px] leading-5 text-text-secondary">
              {goal.notes}
            </p>
          ) : null}
        </div>
      </section>

      <section
        aria-labelledby="savings-history-heading"
        className="rounded-card border border-border bg-card p-4 shadow-card sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2
              id="savings-history-heading"
              className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
            >
              Lịch sử nạp / rút
            </h2>
            <p className="text-[12px] leading-4 text-text-secondary">
              Mới nhất trước, kèm số dư quỹ sau mỗi giao dịch.
            </p>
          </div>
          {meta ? (
            <span className="rounded-pill border border-border bg-surface-subtle px-2.5 py-0.5 text-[11px] font-semibold text-text-secondary">
              {meta.total} giao dịch
            </span>
          ) : null}
        </div>

        {contributionsQuery.isError ? (
          <AlertBanner tone="danger" className="mt-4">
            {getApiErrorMessage(contributionsQuery.error, 'Không thể tải lịch sử nạp/rút.')}
          </AlertBanner>
        ) : !meta ? (
          <p className="mt-4 text-[12.5px] text-text-secondary">Đang tải lịch sử…</p>
        ) : meta.total === 0 ? (
          <TransactionsEmptyState
            className="mt-4"
            title="Chưa có giao dịch nào"
            description="Quỹ này chưa có khoản nạp hay rút nào. Bắt đầu bằng nút “Nạp tiền” để Milo cùng bạn theo dõi tiến độ nhé."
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
                  Nạp khoản đầu tiên
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left text-[12.5px]">
                <caption className="sr-only">Lịch sử nạp rút quỹ {goal.name}</caption>
                <thead>
                  <tr className="border-b border-border text-[10.5px] font-semibold uppercase tracking-[0.04em] text-text-tertiary">
                    <th scope="col" className="py-2 pr-3">
                      Ngày
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      Loại
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      Từ → Đến
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      Ghi chú
                    </th>
                    <th scope="col" className="py-2 pr-3 text-right">
                      Số tiền
                    </th>
                    <th scope="col" className="py-2 pr-3 text-right">
                      Số dư sau
                    </th>
                    <th scope="col" className="py-2 text-right">
                      <span className="sr-only">Thao tác</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const isContribution = row.direction === 'CONTRIBUTE';
                    const rowLabel = `${isContribution ? 'khoản nạp' : 'khoản rút'} ${formatVndMoney(row.amount)} ngày ${formatDateDisplay(row.contributionDate)}`;
                    return (
                      <tr key={row.id} className="border-b border-border last:border-0">
                        <td className="py-2.5 pr-3 text-text-secondary tabular-nums">
                          {formatDateDisplay(row.contributionDate)}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={cn(
                              'rounded-pill px-2 py-0.5 text-[10.5px] font-semibold',
                              isContribution
                                ? 'bg-success-bg text-success-text'
                                : 'bg-warning-bg text-warning-text',
                            )}
                          >
                            {isContribution ? 'Nạp tiền' : 'Rút tiền'}
                          </span>
                        </td>
                        <td className="max-w-[200px] truncate py-2.5 pr-3 text-text-secondary">
                          {row.fromAccount.name} → {row.toAccount.name}
                        </td>
                        <td className="max-w-[180px] truncate py-2.5 pr-3 text-text-secondary">
                          {row.note ?? '—'}
                        </td>
                        <td
                          className={cn(
                            'py-2.5 pr-3 text-right font-semibold tabular-nums',
                            isContribution ? 'text-success-text' : 'text-warning-text',
                          )}
                        >
                          {isContribution ? '+' : '−'}
                          {formatVndMoney(row.amount)}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-medium text-navy-950 tabular-nums">
                          {formatVndMoney(row.runningBalance)}
                        </td>
                        <td className="py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEntryDialog({ direction: row.direction, contribution: row });
                              }}
                              aria-label={`Sửa ${rowLabel}`}
                              className="flex size-8 items-center justify-center rounded-control text-text-secondary transition-colors hover:bg-surface-hover hover:text-navy-950"
                            >
                              <Pencil className="size-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setActionError(null);
                                setContributionToDelete(row);
                              }}
                              aria-label={`Xoá ${rowLabel}`}
                              className="flex size-8 items-center justify-center rounded-control text-text-secondary transition-colors hover:bg-danger-bg hover:text-danger-text"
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
                  Trang trước
                </Button>
                <span className="tabular-nums">
                  Trang {meta.page}/{meta.totalPages}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={page >= meta.totalPages}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Trang sau
                </Button>
              </div>
            ) : null}
          </>
        )}
      </section>

      <section className="flex flex-col gap-3 rounded-card border border-border bg-card p-4 shadow-card sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <h2 className="font-display text-[14px] font-bold leading-5 text-navy-950">
            Xoá quỹ tiết kiệm
          </h2>
          <p className="mt-0.5 text-[11.5px] leading-4 text-text-secondary">
            {hasHistory
              ? 'Quỹ đã có giao dịch nên không thể xoá. Bạn có thể đổi trạng thái sang “Đã đóng” để dừng nạp thêm.'
              : 'Quỹ chưa có giao dịch nên có thể xoá. Hành động này không thể hoàn tác.'}
          </p>
        </div>
        <Button
          type="button"
          variant="destructive"
          size="sm"
          disabled={hasHistory}
          onClick={() => {
            setActionError(null);
            setDeleteGoalOpen(true);
          }}
          className="shrink-0"
        >
          <Trash2 className="size-4" aria-hidden="true" />
          Xoá quỹ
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
              contribution ? 'Đã cập nhật giao dịch quỹ.' : contributionToast(direction, result),
            );
            if (reachedTarget(goal, result)) setCelebrationName(goal.name);
          }}
        />
      ) : null}

      {deleteGoalOpen ? (
        <Modal title="Xoá quỹ tiết kiệm?" onClose={() => setDeleteGoalOpen(false)}>
          {actionError ? (
            <AlertBanner tone="danger" role="alert" className="mb-3">
              {actionError}
            </AlertBanner>
          ) : null}
          <p className="text-sm leading-6 text-text-secondary">
            Bạn có chắc muốn xoá quỹ{' '}
            <span className="font-semibold text-navy-950">“{goal.name}”</span>? Quỹ sẽ được gỡ khỏi
            mục tiêu năm liên kết và không thể khôi phục.
          </p>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={() => setDeleteGoalOpen(false)}>
              Giữ lại
            </Button>
            <Button type="button" variant="destructive" onClick={() => void handleDeleteGoal()}>
              Xoá quỹ
            </Button>
          </div>
        </Modal>
      ) : null}

      {contributionToDelete ? (
        <Modal title="Xoá giao dịch quỹ?" onClose={() => setContributionToDelete(null)}>
          {actionError ? (
            <AlertBanner tone="danger" role="alert" className="mb-3">
              {actionError}
            </AlertBanner>
          ) : null}
          <p className="text-sm leading-6 text-text-secondary">
            Xoá {contributionToDelete.direction === 'CONTRIBUTE' ? 'khoản nạp' : 'khoản rút'}{' '}
            <span className="font-semibold text-navy-950">
              {formatVndMoney(contributionToDelete.amount)}
            </span>{' '}
            ngày {formatDateDisplay(contributionToDelete.contributionDate)}? Lệnh chuyển khoản đi
            kèm cũng bị xoá và số dư quỹ được tính lại.
          </p>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={() => setContributionToDelete(null)}>
              Giữ lại
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void handleDeleteContribution()}
            >
              Xoá giao dịch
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
