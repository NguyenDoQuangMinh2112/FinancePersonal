import { tr } from '@/lib/i18n';
import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import {
  SAVINGS_GOAL_STATUSES,
  type SavingsDirection,
  type SavingsGoalDto,
  type SavingsGoalStatus,
} from '@finmate/contracts';
import { AppShell } from '@/components/layout/AppShell';
import { DataLoadState } from '@/components/layout/DataLoadState';
import { MiloEmptyState } from '@/components/milo/MiloEmptyState';
import { Button } from '@/components/ui/button';
import { PageGuide } from '@/components/ui/page-guide';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/features/auth/auth-context';
import { shellData } from '@/features/dashboard/shell-data';
import { SavingsGoalCelebrationModal } from '@/features/milo/SavingsGoalCelebrationModal';
import { formatVndMoney, todayDateKey } from '@/features/transactions/format';
import { getApiErrorMessage } from '@/lib/api-client';
import { SavingsEntryDialog } from './components/SavingsEntryDialog';
import { SavingsGoalCard } from './components/SavingsGoalCard';
import { SavingsGoalFormDialog } from './components/SavingsGoalFormDialog';
import { SummaryTile } from './components/SummaryTile';
import { Toast } from './components/Toast';
import { SAVINGS_GOAL_STATUS_LABELS, contributionToast, reachedTarget } from './format';
import { fetchSavingsGoals, goalKeys } from './goals-api';

interface ToastState {
  id: number;
  message: string;
}

type StatusFilter = SavingsGoalStatus | 'ALL';

function parseStatusFilter(value: string | null): StatusFilter {
  if (value === 'ALL') return 'ALL';
  return SAVINGS_GOAL_STATUSES.find((status) => status === value) ?? 'ACTIVE';
}

/**
 * `/savings`: savings funds from `GET /savings-goals` filtered by `?status=`
 * (active by default). Detail and contribution history live on `/savings/:id`.
 */
export function SavingsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const statusFilter = parseStatusFilter(searchParams.get('status'));
  const today = todayDateKey();

  const [dialog, setDialog] = useState<{ goal: SavingsGoalDto | null } | null>(null);
  const [entryDialog, setEntryDialog] = useState<{
    goal: SavingsGoalDto;
    direction: SavingsDirection;
  } | null>(null);
  const [celebrationName, setCelebrationName] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const apiStatus = statusFilter === 'ALL' ? undefined : statusFilter;
  const savingsQuery = useQuery({
    queryKey: goalKeys.savingsList(apiStatus),
    queryFn: () => fetchSavingsGoals(apiStatus),
  });
  const goals = savingsQuery.data?.data ?? [];
  const summary = savingsQuery.data?.summary;

  useEffect(() => {
    document.title = tr('Tiết kiệm · FinMate');
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const notify = (message: string) => {
    setToast((current) => ({ id: (current?.id ?? 0) + 1, message }));
  };

  const handleStatusChange = (value: string) => {
    const params = new URLSearchParams(searchParams);
    if (value === 'ACTIVE') params.delete('status');
    else params.set('status', value);
    setSearchParams(params, { replace: true });
  };

  let content;
  if (savingsQuery.isPending) {
    content = <DataLoadState loading label={tr('Đang tải quỹ tiết kiệm…')} />;
  } else if (savingsQuery.isError) {
    content = (
      <DataLoadState
        error={getApiErrorMessage(savingsQuery.error, tr('Không thể tải quỹ tiết kiệm.'))}
        onRetry={() => void savingsQuery.refetch()}
      />
    );
  } else if (goals.length === 0) {
    content =
      statusFilter === 'ACTIVE' || statusFilter === 'ALL' ? (
        <section aria-label={tr('Chưa có quỹ tiết kiệm nào')}>
          <MiloEmptyState
            mood="saving"
            title={tr('Chưa có quỹ tiết kiệm nào')}
            description={tr(
              'Tạo quỹ cho mục tiêu khẩn cấp, du lịch hoặc mua sắm. FinMate tự tạo một tài khoản tiết kiệm riêng cho quỹ; tiền nạp vào quỹ không bị tính là chi tiêu.',
            )}
            action={
              <Button
                type="button"
                onClick={() => {
                  setDialog({ goal: null });
                }}
              >
                <Plus className="size-4" aria-hidden="true" />
                {tr('Tạo quỹ đầu tiên')}
              </Button>
            }
          />
        </section>
      ) : (
        <div className="rounded-card border border-border bg-card px-6 py-8 text-center">
          <p className="text-[12.5px] leading-5 text-text-secondary">
            {tr('Không có quỹ nào ở trạng thái “{0}”.', SAVINGS_GOAL_STATUS_LABELS[statusFilter])}
          </p>
          <Button
            type="button"
            variant="secondary"
            className="mt-3"
            onClick={() => {
              handleStatusChange('ACTIVE');
            }}
          >
            {tr('Xoá bộ lọc')}
          </Button>
        </div>
      );
  } else {
    content = (
      <section
        aria-label={tr('Danh sách quỹ tiết kiệm')}
        className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
      >
        {goals.map((goal) => (
          <SavingsGoalCard
            key={goal.id}
            goal={goal}
            today={today}
            onContribute={() => {
              setEntryDialog({ goal, direction: 'CONTRIBUTE' });
            }}
            onWithdraw={() => {
              setEntryDialog({ goal, direction: 'WITHDRAW' });
            }}
            onEdit={() => {
              setDialog({ goal });
            }}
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
        <section aria-labelledby="savings-page-heading" className="ledger-rule">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1
                id="savings-page-heading"
                className="font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[28px]"
              >
                {tr('Tiết kiệm')}
              </h1>
              <p className="mt-0.5 text-sm leading-5 text-text-secondary">
                {tr('Các quỹ tiết kiệm, tiến độ và lịch sử nạp/rút, tách biệt với chi tiêu.')}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Select
                aria-label={tr('Lọc trạng thái quỹ')}
                value={statusFilter}
                onChange={(event) => {
                  handleStatusChange(event.target.value);
                }}
                wrapperClassName="min-w-0 flex-1 sm:w-[164px] sm:flex-none"
              >
                {SAVINGS_GOAL_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {SAVINGS_GOAL_STATUS_LABELS[status]}
                  </option>
                ))}
                <option value="ALL">{tr('Tất cả')}</option>
              </Select>
              <Button
                type="button"
                onClick={() => {
                  setDialog({ goal: null });
                }}
              >
                <Plus className="size-4" aria-hidden="true" />
                {tr('Tạo quỹ tiết kiệm')}
              </Button>
            </div>
          </div>
        </section>

        <PageGuide
          id="savings"
          summary={tr(
            'Mỗi quỹ là một khoản bạn để dành cho một mục tiêu (du lịch, quỹ khẩn cấp…), giữ trong một tài khoản tiết kiệm riêng, tách khỏi chi tiêu.',
          )}
          steps={[
            tr(
              'Bấm “Tạo quỹ tiết kiệm”, nhập tên, số tiền mục tiêu và hạn chót (nếu có). FinMate tạo sẵn tài khoản tiết kiệm cho quỹ, hoặc bạn chọn tài khoản có sẵn.',
            ),
            tr(
              '“Nạp tiền” chuyển tiền từ tài khoản của bạn vào quỹ, “Rút tiền” chuyển ngược lại. Đây là chuyển khoản, không phải thu nhập hay chi tiêu, nên ngân sách không bị ảnh hưởng.',
            ),
            tr(
              'Tiến độ (%) = số dư quỹ ÷ số tiền mục tiêu, với số dư quỹ = tổng tiền đã nạp − tổng tiền đã rút.',
            ),
            tr(
              'Có hạn chót: “Cần mỗi tháng” = số tiền còn thiếu ÷ số tháng từ tháng này đến tháng hạn chót, làm tròn lên.',
            ),
            tr('Liên kết quỹ với một mục tiêu năm để tiền nạp được cộng vào tiến độ mục tiêu đó.'),
          ]}
        />

        {summary ? (
          <section
            aria-label={tr('Tổng quan tiết kiệm')}
            className="grid divide-y divide-border rounded-card border border-border bg-card lg:grid-cols-2 lg:divide-x lg:divide-y-0"
          >
            <SummaryTile
              variant="lead"
              label={tr('Tổng đã tiết kiệm')}
              value={formatVndMoney(summary.totalBalance)}
              hint={tr('Tổng số dư các quỹ trong bộ lọc. Khoản nạp không tính là chi tiêu.')}
            />
            <div className="grid grid-cols-2 divide-x divide-border">
              <SummaryTile
                variant="cell"
                label={tr('Tổng mục tiêu')}
                value={formatVndMoney(summary.totalTarget)}
                hint={tr('Tổng mục tiêu các quỹ trong bộ lọc.')}
              />
              <SummaryTile
                variant="cell"
                label={tr('Quỹ đang hoạt động')}
                value={String(summary.activeCount)}
              />
            </div>
          </section>
        ) : null}

        {content}

        <p className="text-[12px] leading-5 text-text-secondary">
          {tr(
            'Nạp/rút quỹ là lệnh chuyển khoản giữa tài khoản của bạn và tài khoản tiết kiệm của quỹ, không tính là thu nhập hay chi tiêu. Mở chi tiết một quỹ để xem lịch sử.',
          )}
        </p>
      </div>

      {dialog ? (
        <SavingsGoalFormDialog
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

      {entryDialog ? (
        <SavingsEntryDialog
          goal={entryDialog.goal}
          direction={entryDialog.direction}
          onClose={() => {
            setEntryDialog(null);
          }}
          onSaved={(result) => {
            const { goal, direction } = entryDialog;
            setEntryDialog(null);
            notify(contributionToast(direction, result));
            if (reachedTarget(goal, result)) setCelebrationName(goal.name);
          }}
        />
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
    </AppShell>
  );
}
