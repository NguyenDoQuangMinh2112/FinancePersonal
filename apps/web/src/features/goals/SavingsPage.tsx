import { useEffect, useMemo, useState } from 'react';
import { PiggyBank, Plus } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/auth-context';
import { dashboardDemoData } from '@/features/dashboard/demo-data';
import { formatVnd } from '@/features/dashboard/format';
import { SavingsGoalCelebrationModal } from '@/features/milo/SavingsGoalCelebrationModal';
import {
  calculateSavingsGoalProgress,
  savingsGoalBalance,
  summarizeSavingsGoals,
  todayDateKey,
} from './goal-calculations';
import { SavingsEntryDialog } from './components/SavingsEntryDialog';
import { SavingsGoalCard } from './components/SavingsGoalCard';
import { SavingsGoalFormDialog } from './components/SavingsGoalFormDialog';
import { SummaryTile } from './components/SummaryTile';
import { Toast } from './components/Toast';
import { createPreviewId } from './ids';
import type { SavingsEntry, SavingsEntryKind, SavingsGoal, SavingsGoalStatus } from './types';
import { useGoals } from './useGoals';

interface ToastState {
  id: number;
  message: string;
}

const STATUS_RANK: Record<SavingsGoalStatus, number> = {
  ACTIVE: 0,
  ACHIEVED: 1,
  PAUSED: 2,
  CANCELLED: 3,
};

/**
 * `/savings` — savings funds with target progress and quick contributions.
 * Detail, contribution history and withdrawals live on `/savings/:id`.
 */
export function SavingsPage() {
  const { user } = useAuth();
  const { data, save } = useGoals();
  const today = todayDateKey();

  const [dialog, setDialog] = useState<{ goal: SavingsGoal | null } | null>(null);
  const [entryDialog, setEntryDialog] = useState<{
    goal: SavingsGoal;
    kind: SavingsEntryKind;
  } | null>(null);
  const [celebrationGoal, setCelebrationGoal] = useState<SavingsGoal | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    document.title = 'Tiết kiệm · FinMate';
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const notify = (message: string) => {
    setToast((current) => ({ id: (current?.id ?? 0) + 1, message }));
  };

  const summary = useMemo(
    () => summarizeSavingsGoals(data.savingsGoals, data.entries, today),
    [data.savingsGoals, data.entries, today],
  );

  const sortedGoals = useMemo(
    () =>
      data.savingsGoals
        .slice()
        .sort(
          (a, b) =>
            STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
            (a.deadline ?? '9999-12-31').localeCompare(b.deadline ?? '9999-12-31') ||
            a.name.localeCompare(b.name),
        ),
    [data.savingsGoals],
  );

  const handleSaveGoal = (goal: SavingsGoal) => {
    const exists = data.savingsGoals.some((entry) => entry.id === goal.id);
    const savingsGoals = exists
      ? data.savingsGoals.map((entry) => (entry.id === goal.id ? goal : entry))
      : [...data.savingsGoals, goal];
    save({ ...data, savingsGoals });
    setDialog(null);
    notify(exists ? 'Đã cập nhật quỹ tiết kiệm.' : 'Đã tạo quỹ tiết kiệm mới.');
  };

  const handleEntrySubmit = (input: { amount: number; date: string; note?: string }) => {
    if (!entryDialog) return;
    const { goal, kind } = entryDialog;
    const entry: SavingsEntry = {
      id: createPreviewId('entry'),
      goalId: goal.id,
      kind,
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
      kind === 'CONTRIBUTE' &&
      previousBalance < goal.targetAmount &&
      nextBalance >= goal.targetAmount
    ) {
      setCelebrationGoal(goal);
      notify(`Đã nạp ${formatVnd(input.amount)} và đạt mục tiêu quỹ "${goal.name}"!`);
      return;
    }
    notify(
      kind === 'CONTRIBUTE'
        ? `Đã nạp ${formatVnd(input.amount)} vào “${goal.name}”.`
        : `Đã rút ${formatVnd(input.amount)} từ “${goal.name}”.`,
    );
  };

  return (
    <AppShell
      profile={{ displayName: user?.displayName ?? dashboardDemoData.profile.displayName }}
      asOfDate={dashboardDemoData.asOfDate}
      notifications={dashboardDemoData.notifications}
      notify={notify}
    >
      <div className="mx-auto max-w-5xl space-y-5">
        <section
          aria-labelledby="savings-page-heading"
          className="relative overflow-hidden rounded-card border border-[#bfe7d8] p-5 shadow-card sm:p-6"
          style={{
            backgroundImage:
              'radial-gradient(360px 220px at 90% 0%, rgba(53, 185, 151, 0.3), transparent 70%), radial-gradient(320px 200px at 0% 100%, rgba(79, 125, 243, 0.14), transparent 72%), linear-gradient(120deg, #e2f8ef 0%, #f1fcf7 52%, #ebf3ff 100%)',
          }}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 220 220"
            className="pointer-events-none absolute -bottom-16 -right-12 size-60 opacity-50"
          >
            <circle cx="110" cy="110" r="96" fill="none" stroke="#9adcc8" strokeWidth="2" />
            <circle cx="110" cy="110" r="72" fill="none" stroke="#b5e7d7" strokeWidth="2" />
            <circle cx="110" cy="110" r="48" fill="none" stroke="#8fd0e8" strokeWidth="2" />
            <circle cx="110" cy="110" r="14" fill="#35b997" />
          </svg>

          <div className="relative grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(250px,320px)] lg:items-center">
            <div>
              <div className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className="flex size-12 shrink-0 items-center justify-center rounded-inner bg-[linear-gradient(140deg,#35b997_0%,#0e9384_100%)] text-white shadow-[0_10px_22px_rgba(14,147,132,0.28)]"
                >
                  <PiggyBank className="size-6" strokeWidth={2} />
                </span>
                <div>
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-success-text">
                    Sổ tiết kiệm
                  </p>
                  <h1
                    id="savings-page-heading"
                    className="mt-0.5 font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[28px]"
                  >
                    Tiết kiệm
                  </h1>
                  <p className="mt-0.5 max-w-[520px] text-sm leading-5 text-text-secondary">
                    Các quỹ tiết kiệm, tiến độ và lịch sử nạp/rút — tách biệt với chi tiêu.
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  onClick={() => {
                    setDialog({ goal: null });
                  }}
                >
                  <Plus className="size-4" aria-hidden="true" />
                  Tạo quỹ tiết kiệm
                </Button>
                <span className="inline-flex items-center rounded-pill border border-[#bfe7d8] bg-white/70 px-3 py-1.5 text-[11px] font-medium text-success-text">
                  Khoản nạp không tính là chi tiêu
                </span>
              </div>
            </div>

            <div className="rounded-inner border border-white/75 bg-white/70 p-4 backdrop-blur-sm">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-success-text">
                Tổng đã tích lũy
              </p>
              <p className="mt-0.5 font-display text-[28px] font-extrabold leading-9 tracking-[-0.02em] text-navy-950 tabular-nums">
                {formatVnd(summary.balance)}
              </p>
              <div
                role="progressbar"
                aria-label="Tiến độ chung các quỹ tiết kiệm"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.min(100, summary.progressPct)}
                className="mt-3 h-2.5 w-full overflow-hidden rounded-pill bg-white/80"
              >
                <div
                  className="h-full rounded-pill bg-[linear-gradient(90deg,var(--mint-400)_0%,var(--success)_100%)]"
                  style={{ width: `${Math.min(100, summary.progressPct)}%` }}
                />
              </div>
              <p className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11.5px] leading-4 text-text-secondary">
                <span className="font-semibold text-navy-950">{summary.progressPct}%</span>
                <span>Còn {formatVnd(Math.max(0, summary.target - summary.balance))}</span>
              </p>
            </div>
          </div>
        </section>

        <section aria-label="Tổng quan tiết kiệm" className="grid gap-4 sm:grid-cols-3">
          <SummaryTile
            tone="savings"
            label="Quỹ đang theo dõi"
            value={String(summary.activeCount)}
            hint="Quỹ đang tích luỹ hoặc đã đạt."
          />
          <SummaryTile
            tone="savings"
            label="Tổng mục tiêu"
            value={formatVnd(summary.target)}
            hint="Chỉ tính quỹ đang tích luỹ hoặc đã đạt."
          />
          <SummaryTile
            tone="savings"
            label="Còn thiếu"
            value={formatVnd(Math.max(0, summary.target - summary.balance))}
            hint="Phần còn lại để hoàn thành tất cả quỹ."
          />
        </section>

        {sortedGoals.length === 0 ? (
          <section
            aria-labelledby="savings-empty-heading"
            className="rounded-card border border-border bg-card px-6 py-10 text-center shadow-card"
          >
            <span
              aria-hidden="true"
              className="mx-auto flex size-12 items-center justify-center rounded-inner bg-success-bg text-success-text"
            >
              <PiggyBank className="size-6" strokeWidth={2} />
            </span>
            <h2
              id="savings-empty-heading"
              className="mt-3 font-display text-[18px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
            >
              Chưa có quỹ tiết kiệm nào
            </h2>
            <p className="mx-auto mt-1 max-w-[460px] text-[12.5px] leading-5 text-text-secondary">
              Tạo quỹ cho mục tiêu khẩn cấp, du lịch hoặc mua sắm. Các khoản nạp vào quỹ không bị
              tính là chi tiêu.
            </p>
            <Button
              type="button"
              className="mt-4"
              onClick={() => {
                setDialog({ goal: null });
              }}
            >
              <Plus className="size-4" aria-hidden="true" />
              Tạo quỹ đầu tiên
            </Button>
          </section>
        ) : (
          <section aria-label="Danh sách quỹ tiết kiệm" className="grid gap-4 md:grid-cols-2">
            {sortedGoals.map((goal) => (
              <SavingsGoalCard
                key={goal.id}
                goal={goal}
                progress={calculateSavingsGoalProgress(goal, data.entries, today)}
                linkedAnnualGoal={
                  data.annualGoals.find((entry) => entry.id === goal.linkedAnnualGoalId) ?? null
                }
                today={today}
                onContribute={() => {
                  setEntryDialog({ goal, kind: 'CONTRIBUTE' });
                }}
                onEdit={() => {
                  setDialog({ goal });
                }}
              />
            ))}
          </section>
        )}

        <p className="flex items-start gap-2 rounded-card border border-border bg-surface-subtle px-4 py-3 text-[12px] leading-5 text-text-secondary">
          <PiggyBank className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
          <span>
            Bản xem trước: khoản nạp/rút được lưu trên trình duyệt này và chưa tạo giao dịch chuyển
            khoản thật. Mở chi tiết một quỹ để xem lịch sử và rút tiền.
          </span>
        </p>
      </div>

      {dialog ? (
        <SavingsGoalFormDialog
          goal={dialog.goal}
          annualGoals={data.annualGoals}
          onClose={() => {
            setDialog(null);
          }}
          onSubmit={handleSaveGoal}
        />
      ) : null}

      {entryDialog ? (
        <SavingsEntryDialog
          goal={entryDialog.goal}
          kind={entryDialog.kind}
          balance={savingsGoalBalance(entryDialog.goal.id, data.entries)}
          onClose={() => {
            setEntryDialog(null);
          }}
          onSubmit={handleEntrySubmit}
        />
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
    </AppShell>
  );
}
