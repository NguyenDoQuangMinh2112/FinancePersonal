import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DEFAULT_TIMEZONE } from '@finmate/contracts';
import { PiggyBank, ShoppingCart, Sparkles, Target, Wallet } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { AppShell } from '@/components/layout/AppShell';
import { DashboardPageSkeleton } from '@/components/layout/PageSkeleton';
import { PageGuide } from '@/components/ui/page-guide';
import { useAuth } from '@/features/auth/auth-context';
import { DailyBudgetDashboardCard } from '@/features/budget/DailyBudgetDashboardCard';
import { AnnualGoalCard } from './components/AnnualGoalCard';
import { CategoryDonutCard } from './components/CategoryDonutCard';
import { FinanceChartCard } from './components/FinanceChartCard';
import { GettingStartedCard } from './components/GettingStartedCard';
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
  /** Setup checklist for new users; it loads its own API data, so only the API dashboard shows it. */
  showGettingStarted?: boolean;
}

// Mirrors apps/api/src/modules/reporting/dashboard.service.ts (current month, user's time zone).
const KPI_INFO = {
  income:
    'Tổng các khoản thu có ngày trong tháng này. Không tính chuyển khoản giữa các tài khoản, tiền rút từ quỹ tiết kiệm hay số dư ban đầu của tài khoản.',
  expense:
    'Tổng các khoản chi có ngày trong tháng này, đã trừ tiền được hoàn lại. Chuyển khoản giữa các tài khoản và tiền nạp vào quỹ tiết kiệm không bị tính là chi tiêu.',
  savings:
    'Thu nhập − Chi tiêu của tháng này: phần tiền còn dư, âm nếu chi nhiều hơn thu. Đây không phải số dư tài khoản hay số tiền trong quỹ tiết kiệm.',
  budget:
    'Hạn mức trong ngân sách tháng này trừ số đã chi ở các danh mục có trong ngân sách. Thanh tiến độ là % hạn mức đã dùng; số âm nghĩa là đã chi vượt.',
  noBudget:
    'Bạn chưa lập ngân sách cho tháng này. Bấm vào thẻ để đặt mức chi tối đa cho từng danh mục.',
};

const DASHBOARD_GUIDE_STEPS = [
  'Thu nhập và Chi tiêu chỉ tính giao dịch có ngày trong tháng này; tiền được hoàn lại sẽ trừ vào Chi tiêu.',
  'Chuyển khoản giữa các tài khoản và tiền nạp quỹ tiết kiệm không bị tính là thu hay chi.',
  <>
    Tiết kiệm = Thu nhập − Chi tiêu (âm nếu chi nhiều hơn thu). Số dư từng ví, ngân hàng xem ở{' '}
    <Link to="/accounts" className="font-semibold text-info-text underline">
      trang Tài khoản
    </Link>
    .
  </>,
  'Ngân sách còn lại = hạn mức tháng này − số đã chi ở các danh mục có ngân sách; hiện “Chưa đặt” nếu bạn chưa lập.',
  'Bấm vào một thẻ để mở trang chi tiết; nút (i) ở góc thẻ giải thích cách tính con số đó.',
];

/**
 * Dashboard (D16 reference, Vietnamese UI). Every card reads from the
 * `DashboardData` view model; `DashboardPage` below supplies it from
 * `GET /dashboard` (unit tests use the fixed demo dataset instead).
 */
function DashboardView({ data, showGettingStarted = false }: DashboardViewProps) {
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
      info: KPI_INFO.income,
    },
    {
      tone: 'expense',
      label: 'Chi tiêu',
      value: formatVnd(kpis.expense.amount),
      icon: ShoppingCart,
      deltaPct: kpis.expense.deltaPct,
      to: '/transactions?type=EXPENSE',
      info: KPI_INFO.expense,
    },
    {
      tone: 'savings',
      label: 'Tiết kiệm',
      value: formatVnd(kpis.savings.amount),
      icon: PiggyBank,
      deltaPct: kpis.savings.deltaPct,
      to: '/financial',
      info: KPI_INFO.savings,
    },
    kpis.budget
      ? {
          tone: 'budget',
          label: 'Ngân sách còn lại',
          value: formatVnd(kpis.budget.remaining),
          icon: Target,
          budgetProgress: { pct: kpis.budget.usedPct },
          to: '/budgets',
          info: KPI_INFO.budget,
        }
      : {
          tone: 'budget',
          label: 'Ngân sách còn lại',
          value: 'Chưa đặt',
          icon: Target,
          to: '/budgets',
          info: KPI_INFO.noBudget,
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
        <PageGuide
          id="dashboard"
          summary="Bức tranh tài chính tháng này của bạn: thu, chi, phần còn dư và ngân sách, cùng sự kiện và món đồ sắp mua. Số liệu tự cập nhật sau mỗi giao dịch bạn lưu."
          steps={DASHBOARD_GUIDE_STEPS}
        />

        <QuickCaptureCard />

        {showGettingStarted ? <GettingStartedCard hasBudget={kpis.budget !== null} /> : null}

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

  if (data) return <DashboardView data={data} showGettingStarted />;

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
