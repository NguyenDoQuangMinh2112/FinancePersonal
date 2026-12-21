import { useEffect, useState, type ReactNode } from 'react';
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpFromLine,
  Pencil,
  PiggyBank,
  Trash2,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/auth-context';
import { dashboardDemoData } from '@/features/dashboard/demo-data';
import { formatVnd } from '@/features/dashboard/format';
import { SavingsGoalCelebrationModal } from '@/features/milo/SavingsGoalCelebrationModal';
import { TransactionsEmptyState } from '@/features/milo/TransactionsEmptyState';
import { cn } from '@/lib/utils';
import {
  buildSavingsHistory,
  calculateSavingsGoalProgress,
  savingsGoalBalance,
  todayDateKey,
} from './goal-calculations';
import { formatDateShortVi, formatDeadlineHint } from './format';
import { Modal } from './components/Modal';
import { SavingsEntryDialog } from './components/SavingsEntryDialog';
import { SavingsGoalFormDialog } from './components/SavingsGoalFormDialog';
import { Toast } from './components/Toast';
import { createPreviewId } from './ids';
import {
  SAVINGS_GOAL_STATUS_LABELS,
  SAVINGS_GOAL_TYPE_LABELS,
  type SavingsEntry,
  type SavingsEntryKind,
  type SavingsGoal,
  type SavingsGoalType,
} from './types';
import { useGoals } from './useGoals';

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

/** Each fund type gets its own hero tint so detail pages read at a glance. */
const FUND_HIGHLIGHTS: Record<SavingsGoalType, FundHighlight> = {
  EMERGENCY: {
    border: 'border-[#bfe7d8]',
    backgroundImage:
      'radial-gradient(360px 200px at 92% 0%, rgba(53, 185, 151, 0.3), transparent 70%), linear-gradient(120deg, #e2f8ef 0%, #f1fcf7 55%, #e8f3ff 100%)',
    iconBackground: 'bg-[linear-gradient(140deg,#35b997_0%,#0e9384_100%)]',
    ringStroke: '#9adcc8',
    barFrom: '#35b997',
    barTo: '#0e9384',
    chipTone: 'border-[#bfe7d8] bg-white/70 text-success-text',
  },
  TRAVEL: {
    border: 'border-[#c8dafc]',
    backgroundImage:
      'radial-gradient(360px 200px at 92% 0%, rgba(79, 125, 243, 0.26), transparent 70%), linear-gradient(120deg, #e4edff 0%, #f1f6ff 55%, #eef9ff 100%)',
    iconBackground: 'bg-[linear-gradient(140deg,#4f7df3_0%,#3559c7_100%)]',
    ringStroke: '#a9c2fb',
    barFrom: '#4f7df3',
    barTo: '#3559c7',
    chipTone: 'border-[#c8dafc] bg-white/70 text-info-text',
  },
  PURCHASE: {
    border: 'border-[#e2d5fb]',
    backgroundImage:
      'radial-gradient(360px 200px at 92% 0%, rgba(167, 139, 250, 0.28), transparent 70%), linear-gradient(120deg, #f0eaff 0%, #f8f4ff 55%, #fff2e9 100%)',
    iconBackground: 'bg-[linear-gradient(140deg,#a78bfa_0%,#7c5cf0_100%)]',
    ringStroke: '#cdbdf8',
    barFrom: '#a78bfa',
    barTo: '#7c5cf0',
    chipTone: 'border-[#e2d5fb] bg-white/70 text-[#5b4bc4]',
  },
  GENERAL: {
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

/**
 * `/savings/:id` — one fund with balance, pace, contribution/withdrawal history
 * and quick actions. Withdrawals are capped at the current goal balance.
 */
export function SavingsDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data, save } = useGoals();
  const today = todayDateKey();

  const [editOpen, setEditOpen] = useState(false);
  const [entryDialog, setEntryDialog] = useState<SavingsEntryKind | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [celebrationGoal, setCelebrationGoal] = useState<SavingsGoal | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const goal = data.savingsGoals.find((entry) => entry.id === id) ?? null;
  const progress = goal ? calculateSavingsGoalProgress(goal, data.entries, today) : null;
  const history = goal ? buildSavingsHistory(goal.id, data.entries) : [];
  const linkedAnnualGoal = goal
    ? (data.annualGoals.find((entry) => entry.id === goal.linkedAnnualGoalId) ?? null)
    : null;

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

  const handleSaveGoal = (nextGoal: SavingsGoal) => {
    save({
      ...data,
      savingsGoals: data.savingsGoals.map((entry) => (entry.id === nextGoal.id ? nextGoal : entry)),
    });
    setEditOpen(false);
    notify('Đã cập nhật quỹ tiết kiệm.');
  };

  const handleEntrySubmit = (input: { amount: number; date: string; note?: string }) => {
    if (!goal || !entryDialog) return;
    if (entryDialog === 'WITHDRAW' && input.amount > (progress?.balance ?? 0)) {
      notify('Số tiền rút vượt quá số dư hiện tại của quỹ.');
      return;
    }
    const entry: SavingsEntry = {
      id: createPreviewId('entry'),
      goalId: goal.id,
      kind: entryDialog,
      amount: input.amount,
      date: input.date,
      ...(input.note ? { note: input.note } : {}),
      createdAt: new Date().toISOString(),
    };
    const nextEntries = [...data.entries, entry];
    const previousBalance = savingsGoalBalance(goal.id, data.entries);
    save({ ...data, entries: nextEntries });
    setEntryDialog(null);

    const nextBalance = savingsGoalBalance(goal.id, nextEntries);
    if (
      entryDialog === 'CONTRIBUTE' &&
      previousBalance < goal.targetAmount &&
      nextBalance >= goal.targetAmount
    ) {
      setCelebrationGoal(goal);
      notify(`Đã nạp ${formatVnd(input.amount)} và đạt mục tiêu quỹ “${goal.name}”!`);
      return;
    }
    notify(
      entryDialog === 'CONTRIBUTE'
        ? `Đã nạp ${formatVnd(input.amount)} vào quỹ.`
        : `Đã rút ${formatVnd(input.amount)} khỏi quỹ.`,
    );
  };

  const handleDelete = () => {
    if (!goal || history.length > 0) return;
    save({
      ...data,
      savingsGoals: data.savingsGoals.filter((entry) => entry.id !== goal.id),
      annualGoals: data.annualGoals.map((entry) =>
        entry.kind === 'AMOUNT'
          ? {
              ...entry,
              linkedSavingsGoalIds: entry.linkedSavingsGoalIds.filter(
                (goalId) => goalId !== goal.id,
              ),
            }
          : entry,
      ),
    });
    navigate('/savings', { replace: true });
  };

  const appShell = (children: ReactNode) => (
    <AppShell
      profile={{ displayName: user?.displayName ?? dashboardDemoData.profile.displayName }}
      asOfDate={dashboardDemoData.asOfDate}
      notifications={dashboardDemoData.notifications}
      notify={notify}
    >
      {children}
    </AppShell>
  );

  if (!goal || !progress) {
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

  const barPct = Math.min(100, progress.progressPct);
  const newestFirst = history.slice().reverse();
  const canWithdraw = progress.balance > 0;
  const highlight = FUND_HIGHLIGHTS[goal.type];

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
          <circle
            cx="100"
            cy="100"
            r="88"
            fill="none"
            stroke={highlight.ringStroke}
            strokeWidth="2"
          />
          <circle
            cx="100"
            cy="100"
            r="64"
            fill="none"
            stroke={highlight.ringStroke}
            strokeWidth="2"
          />
          <circle
            cx="100"
            cy="100"
            r="40"
            fill="none"
            stroke={highlight.ringStroke}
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
                    highlight.chipTone,
                  )}
                >
                  {SAVINGS_GOAL_TYPE_LABELS[goal.type]}
                </span>
                <span className="rounded-pill border border-success/30 bg-success-bg px-2 py-0.5 text-[10.5px] font-semibold text-success-text">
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
                  ? `Hạn ${formatDateShortVi(goal.deadline)} · ${formatDeadlineHint(goal.deadline, today)}`
                  : 'Không có hạn chót — tích lũy theo tốc độ của bạn.'}
              </p>
              {linkedAnnualGoal ? (
                <p className="mt-0.5 text-[12px] leading-5 text-text-secondary">
                  Thuộc mục tiêu năm: {linkedAnnualGoal.title} · {linkedAnnualGoal.year}
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setEntryDialog('CONTRIBUTE');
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
                  setEntryDialog('WITHDRAW');
                }}
                disabled={!canWithdraw || goal.status !== 'ACTIVE'}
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
                  {formatVnd(progress.balance)}
                </span>
                <span className="text-[13px] font-medium text-text-secondary tabular-nums">
                  / {formatVnd(progress.target)}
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
                <span className="font-semibold text-navy-950">{progress.progressPct}%</span>
                <span>
                  {progress.remaining === 0
                    ? 'Đã đạt mục tiêu'
                    : `Còn ${formatVnd(progress.remaining)}`}
                </span>
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[12px]">
              <div className="rounded-inner border border-white/75 bg-white/70 p-3">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-text-tertiary">
                  Đã nạp
                </p>
                <p className="mt-1 font-display text-[14px] font-bold text-success-text tabular-nums">
                  {formatVnd(progress.contributed)}
                </p>
              </div>
              <div className="rounded-inner border border-white/75 bg-white/70 p-3">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-text-tertiary">
                  Đã rút
                </p>
                <p className="mt-1 font-display text-[14px] font-bold text-warning-text tabular-nums">
                  {formatVnd(progress.withdrawn)}
                </p>
              </div>
              <div className="col-span-2 rounded-inner border border-white/75 bg-white/70 p-3">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-text-tertiary">
                  Cần mỗi tháng
                </p>
                <p className="mt-1 font-display text-[14px] font-bold text-navy-950 tabular-nums">
                  {progress.monthlyNeeded === null
                    ? 'Không có hạn chót'
                    : progress.monthlyNeeded === 0
                      ? 'Đã đủ mục tiêu'
                      : formatVnd(progress.monthlyNeeded)}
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
              Số dư sau mỗi giao dịch, tính theo thứ tự thời gian.
            </p>
          </div>
          <span className="rounded-pill border border-border bg-surface-subtle px-2.5 py-0.5 text-[11px] font-semibold text-text-secondary">
            {history.length} giao dịch
          </span>
        </div>

        {newestFirst.length === 0 ? (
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
                    setEntryDialog('CONTRIBUTE');
                  }}
                >
                  <ArrowDownToLine className="size-4" aria-hidden="true" />
                  Nạp khoản đầu tiên
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[620px] border-collapse text-left text-[12.5px]">
              <caption className="sr-only">Lịch sử nạp rút quỹ {goal.name}</caption>
              <thead>
                <tr className="border-b border-border text-[10.5px] font-semibold uppercase tracking-[0.04em] text-text-tertiary">
                  <th scope="col" className="py-2 pr-3">
                    Ngày
                  </th>
                  <th scope="col" className="py-2 pr-3">
                    Loại
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right">
                    Số tiền
                  </th>
                  <th scope="col" className="py-2 pr-3">
                    Ghi chú
                  </th>
                  <th scope="col" className="py-2 text-right">
                    Số dư sau
                  </th>
                </tr>
              </thead>
              <tbody>
                {newestFirst.map((row) => (
                  <tr key={row.id} className="border-b border-border last:border-0">
                    <td className="py-2.5 pr-3 text-text-secondary tabular-nums">
                      {formatDateShortVi(row.date)}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={cn(
                          'rounded-pill px-2 py-0.5 text-[10.5px] font-semibold',
                          row.kind === 'CONTRIBUTE'
                            ? 'bg-success-bg text-success-text'
                            : 'bg-warning-bg text-warning-text',
                        )}
                      >
                        {row.kind === 'CONTRIBUTE' ? 'Nạp' : 'Rút'}
                      </span>
                    </td>
                    <td
                      className={cn(
                        'py-2.5 pr-3 text-right font-semibold tabular-nums',
                        row.kind === 'CONTRIBUTE' ? 'text-success-text' : 'text-warning-text',
                      )}
                    >
                      {row.kind === 'CONTRIBUTE' ? '+' : '−'}
                      {formatVnd(row.amount)}
                    </td>
                    <td className="max-w-[220px] truncate py-2.5 pr-3 text-text-secondary">
                      {row.note ?? '—'}
                    </td>
                    <td className="py-2.5 text-right font-medium text-navy-950 tabular-nums">
                      {formatVnd(row.balanceAfter)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3 rounded-card border border-border bg-card p-4 shadow-card sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <h2 className="font-display text-[14px] font-bold leading-5 text-navy-950">
            Xoá quỹ tiết kiệm
          </h2>
          <p className="mt-0.5 text-[11.5px] leading-4 text-text-secondary">
            {history.length === 0
              ? 'Quỹ chưa có giao dịch nên có thể xoá. Hành động này không thể hoàn tác.'
              : 'Quỹ đã có giao dịch nên không thể xoá. Bạn có thể đổi trạng thái sang “Đã đóng” để dừng nạp thêm.'}
          </p>
        </div>
        <Button
          type="button"
          variant="destructive"
          size="sm"
          disabled={history.length > 0}
          onClick={() => {
            setDeleteOpen(true);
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
          annualGoals={data.annualGoals}
          onClose={() => {
            setEditOpen(false);
          }}
          onSubmit={handleSaveGoal}
        />
      ) : null}

      {entryDialog ? (
        <SavingsEntryDialog
          goal={goal}
          kind={entryDialog}
          balance={progress.balance}
          onClose={() => {
            setEntryDialog(null);
          }}
          onSubmit={handleEntrySubmit}
        />
      ) : null}

      {deleteOpen ? (
        <Modal title="Xoá quỹ tiết kiệm?" onClose={() => setDeleteOpen(false)}>
          <p className="text-sm leading-6 text-text-secondary">
            Bạn có chắc muốn xoá quỹ{' '}
            <span className="font-semibold text-navy-950">“{goal.name}”</span>? Quỹ sẽ được gỡ khỏi
            mục tiêu năm liên kết và không thể khôi phục.
          </p>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={() => setDeleteOpen(false)}>
              Giữ lại
            </Button>
            <Button type="button" variant="destructive" onClick={handleDelete}>
              Xoá quỹ
            </Button>
          </div>
        </Modal>
      ) : null}

      {celebrationGoal ? (
        <SavingsGoalCelebrationModal
          goalName={celebrationGoal.name}
          targetAmount={celebrationGoal.targetAmount}
          onClose={() => {
            setCelebrationGoal(null);
          }}
        />
      ) : null}

      <Toast message={toast?.message ?? null} />
    </div>,
  );
}
