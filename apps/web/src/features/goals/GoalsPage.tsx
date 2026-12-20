import { useEffect, useMemo, useState } from 'react';
import { PiggyBank, Plus, Target } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/features/auth/auth-context';
import { dashboardDemoData } from '@/features/dashboard/demo-data';
import { formatVnd } from '@/features/dashboard/format';
import {
  calculateAnnualGoalProgress,
  summarizeAnnualGoals,
  todayDateKey,
} from './goal-calculations';
import { GoalCard } from './components/GoalCard';
import { GoalFormDialog } from './components/GoalFormDialog';
import { Modal } from './components/Modal';
import { ProgressRing } from './components/ProgressRing';
import { SummaryTile } from './components/SummaryTile';
import { Toast } from './components/Toast';
import { PLAN_YEARS, PREVIEW_PLAN_YEAR, type AnnualGoal, type AnnualGoalStatus } from './types';
import { useGoals } from './useGoals';

interface ToastState {
  id: number;
  message: string;
}

const STATUS_RANK: Record<AnnualGoalStatus, number> = {
  ACTIVE: 0,
  ACHIEVED: 1,
  PAUSED: 2,
  CANCELLED: 3,
};

/**
 * `/goals` — annual goals for one plan year. Amount goals derive progress from
 * net contributions to linked savings goals; count goals are updated manually.
 */
export function GoalsPage() {
  const { user } = useAuth();
  const { data, save } = useGoals();
  const [searchParams, setSearchParams] = useSearchParams();
  const yearParam = Number(searchParams.get('year'));
  const year = PLAN_YEARS.includes(yearParam) ? yearParam : PREVIEW_PLAN_YEAR;
  const today = todayDateKey();

  const [dialog, setDialog] = useState<{ goal: AnnualGoal | null } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AnnualGoal | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    document.title = 'Mục tiêu năm · FinMate';
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const notify = (message: string) => {
    setToast((current) => ({ id: (current?.id ?? 0) + 1, message }));
  };

  const yearGoals = useMemo(
    () =>
      data.annualGoals
        .filter((goal) => goal.year === year)
        .slice()
        .sort(
          (a, b) =>
            STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
            a.deadline.localeCompare(b.deadline) ||
            a.title.localeCompare(b.title),
        ),
    [data.annualGoals, year],
  );

  const summary = useMemo(
    () => summarizeAnnualGoals(yearGoals, data.entries, today),
    [yearGoals, data.entries, today],
  );

  const handleYearChange = (value: string) => {
    const params = new URLSearchParams(searchParams);
    params.set('year', value);
    setSearchParams(params, { replace: true });
  };

  const handleSaveGoal = (goal: AnnualGoal) => {
    const exists = data.annualGoals.some((entry) => entry.id === goal.id);
    const annualGoals = exists
      ? data.annualGoals.map((entry) => (entry.id === goal.id ? goal : entry))
      : [...data.annualGoals, goal];
    save({ ...data, annualGoals });
    setDialog(null);
    notify(exists ? 'Đã cập nhật mục tiêu.' : 'Đã thêm mục tiêu mới.');
  };

  const handleDelete = () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    save({
      ...data,
      annualGoals: data.annualGoals.filter((goal) => goal.id !== id),
      savingsGoals: data.savingsGoals.map((goal) =>
        goal.linkedAnnualGoalId === id ? { ...goal, linkedAnnualGoalId: null } : goal,
      ),
    });
    setDeleteTarget(null);
    notify('Đã xoá mục tiêu và gỡ liên kết khỏi các quỹ tiết kiệm.');
  };

  const handleIncrement = (goal: AnnualGoal) => {
    if (goal.kind !== 'COUNT' || goal.currentCount >= goal.targetCount) return;
    const nextCount = goal.currentCount + 1;
    save({
      ...data,
      annualGoals: data.annualGoals.map((entry) =>
        entry.id === goal.id && entry.kind === 'COUNT'
          ? { ...entry, currentCount: nextCount }
          : entry,
      ),
    });
    notify(
      nextCount >= goal.targetCount
        ? `Đã đạt mục tiêu “${goal.title}”!`
        : `Đã ghi nhận thêm 1 lần cho “${goal.title}”.`,
    );
  };

  const handleToggleAchieved = (goal: AnnualGoal) => {
    const nextStatus: AnnualGoalStatus = goal.status === 'ACHIEVED' ? 'ACTIVE' : 'ACHIEVED';
    save({
      ...data,
      annualGoals: data.annualGoals.map((entry) =>
        entry.id === goal.id ? { ...entry, status: nextStatus } : entry,
      ),
    });
    notify(
      nextStatus === 'ACHIEVED'
        ? `Đã đánh dấu “${goal.title}” là hoàn thành.`
        : `Đã mở lại mục tiêu “${goal.title}”.`,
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
          aria-labelledby="goals-page-heading"
          className="relative overflow-hidden rounded-card border border-[#dcd6ff] p-5 shadow-card sm:p-6"
          style={{
            backgroundImage:
              'radial-gradient(420px 220px at 92% 8%, rgba(167, 139, 250, 0.34), transparent 68%), radial-gradient(340px 200px at 4% 100%, rgba(245, 165, 36, 0.16), transparent 70%), linear-gradient(115deg, #eef1ff 0%, #f3eeff 48%, #fff5ea 100%)',
          }}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 200 200"
            className="pointer-events-none absolute -right-10 -top-12 size-56 opacity-45"
          >
            <circle cx="100" cy="100" r="88" fill="none" stroke="#b9adfa" strokeWidth="2" />
            <circle cx="100" cy="100" r="64" fill="none" stroke="#c9c0fc" strokeWidth="2" />
            <circle cx="100" cy="100" r="40" fill="none" stroke="#f5c48a" strokeWidth="2" />
            <circle cx="100" cy="100" r="10" fill="#a78bfa" />
          </svg>

          <div className="relative grid gap-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-pill border border-[#d3ccff] bg-white/75 px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#5b4bc4]">
                <Target className="size-3.5" aria-hidden="true" />
                Kế hoạch năm {year}
              </span>
              <h1
                id="goals-page-heading"
                className="mt-2 font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[28px]"
              >
                Mục tiêu năm
              </h1>
              <p className="mt-0.5 max-w-[520px] text-sm leading-5 text-text-secondary">
                Đích đến theo năm và tiến độ tích lũy thực tế từ các quỹ tiết kiệm.
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Select
                  aria-label="Chọn năm mục tiêu"
                  value={String(year)}
                  onChange={(event) => {
                    handleYearChange(event.target.value);
                  }}
                  wrapperClassName="w-[124px]"
                >
                  {PLAN_YEARS.map((option) => (
                    <option key={option} value={option}>
                      Năm {option}
                    </option>
                  ))}
                </Select>
                <Button
                  type="button"
                  onClick={() => {
                    setDialog({ goal: null });
                  }}
                >
                  <Plus className="size-4" aria-hidden="true" />
                  Thêm mục tiêu
                </Button>
              </div>
            </div>

            <div className="flex items-center gap-4 rounded-inner border border-white/70 bg-white/55 p-3 pr-5 backdrop-blur-sm">
              <ProgressRing
                pct={summary.progressPct}
                label={`Tiến độ chung mục tiêu năm ${year}`}
                from="#7c5cf0"
                to="#f5a524"
                trackColor="rgba(255, 255, 255, 0.85)"
                size={104}
                strokeWidth={9}
              >
                <span className="font-display text-[24px] font-extrabold leading-none text-navy-950 tabular-nums">
                  {summary.progressPct}%
                </span>
                <span className="mt-0.5 text-[9.5px] font-semibold uppercase tracking-[0.06em] text-text-secondary">
                  cả năm {year}
                </span>
              </ProgressRing>
              <div className="min-w-0">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#5b4bc4]">
                  Đã tích lũy
                </p>
                <p className="mt-0.5 font-display text-[18px] font-extrabold leading-6 tracking-[-0.015em] text-navy-950 tabular-nums">
                  {formatVnd(summary.saved)}
                </p>
                <p className="mt-1 text-[11.5px] leading-4 text-text-secondary">
                  {summary.achievedCount}/{summary.goalCount} mục tiêu đã đạt
                </p>
              </div>
            </div>
          </div>
        </section>

        <section
          aria-label={`Tổng quan mục tiêu năm ${year}`}
          className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          <SummaryTile
            tone="goals"
            label="Mục tiêu đang theo"
            value={String(summary.goalCount)}
            hint={`${summary.achievedCount} mục tiêu đã đạt`}
          />
          <SummaryTile
            tone="goals"
            label="Tổng mục tiêu tiền"
            value={formatVnd(summary.target)}
            hint="Chỉ tính mục tiêu theo số tiền đang thực hiện hoặc đã đạt."
          />
          <SummaryTile
            tone="goals"
            label="Đã tích lũy"
            value={formatVnd(summary.saved)}
            hint="Tổng nạp ròng từ các quỹ liên kết."
          />
          <SummaryTile
            tone="goals"
            label="Còn thiếu"
            value={formatVnd(summary.remaining)}
            hint="Phần còn lại để chạm đích cả năm."
          />
        </section>

        {yearGoals.length === 0 ? (
          <section
            aria-labelledby="goals-empty-heading"
            className="rounded-card border border-border bg-card px-6 py-10 text-center shadow-card"
          >
            <span
              aria-hidden="true"
              className="mx-auto flex size-12 items-center justify-center rounded-inner bg-info-bg text-primary"
            >
              <Target className="size-6" strokeWidth={2} />
            </span>
            <h2
              id="goals-empty-heading"
              className="mt-3 font-display text-[18px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
            >
              Chưa có mục tiêu nào cho năm {year}
            </h2>
            <p className="mx-auto mt-1 max-w-[460px] text-[12.5px] leading-5 text-text-secondary">
              Tạo mục tiêu theo số tiền để theo dõi tiến độ từ quỹ tiết kiệm, hoặc mục tiêu theo số
              lần cho những trải nghiệm bạn muốn hoàn thành.
            </p>
            <Button
              type="button"
              className="mt-4"
              onClick={() => {
                setDialog({ goal: null });
              }}
            >
              <Plus className="size-4" aria-hidden="true" />
              Thêm mục tiêu đầu tiên
            </Button>
          </section>
        ) : (
          <section
            aria-label={`Danh sách mục tiêu năm ${year}`}
            className="grid gap-4 md:grid-cols-2"
          >
            {yearGoals.map((goal) => {
              const linkedSavingsGoals =
                goal.kind === 'AMOUNT'
                  ? goal.linkedSavingsGoalIds.flatMap((id) => {
                      const linked = data.savingsGoals.find((entry) => entry.id === id);
                      return linked ? [linked] : [];
                    })
                  : [];
              return (
                <GoalCard
                  key={goal.id}
                  goal={goal}
                  progress={calculateAnnualGoalProgress(goal, data.entries, today)}
                  linkedSavingsGoals={linkedSavingsGoals}
                  today={today}
                  onEdit={() => {
                    setDialog({ goal });
                  }}
                  onDelete={() => {
                    setDeleteTarget(goal);
                  }}
                  onIncrement={() => {
                    handleIncrement(goal);
                  }}
                  onToggleAchieved={() => {
                    handleToggleAchieved(goal);
                  }}
                />
              );
            })}
          </section>
        )}

        <p className="flex items-start gap-2 rounded-card border border-border bg-surface-subtle px-4 py-3 text-[12px] leading-5 text-text-secondary">
          <PiggyBank className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
          <span>
            Tiến độ mục tiêu theo số tiền được tính từ các khoản nạp ròng vào quỹ tiết kiệm liên kết
            trong khoảng thời gian của mục tiêu.{' '}
            <Link to="/savings" className="font-semibold text-link-teal hover:underline">
              Quản lý quỹ tiết kiệm
            </Link>
            .
          </span>
        </p>
      </div>

      {dialog ? (
        <GoalFormDialog
          year={year}
          goal={dialog.goal}
          savingsGoals={data.savingsGoals}
          onClose={() => {
            setDialog(null);
          }}
          onSubmit={handleSaveGoal}
        />
      ) : null}

      {deleteTarget ? (
        <Modal title="Xoá mục tiêu?" onClose={() => setDeleteTarget(null)}>
          <p className="text-sm leading-6 text-text-secondary">
            Bạn có chắc muốn xoá{' '}
            <span className="font-semibold text-navy-950">“{deleteTarget.title}”</span>? Các quỹ
            tiết kiệm liên kết sẽ được gỡ khỏi mục tiêu này chứ không bị xoá.
          </p>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={() => setDeleteTarget(null)}>
              Giữ lại
            </Button>
            <Button type="button" variant="destructive" onClick={handleDelete}>
              Xoá mục tiêu
            </Button>
          </div>
        </Modal>
      ) : null}

      <Toast message={toast?.message ?? null} />
    </AppShell>
  );
}
