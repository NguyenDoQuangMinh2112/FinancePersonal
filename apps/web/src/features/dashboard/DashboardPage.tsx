import { useEffect, useState } from 'react';
import { PiggyBank, ShoppingCart, Sparkles, Target, Wallet } from 'lucide-react';
import { useNavigate } from 'react-router';
import { AppShell } from '@/components/layout/AppShell';
import { useAuth } from '@/features/auth/auth-context';
import { DailyBudgetDashboardCard } from '@/features/budget/DailyBudgetDashboardCard';
import { AnnualGoalCard } from './components/AnnualGoalCard';
import { CategoryDonutCard } from './components/CategoryDonutCard';
import { FinanceChartCard } from './components/FinanceChartCard';
import { ShoppingPlanCard } from './components/ShoppingPlanCard';
import { SpendingAlertBanner } from './components/SpendingAlertBanner';
import { StatCard, type StatCardProps } from './components/StatCard';
import { UpcomingEventsCard } from './components/UpcomingEventsCard';
import { dashboardDemoData } from './demo-data';
import { formatVnd } from './format';
import type { DashboardData } from './types';

interface ToastState {
  id: number;
  message: string;
}

interface DashboardPageProps {
  /** Defaults to the isolated D16 preview dataset; later increments pass API data. */
  data?: DashboardData;
}

/**
 * Dashboard preview (D16 reference, Vietnamese UI).
 *
 * Every card reads from the `DashboardData` view model. Today that model is
 * fed only by `dashboardDemoData`; as modules land (Increments 6–12) each
 * section is wired to real API responses without changing the presentational
 * components.
 */
export function DashboardPage({ data = dashboardDemoData }: DashboardPageProps) {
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
    },
    {
      tone: 'expense',
      label: 'Chi tiêu',
      value: formatVnd(kpis.expense.amount),
      icon: ShoppingCart,
      deltaPct: kpis.expense.deltaPct,
    },
    {
      tone: 'savings',
      label: 'Tiết kiệm',
      value: formatVnd(kpis.savings.amount),
      icon: PiggyBank,
      deltaPct: kpis.savings.deltaPct,
    },
    {
      tone: 'budget',
      label: 'Ngân sách còn lại',
      value: formatVnd(kpis.budget.remaining),
      icon: Target,
      budgetProgress: { pct: kpis.budget.usedPct },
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

        <SpendingAlertBanner
          alert={data.alert}
          onViewDetail={() => notify('Chi tiết cảnh báo sẽ ra mắt cùng module Ngân sách.')}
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
