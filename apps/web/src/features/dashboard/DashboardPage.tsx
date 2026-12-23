import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DEFAULT_TIMEZONE } from '@finmate/contracts';
import { PiggyBank, ShoppingCart, Sparkles, Target, Wallet } from 'lucide-react';
import { useNavigate } from 'react-router';
import { AppShell } from '@/components/layout/AppShell';
import { DashboardPageSkeleton } from '@/components/layout/PageSkeleton';
import { useAuth } from '@/features/auth/auth-context';
import { DailyBudgetDashboardCard } from '@/features/budget/DailyBudgetDashboardCard';
import { AnnualGoalCard } from './components/AnnualGoalCard';
import { CategoryDonutCard } from './components/CategoryDonutCard';
import { FinanceChartCard } from './components/FinanceChartCard';
import { QuickCaptureCard } from './components/QuickCaptureCard';
import { RecentActivityCard } from './components/RecentActivityCard';
import { ShoppingPlanCard } from './components/ShoppingPlanCard';
import { SpendingAlertBanner } from './components/SpendingAlertBanner';
import { StatCard, type StatCardProps } from './components/StatCard';
import { UpcomingEventsCard } from './components/UpcomingEventsCard';
import { getApiErrorMessage } from '@/lib/api-client';
import { USE_PREVIEW_STORES } from '@/lib/runtime-mode';
import { dateKeyInZone, fetchDashboard, toDashboardData } from './dashboard-api';
import { dashboardDemoData } from './demo-data';
import { formatVnd } from './format';
import { shellData } from './shell-data';
import type { DashboardData } from './types';

interface ToastState {
  id: number;
  message: string;
}

interface DashboardViewProps {
  data: DashboardData;
}

/**
 * Dashboard (D16 reference, Vietnamese UI). Every card reads from the
 * `DashboardData` view model; `DashboardPage` below supplies it from
 * `GET /dashboard` (unit tests use the fixed demo dataset instead).
 */
function DashboardView({ data }: DashboardViewProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const notify = (message: string) => {
    setToast((current) => ({ id: (current?.id ?? 0) + 1, message }));
  };

  const { kpis } = data;

  const statCards: StatCardProps[] = [
    {
      tone: 'income',
      label: 'Thu nhập',
      value: formatVnd(kpis.income.amount),
      icon: Wallet,
      deltaPct: kpis.income.deltaPct,
      to: '/transactions?type=INCOME',
    },
    {
      tone: 'expense',
      label: 'Chi tiêu',
      value: formatVnd(kpis.expense.amount),
      icon: ShoppingCart,
      deltaPct: kpis.expense.deltaPct,
      to: '/transactions?type=EXPENSE',
    },
    {
      tone: 'savings',
      label: 'Tiết kiệm',
      value: formatVnd(kpis.savings.amount),
      icon: PiggyBank,
      deltaPct: kpis.savings.deltaPct,
      to: '/financial',
    },
    kpis.budget
      ? {
          tone: 'budget',
          label: 'Ngân sách còn lại',
          value: formatVnd(kpis.budget.remaining),
          icon: Target,
          budgetProgress: { pct: kpis.budget.usedPct },
          to: '/budgets',
        }
      : {
          tone: 'budget',
          label: 'Ngân sách còn lại',
          value: 'Chưa đặt',
          icon: Target,
          to: '/budgets',
        },
  ];

  return (
    <AppShell
      profile={{ displayName: user?.displayName ?? data.profile.displayName }}
      asOfDate={data.asOfDate}
      notifications={data.notifications}
      notify={notify}
    >
      <div className="space-y-5">
        <QuickCaptureCard />

        <section
          aria-label="Tóm tắt tài chính tháng này"
          className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          {statCards.map((card) => (
            <StatCard key={card.tone} {...card} />
          ))}
        </section>

        <DailyBudgetDashboardCard />

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(290px,360px)]">
          <FinanceChartCard
            year={data.financeYear.year}
            months={data.financeYear.months}
            highlightMonth={data.financeYear.highlightMonth}
          />
          <UpcomingEventsCard
            events={data.upcomingEvents}
            onViewAll={() => navigate('/calendar')}
          />
        </div>

        <div className="grid gap-5 md:grid-cols-2 3xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <AnnualGoalCard
            goal={data.annualGoal}
            onViewDetail={() => navigate(`/goals?year=${data.annualGoal.year}`)}
          />
          <CategoryDonutCard categories={data.categories} />
          <ShoppingPlanCard
            items={data.shoppingPlan}
            onViewAll={() => navigate('/shopping')}
            className="md:col-span-2 3xl:col-span-1"
          />
        </div>

        {data.alert ? (
          <SpendingAlertBanner
            alert={data.alert}
            onViewDetail={() => navigate(data.alert?.linkPath ?? '/budgets')}
          />
        ) : null}

        <RecentActivityCard
          items={data.recentActivity}
          timeZone={user?.timezone ?? DEFAULT_TIMEZONE}
        />
      </div>

      {toast && (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4 lg:bottom-6"
        >
          <p className="flex max-w-md items-center gap-2 rounded-pill bg-navy-950 px-4 py-2.5 text-[12.5px] font-medium leading-5 text-white shadow-popover">
            <Sparkles className="size-4 shrink-0 text-mint-400" aria-hidden="true" />
            {toast.message}
          </p>
        </div>
      )}
    </AppShell>
  );
}

function ApiDashboard() {
  const { user } = useAuth();
  const timeZone = user?.timezone ?? DEFAULT_TIMEZONE;
  const todayKey = dateKeyInZone(new Date(), timeZone);
  const year = Number(todayKey.slice(0, 4));
  const month = Number(todayKey.slice(5, 7));

  const query = useQuery({
    queryKey: ['dashboard', user?.id, year, month],
    queryFn: () => fetchDashboard({ year, month }),
    enabled: Boolean(user),
    staleTime: 15_000,
  });

  const data = useMemo(
    () =>
      query.data
        ? toDashboardData(query.data, { displayName: user?.displayName ?? '', timeZone })
        : null,
    [query.data, timeZone, user?.displayName],
  );

  if (data) return <DashboardView data={data} />;

  if (query.isError) {
    return (
      <AppShell
        profile={{ displayName: user?.displayName ?? shellData.fallbackName }}
        asOfDate={shellData.asOfDate}
        notifications={shellData.notifications}
        notify={() => undefined}
      >
        <div
          role="alert"
          className="rounded-card border border-danger/30 bg-danger-bg p-5 text-[13px] text-danger-text shadow-card"
        >
          <p className="font-semibold">Không tải được dữ liệu Dashboard.</p>
          <p className="mt-1">{getApiErrorMessage(query.error)}</p>
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="mt-3 rounded-pill bg-navy-950 px-4 py-2 text-[12.5px] font-semibold text-white"
          >
            Thử lại
          </button>
        </div>
      </AppShell>
    );
  }

  return <DashboardPageSkeleton />;
}

export function DashboardPage() {
  return USE_PREVIEW_STORES ? <DashboardView data={dashboardDemoData} /> : <ApiDashboard />;
}
