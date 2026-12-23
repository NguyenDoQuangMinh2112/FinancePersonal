import { useEffect, useState } from 'react';
import { PiggyBank, Plus, Target } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import type { AnnualGoalDto } from '@finmate/contracts';
import { AppShell } from '@/components/layout/AppShell';
import { DataLoadState } from '@/components/layout/DataLoadState';
import { MiloEmptyState } from '@/components/milo/MiloEmptyState';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { PageGuide } from '@/components/ui/page-guide';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/features/auth/auth-context';
import { shellData } from '@/features/dashboard/shell-data';
import { formatVndMoney, todayDateKey } from '@/features/transactions/format';
import { getApiErrorMessage } from '@/lib/api-client';
import { GoalCard } from './components/GoalCard';
import { GoalFormDialog } from './components/GoalFormDialog';
import { Modal } from './components/Modal';
import { ProgressRing } from './components/ProgressRing';
import { SummaryTile } from './components/SummaryTile';
import { Toast } from './components/Toast';
import { barPercent, formatPercent } from './format';
import {
  deleteAnnualGoal,
  fetchAnnualGoals,
  goalKeys,
  invalidateGoalQueries,
  setGoalCount,
  updateAnnualGoal,
} from './goals-api';

interface ToastState {
  id: number;
  message: string;
}

/**
 * `/goals` — annual goals for one plan year (`?year=`), read from
 * `GET /annual-goals`. Progress, allocations and the summary strip are
 * computed server-side; this page only formats them.
 */
export function GoalsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const today = todayDateKey();
  const currentYear = Number(today.slice(0, 4));
  const yearParam = Number(searchParams.get('year'));
  const year =
    Number.isInteger(yearParam) && yearParam >= 2000 && yearParam <= 2100 ? yearParam : currentYear;
  const yearOptions = [
    ...new Set([currentYear - 1, currentYear, currentYear + 1, currentYear + 2, year]),
  ].sort((a, b) => a - b);

  const [dialog, setDialog] = useState<{ goal: AnnualGoalDto | null } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AnnualGoalDto | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const goalsQuery = useQuery({
    queryKey: goalKeys.annualList(year),
    queryFn: () => fetchAnnualGoals(year),
  });
  const goals = goalsQuery.data?.data ?? [];
  const summary = goalsQuery.data?.summary;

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

  const handleYearChange = (value: string) => {
    const params = new URLSearchParams(searchParams);
    params.set('year', value);
    setSearchParams(params, { replace: true });
  };

  /** Runs one card action, refreshes every goal-dependent view and reports the outcome. */
  const runCardAction = async (goal: AnnualGoalDto, action: () => Promise<string>) => {
    setBusyId(goal.id);
    try {
      const message = await action();
      await invalidateGoalQueries(queryClient);
      notify(message);
    } catch (error) {
      notify(getApiErrorMessage(error, 'Không thể cập nhật mục tiêu. Vui lòng thử lại.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleIncrement = (goal: AnnualGoalDto) =>
    runCardAction(goal, async () => {
      const updated = await setGoalCount(goal.id, goal.currentCount + 1);
      return `Đã cập nhật ${updated.currentCount} / ${updated.targetCount ?? 0} cho “${goal.title}”.`;
    });

  const handleToggleAchieved = (goal: AnnualGoalDto) =>
    runCardAction(goal, async () => {
      const reopen = goal.status === 'ACHIEVED';
      await updateAnnualGoal(goal.id, { status: reopen ? 'ACTIVE' : 'ACHIEVED' });
      return reopen
        ? `Đã mở lại mục tiêu “${goal.title}”.`
        : `Đã đánh dấu “${goal.title}” là hoàn thành.`;
    });

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    try {
      await deleteAnnualGoal(deleteTarget.id);
      await invalidateGoalQueries(queryClient);
      setDeleteTarget(null);
      notify('Đã xoá mục tiêu và gỡ liên kết khỏi các quỹ tiết kiệm.');
    } catch (error) {
      setDeleteError(getApiErrorMessage(error, 'Không thể xoá mục tiêu. Vui lòng thử lại.'));
    }
  };

  let content;
  if (goalsQuery.isPending) {
    content = <DataLoadState loading label="Đang tải mục tiêu năm…" />;
  } else if (goalsQuery.isError) {
    content = (
      <DataLoadState
        error={getApiErrorMessage(goalsQuery.error, 'Không thể tải mục tiêu năm.')}
        onRetry={() => void goalsQuery.refetch()}
      />
    );
  } else if (goals.length === 0) {
    const emptyTitle = `Chưa có mục tiêu nào cho năm ${year}`;
    content = (
      <section aria-label={emptyTitle}>
        <MiloEmptyState
          mood="thinking"
          title={emptyTitle}
          description="Tạo mục tiêu theo số tiền để theo dõi tiến độ từ quỹ tiết kiệm, hoặc mục tiêu theo số lần cho những trải nghiệm bạn muốn hoàn thành."
          action={
            <Button
              type="button"
              onClick={() => {
                setDialog({ goal: null });
              }}
            >
              <Plus className="size-4" aria-hidden="true" />
              Thêm mục tiêu đầu tiên
            </Button>
          }
        />
      </section>
    );
  } else {
    content = (
      <section aria-label={`Danh sách mục tiêu năm ${year}`} className="grid gap-4 md:grid-cols-2">
        {goals.map((goal) => (
          <GoalCard
            key={goal.id}
            goal={goal}
            today={today}
            busy={busyId === goal.id}
            onEdit={() => {
              setDialog({ goal });
            }}
            onDelete={() => {
              setDeleteError(null);
              setDeleteTarget(goal);
            }}
            onIncrement={() => void handleIncrement(goal)}
            onToggleAchieved={() => void handleToggleAchieved(goal)}
          />
        ))}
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
                  {yearOptions.map((option) => (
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

            {summary ? (
              <div className="flex items-center gap-4 rounded-inner border border-white/70 bg-white/55 p-3 pr-5 backdrop-blur-sm">
                <ProgressRing
                  pct={barPercent(summary.annualSavingsProgressPercent)}
                  from="#7c5cf0"
                  to="#f5a524"
                  trackColor="rgba(255, 255, 255, 0.85)"
                  size={104}
                  strokeWidth={9}
                >
                  <span className="font-display text-[22px] font-extrabold leading-none text-navy-950 tabular-nums">
                    {formatPercent(summary.annualSavingsProgressPercent)}
                  </span>
                  <span className="mt-0.5 text-[9.5px] font-semibold uppercase tracking-[0.06em] text-text-secondary">
                    cả năm {year}
                  </span>
                </ProgressRing>
                <div className="min-w-0">
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#5b4bc4]">
                    Tiết kiệm thực tế
                  </p>
                  <p className="mt-0.5 font-display text-[18px] font-extrabold leading-6 tracking-[-0.015em] text-navy-950 tabular-nums">
                    {formatVndMoney(summary.actualAnnualSavings)}
                  </p>
                  <p className="mt-1 text-[11.5px] leading-4 text-text-secondary">
                    {summary.goalCount} mục tiêu trong năm
                  </p>
                </div>
              </div>
            ) : null}
          </div>
        </section>

        <PageGuide
          id="goals"
          summary="Đặt đích đến cho cả năm: để dành một số tiền, hoặc làm một việc đủ số lần (ví dụ: đi du lịch 3 lần)."
          steps={[
            'Bấm “Thêm mục tiêu”, chọn “Theo số tiền” hoặc “Theo số lần”, rồi đặt ngày bắt đầu và hạn chót trong năm.',
            'Mục tiêu theo số tiền lấy tiến độ từ quỹ tiết kiệm liên kết: tiền nạp (trừ tiền rút) vào các quỹ đó trong thời gian của mục tiêu ÷ số tiền mục tiêu.',
            '“Cần mỗi tháng” = số tiền còn thiếu ÷ số tháng còn lại (từ tháng này, hoặc tháng bắt đầu nếu chưa tới, đến tháng hạn chót). “Phân bổ hằng tháng” là kế hoạch: mục tiêu ÷ số tháng của mục tiêu, hoặc số bạn tự nhập.',
            'Mục tiêu theo số lần: bấm “+1” mỗi lần hoàn thành; tiến độ = số lần đã đạt ÷ số lần mục tiêu.',
            'Mục tiêu theo số tiền đang thực hiện hoặc đã đạt được cộng vào “Mục tiêu tiết kiệm năm” ở đây và trên thẻ “Mục tiêu năm” của Tổng quan.',
          ]}
        />

        {summary ? (
          <section aria-label={`Tổng quan mục tiêu năm ${year}`} className="space-y-2">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <SummaryTile
                tone="goals"
                label="Mục tiêu tiết kiệm năm"
                value={formatVndMoney(summary.annualSavingsTarget)}
                hint="Tổng mục tiêu theo số tiền đang thực hiện hoặc đã đạt."
              />
              <SummaryTile
                tone="goals"
                label="Tiết kiệm thực tế năm"
                value={formatVndMoney(summary.actualAnnualSavings)}
                hint="Thu nhập trừ chi tiêu ròng trong năm."
              />
              <SummaryTile
                tone="goals"
                label="Tiến độ tiết kiệm năm"
                value={formatPercent(summary.annualSavingsProgressPercent)}
                info="= Tiết kiệm thực tế năm ÷ Mục tiêu tiết kiệm năm. Khác tiến độ từng mục tiêu, vốn chỉ tính tiền nạp vào quỹ liên kết."
                progress={{
                  pct: barPercent(summary.annualSavingsProgressPercent),
                  label: `Tiến độ tiết kiệm năm ${year}`,
                }}
              />
              <SummaryTile tone="goals" label="Số mục tiêu" value={String(summary.goalCount)} />
            </div>
            <p className="text-[11.5px] leading-4 text-text-secondary">
              Tiết kiệm thực tế = thu nhập − chi tiêu ròng. Tiến độ mục tiêu theo dõi các khoản nạp
              tiết kiệm liên kết riêng.
            </p>
          </section>
        ) : null}

        {content}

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
          onClose={() => {
            setDialog(null);
          }}
          onSaved={(message) => {
            setDialog(null);
            notify(message);
          }}
        />
      ) : null}

      {deleteTarget ? (
        <Modal title="Xoá mục tiêu?" onClose={() => setDeleteTarget(null)}>
          {deleteError ? (
            <AlertBanner tone="danger" role="alert" className="mb-3">
              {deleteError}
            </AlertBanner>
          ) : null}
          <p className="text-sm leading-6 text-text-secondary">
            Bạn có chắc muốn xoá{' '}
            <span className="font-semibold text-navy-950">“{deleteTarget.title}”</span>? Các quỹ
            tiết kiệm liên kết sẽ được gỡ khỏi mục tiêu này chứ không bị xoá.
          </p>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={() => setDeleteTarget(null)}>
              Giữ lại
            </Button>
            <Button type="button" variant="destructive" onClick={() => void handleDelete()}>
              Xoá mục tiêu
            </Button>
          </div>
        </Modal>
      ) : null}

      <Toast message={toast?.message ?? null} />
    </AppShell>
  );
}
