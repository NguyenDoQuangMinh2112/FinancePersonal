import { useEffect, useState } from 'react';
import { PiggyBank, Plus } from 'lucide-react';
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
 * `/savings` — savings funds from `GET /savings-goals` filtered by `?status=`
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

  const handleStatusChange = (value: string) => {
    const params = new URLSearchParams(searchParams);
    if (value === 'ACTIVE') params.delete('status');
    else params.set('status', value);
    setSearchParams(params, { replace: true });
  };

  let content;
  if (savingsQuery.isPending) {
    content = <DataLoadState loading label="Đang tải quỹ tiết kiệm…" />;
  } else if (savingsQuery.isError) {
    content = (
      <DataLoadState
        error={getApiErrorMessage(savingsQuery.error, 'Không thể tải quỹ tiết kiệm.')}
        onRetry={() => void savingsQuery.refetch()}
      />
    );
  } else if (goals.length === 0) {
    content =
      statusFilter === 'ACTIVE' || statusFilter === 'ALL' ? (
        <section aria-label="Chưa có quỹ tiết kiệm nào">
          <MiloEmptyState
            mood="saving"
            title="Chưa có quỹ tiết kiệm nào"
            description="Tạo quỹ cho mục tiêu khẩn cấp, du lịch hoặc mua sắm. FinMate tự tạo một tài khoản tiết kiệm riêng cho quỹ; tiền nạp vào quỹ không bị tính là chi tiêu."
            action={
              <Button
                type="button"
                onClick={() => {
                  setDialog({ goal: null });
                }}
              >
                <Plus className="size-4" aria-hidden="true" />
                Tạo quỹ đầu tiên
              </Button>
            }
          />
        </section>
      ) : (
        <div className="rounded-card border border-border bg-card px-6 py-8 text-center shadow-card">
          <p className="text-[12.5px] leading-5 text-text-secondary">
            Không có quỹ nào ở trạng thái “{SAVINGS_GOAL_STATUS_LABELS[statusFilter]}”.
          </p>
          <Button
            type="button"
            variant="secondary"
            className="mt-3"
            onClick={() => {
              handleStatusChange('ACTIVE');
            }}
          >
            Xoá bộ lọc
          </Button>
        </div>
      );
  } else {
    content = (
      <section aria-label="Danh sách quỹ tiết kiệm" className="grid gap-4 md:grid-cols-2">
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
                <Select
                  aria-label="Lọc trạng thái quỹ"
                  value={statusFilter}
                  onChange={(event) => {
                    handleStatusChange(event.target.value);
                  }}
                  wrapperClassName="w-[180px]"
                >
                  {SAVINGS_GOAL_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {SAVINGS_GOAL_STATUS_LABELS[status]}
                    </option>
                  ))}
                  <option value="ALL">Tất cả</option>
                </Select>
                <Button
                  type="button"
                  onClick={() => {
                    setDialog({ goal: null });
                  }}
                >
                  <Plus className="size-4" aria-hidden="true" />
                  Tạo quỹ tiết kiệm
                </Button>
              </div>
            </div>

            <div className="rounded-inner border border-white/75 bg-white/70 p-4 backdrop-blur-sm">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-success-text">
                Tổng đã tiết kiệm
              </p>
              <p className="mt-0.5 font-display text-[28px] font-extrabold leading-9 tracking-[-0.02em] text-navy-950 tabular-nums">
                {summary ? formatVndMoney(summary.totalBalance) : '—'}
              </p>
              <p className="mt-1.5 text-[11.5px] leading-4 text-text-secondary">
                Khoản nạp không tính là chi tiêu.
              </p>
            </div>
          </div>
        </section>

        <PageGuide
          id="savings"
          summary="Mỗi quỹ là một khoản bạn để dành cho một mục tiêu (du lịch, quỹ khẩn cấp…), giữ trong một tài khoản tiết kiệm riêng, tách khỏi chi tiêu."
          steps={[
            'Bấm “Tạo quỹ tiết kiệm”, nhập tên, số tiền mục tiêu và hạn chót (nếu có). FinMate tạo sẵn tài khoản tiết kiệm cho quỹ, hoặc bạn chọn tài khoản có sẵn.',
            '“Nạp tiền” chuyển tiền từ tài khoản của bạn vào quỹ, “Rút tiền” chuyển ngược lại. Đây là chuyển khoản, không phải thu nhập hay chi tiêu, nên ngân sách không bị ảnh hưởng.',
            'Tiến độ (%) = số dư quỹ ÷ số tiền mục tiêu, với số dư quỹ = tổng tiền đã nạp − tổng tiền đã rút.',
            'Có hạn chót: “Cần mỗi tháng” = số tiền còn thiếu ÷ số tháng từ tháng này đến tháng hạn chót, làm tròn lên.',
            'Liên kết quỹ với một mục tiêu năm để tiền nạp được cộng vào tiến độ mục tiêu đó.',
          ]}
        />

        {summary ? (
          <section aria-label="Tổng quan tiết kiệm" className="grid gap-4 sm:grid-cols-3">
            <SummaryTile
              tone="savings"
              label="Tổng đã tiết kiệm"
              value={formatVndMoney(summary.totalBalance)}
              hint="Tổng số dư các quỹ trong bộ lọc."
            />
            <SummaryTile
              tone="savings"
              label="Tổng mục tiêu"
              value={formatVndMoney(summary.totalTarget)}
              hint="Tổng mục tiêu các quỹ trong bộ lọc."
            />
            <SummaryTile
              tone="savings"
              label="Quỹ đang hoạt động"
              value={String(summary.activeCount)}
            />
          </section>
        ) : null}

        {content}

        <p className="flex items-start gap-2 rounded-card border border-border bg-surface-subtle px-4 py-3 text-[12px] leading-5 text-text-secondary">
          <PiggyBank className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
          <span>
            Nạp/rút quỹ là lệnh chuyển khoản giữa tài khoản của bạn và tài khoản tiết kiệm của quỹ —
            không tính là thu nhập hay chi tiêu. Mở chi tiết một quỹ để xem lịch sử.
          </span>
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
