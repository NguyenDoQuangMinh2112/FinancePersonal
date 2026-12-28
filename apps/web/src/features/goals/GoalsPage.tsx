import { tr } from '@/lib/i18n';
import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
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
 * `/goals`: annual goals for one plan year (`?year=`), read from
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
    document.title = tr('Mục tiêu năm · FinMate');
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
      notify(getApiErrorMessage(error, tr('Không thể cập nhật mục tiêu. Vui lòng thử lại.')));
    } finally {
      setBusyId(null);
    }
  };

  const handleIncrement = (goal: AnnualGoalDto) =>
    runCardAction(goal, async () => {
      const updated = await setGoalCount(goal.id, goal.currentCount + 1);
      return tr(
        'Đã cập nhật {0} / {1} cho “{2}”.',
        updated.currentCount,
        updated.targetCount ?? 0,
        goal.title,
      );
    });

  const handleToggleAchieved = (goal: AnnualGoalDto) =>
    runCardAction(goal, async () => {
      const reopen = goal.status === 'ACHIEVED';
      await updateAnnualGoal(goal.id, { status: reopen ? 'ACTIVE' : 'ACHIEVED' });
      return reopen
        ? tr('Đã mở lại mục tiêu “{0}”.', goal.title)
        : tr('Đã đánh dấu “{0}” là hoàn thành.', goal.title);
    });

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    try {
      await deleteAnnualGoal(deleteTarget.id);
      await invalidateGoalQueries(queryClient);
      setDeleteTarget(null);
      notify(tr('Đã xoá mục tiêu và gỡ liên kết khỏi các quỹ tiết kiệm.'));
    } catch (error) {
      setDeleteError(getApiErrorMessage(error, tr('Không thể xoá mục tiêu. Vui lòng thử lại.')));
    }
  };

  let content;
  if (goalsQuery.isPending) {
    content = <DataLoadState loading label={tr('Đang tải mục tiêu năm…')} />;
  } else if (goalsQuery.isError) {
    content = (
      <DataLoadState
        error={getApiErrorMessage(goalsQuery.error, tr('Không thể tải mục tiêu năm.'))}
        onRetry={() => void goalsQuery.refetch()}
      />
    );
  } else if (goals.length === 0) {
    const emptyTitle = tr('Chưa có mục tiêu nào cho năm {0}', year);
    content = (
      <section aria-label={emptyTitle}>
        <MiloEmptyState
          mood="thinking"
          title={emptyTitle}
          description={tr(
            'Tạo mục tiêu theo số tiền để theo dõi tiến độ từ quỹ tiết kiệm, hoặc mục tiêu theo số lần cho những trải nghiệm bạn muốn hoàn thành.',
          )}
          action={
            <Button
              type="button"
              onClick={() => {
                setDialog({ goal: null });
              }}
            >
              <Plus className="size-4" aria-hidden="true" />
              {tr('Thêm mục tiêu đầu tiên')}
            </Button>
          }
        />
      </section>
    );
  } else {
    content = (
      <section
        aria-label={tr('Danh sách mục tiêu năm {0}', year)}
        className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
      >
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
      <div className="space-y-5">
        <section aria-labelledby="goals-page-heading" className="ledger-rule">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1
                id="goals-page-heading"
                className="font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[28px]"
              >
                {tr('Mục tiêu năm')}
              </h1>
              <p className="mt-0.5 text-sm leading-5 text-text-secondary">
                {tr('Đích đến theo năm và tiến độ tích lũy thực tế từ các quỹ tiết kiệm.')}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Select
                aria-label={tr('Chọn năm mục tiêu')}
                value={String(year)}
                onChange={(event) => {
                  handleYearChange(event.target.value);
                }}
                wrapperClassName="min-w-0 flex-1 sm:w-[124px] sm:flex-none"
              >
                {yearOptions.map((option) => (
                  <option key={option} value={option}>
                    {tr('Năm {0}', option)}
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
                {tr('Thêm mục tiêu')}
              </Button>
            </div>
          </div>
        </section>

        <PageGuide
          id="goals"
          summary={tr(
            'Đặt đích đến cho cả năm: để dành một số tiền, hoặc làm một việc đủ số lần (ví dụ: đi du lịch 3 lần).',
          )}
          steps={[
            tr(
              'Bấm “Thêm mục tiêu”, chọn “Theo số tiền” hoặc “Theo số lần”, rồi đặt ngày bắt đầu và hạn chót trong năm.',
            ),
            tr(
              'Mục tiêu theo số tiền lấy tiến độ từ quỹ tiết kiệm liên kết: tiền nạp (trừ tiền rút) vào các quỹ đó trong thời gian của mục tiêu ÷ số tiền mục tiêu.',
            ),
            tr(
              '“Cần mỗi tháng” = số tiền còn thiếu ÷ số tháng còn lại (từ tháng này, hoặc tháng bắt đầu nếu chưa tới, đến tháng hạn chót). “Phân bổ hằng tháng” là kế hoạch: mục tiêu ÷ số tháng của mục tiêu, hoặc số bạn tự nhập.',
            ),
            tr(
              'Mục tiêu theo số lần: bấm “+1” mỗi lần hoàn thành; tiến độ = số lần đã đạt ÷ số lần mục tiêu.',
            ),
            tr(
              'Mục tiêu theo số tiền đang thực hiện hoặc đã đạt được cộng vào “Mục tiêu tiết kiệm năm” ở đây và trên thẻ “Mục tiêu năm” của Tổng quan.',
            ),
          ]}
        />

        {summary ? (
          <section
            aria-label={tr('Tổng quan mục tiêu năm {0}', year)}
            className="grid divide-y divide-border rounded-card border border-border bg-card xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] xl:divide-x xl:divide-y-0"
          >
            <SummaryTile
              variant="lead"
              label={tr('Tiết kiệm thực tế năm')}
              value={formatVndMoney(summary.actualAnnualSavings)}
              progress={{
                pct: barPercent(summary.annualSavingsProgressPercent),
                label: tr('Tiến độ tiết kiệm năm {0}', year),
              }}
              hint={tr(
                'Tiết kiệm thực tế = thu nhập − chi tiêu ròng. Tiến độ mục tiêu theo dõi các khoản nạp tiết kiệm liên kết riêng.',
              )}
            />
            <div className="grid grid-cols-2 sm:grid-cols-3">
              <SummaryTile
                variant="cell"
                label={tr('Mục tiêu tiết kiệm năm')}
                value={formatVndMoney(summary.annualSavingsTarget)}
                hint={tr('Tổng mục tiêu theo số tiền đang thực hiện hoặc đã đạt.')}
              />
              <div className="border-l border-border">
                <SummaryTile
                  variant="cell"
                  label={tr('Tiến độ tiết kiệm năm')}
                  value={formatPercent(summary.annualSavingsProgressPercent)}
                  info={tr(
                    '= Tiết kiệm thực tế năm ÷ Mục tiêu tiết kiệm năm. Khác tiến độ từng mục tiêu, vốn chỉ tính tiền nạp vào quỹ liên kết.',
                  )}
                />
              </div>
              <div className="col-span-2 border-t border-border sm:col-span-1 sm:border-l sm:border-t-0">
                <SummaryTile
                  variant="cell"
                  label={tr('Số mục tiêu')}
                  value={String(summary.goalCount)}
                />
              </div>
            </div>
          </section>
        ) : null}

        {content}

        <p className="text-[12px] leading-5 text-text-secondary">
          {tr(
            'Tiến độ mục tiêu theo số tiền được tính từ các khoản nạp ròng vào quỹ tiết kiệm liên kết trong khoảng thời gian của mục tiêu. ',
          )}
          <Link to="/savings" className="font-semibold text-info-text underline underline-offset-2">
            {tr('Quản lý quỹ tiết kiệm')}
          </Link>
          .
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
        <Modal title={tr('Xoá mục tiêu?')} onClose={() => setDeleteTarget(null)}>
          {deleteError ? (
            <AlertBanner tone="danger" role="alert" className="mb-3">
              {deleteError}
            </AlertBanner>
          ) : null}
          <p className="text-sm leading-6 text-text-secondary">
            {tr('Bạn có chắc muốn xoá ')}
            <span className="font-semibold text-navy-950">“{deleteTarget.title}”</span>
            {tr('? Các quỹ tiết kiệm liên kết sẽ được gỡ khỏi mục tiêu này chứ không bị xoá.')}
          </p>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={() => setDeleteTarget(null)}>
              {tr('Giữ lại')}
            </Button>
            <Button type="button" variant="destructive" onClick={() => void handleDelete()}>
              {tr('Xoá mục tiêu')}
            </Button>
          </div>
        </Modal>
      ) : null}

      <Toast message={toast?.message ?? null} />
    </AppShell>
  );
}
