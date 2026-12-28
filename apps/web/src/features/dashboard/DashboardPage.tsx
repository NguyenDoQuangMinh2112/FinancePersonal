import { tr } from '@/lib/i18n';
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DEFAULT_TIMEZONE } from '@finmate/contracts';
import { Link } from 'react-router';
import { AppShell } from '@/components/layout/AppShell';
import { DashboardPageSkeleton } from '@/components/layout/PageSkeleton';
import { Button } from '@/components/ui/button';
import { PageGuide } from '@/components/ui/page-guide';
import { useAuth } from '@/features/auth/auth-context';
import { DailyBudgetDashboardCard } from '@/features/budget/DailyBudgetDashboardCard';
import { AnnualGoalCard } from './components/AnnualGoalCard';
import { CategorySpendCard } from './components/CategorySpendCard';
import { FinanceChartCard } from './components/FinanceChartCard';
import { GettingStartedCard } from './components/GettingStartedCard';
import { MonthSummary } from './components/MonthSummary';
import { QuickCaptureCard } from './components/QuickCaptureCard';
import { RecentActivityCard } from './components/RecentActivityCard';
import { ShoppingPlanCard } from './components/ShoppingPlanCard';
import { SpendingAlertBanner } from './components/SpendingAlertBanner';
import { UpcomingEventsCard } from './components/UpcomingEventsCard';
import { getApiErrorMessage } from '@/lib/api-client';
import { USE_PREVIEW_STORES } from '@/lib/runtime-mode';
import { dateKeyInZone, fetchDashboard, toDashboardData } from './dashboard-api';
import { dashboardDemoData } from './demo-data';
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
  income: tr(
    'Tổng các khoản thu có ngày trong tháng này. Không tính chuyển khoản giữa các tài khoản, tiền rút từ quỹ tiết kiệm hay số dư ban đầu của tài khoản.',
  ),
  expense: tr(
    'Tổng các khoản chi có ngày trong tháng này, đã trừ tiền được hoàn lại. Chuyển khoản giữa các tài khoản và tiền nạp vào quỹ tiết kiệm không bị tính là chi tiêu.',
  ),
  savings: tr(
    'Thu nhập − Chi tiêu của tháng này: phần tiền còn dư, âm nếu chi nhiều hơn thu. Đây không phải số dư tài khoản hay số tiền trong quỹ tiết kiệm.',
  ),
  budget: tr(
    'Hạn mức trong ngân sách tháng này trừ số đã chi ở các danh mục có trong ngân sách. Thanh tiến độ là % hạn mức đã dùng; số âm nghĩa là đã chi vượt.',
  ),
  noBudget: tr(
    'Bạn chưa lập ngân sách cho tháng này. Bấm vào “Chưa đặt” để đặt mức chi tối đa cho từng danh mục.',
  ),
};

const DASHBOARD_GUIDE_STEPS = [
  tr(
    'Thu nhập và Chi tiêu chỉ tính giao dịch có ngày trong tháng này; tiền được hoàn lại sẽ trừ vào Chi tiêu.',
  ),
  tr('Chuyển khoản giữa các tài khoản và tiền nạp quỹ tiết kiệm không bị tính là thu hay chi.'),
  <>
    {tr(
      'Tiết kiệm = Thu nhập − Chi tiêu (âm nếu chi nhiều hơn thu). Số dư từng ví, ngân hàng xem ở ',
    )}
    <Link to="/accounts" className="font-semibold text-info-text underline">
      {tr('trang Tài khoản')}
    </Link>
    .
  </>,
  tr(
    'Ngân sách còn lại = hạn mức tháng này − số đã chi ở các danh mục có ngân sách; hiện “Chưa đặt” nếu bạn chưa lập.',
  ),
  tr('Bấm vào một con số để mở trang chi tiết; nút (i) bên cạnh giải thích cách tính con số đó.'),
];

/**
 * Dashboard (D16 reference, Vietnamese UI). Every card reads from the
 * `DashboardData` view model; `DashboardPage` below supplies it from
 * `GET /dashboard` (unit tests use the fixed demo dataset instead).
 */
function DashboardView({ data, showGettingStarted = false }: DashboardViewProps) {
  const { user } = useAuth();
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

  return (
    <AppShell
      heroMode="full"
      profile={{ displayName: user?.displayName ?? data.profile.displayName }}
      asOfDate={data.asOfDate}
      notifications={data.notifications}
      notify={notify}
    >
      <div className="space-y-5">
        <PageGuide
          id="dashboard"
          summary={tr(
            'Bức tranh tài chính tháng này của bạn: thu, chi, phần còn dư và ngân sách, cùng sự kiện và món đồ sắp mua. Số liệu tự cập nhật sau mỗi giao dịch bạn lưu.',
          )}
          steps={DASHBOARD_GUIDE_STEPS}
        />

        {showGettingStarted ? <GettingStartedCard hasBudget={kpis.budget !== null} /> : null}

        <MonthSummary kpis={kpis} info={KPI_INFO} />

        {data.alert ? <SpendingAlertBanner alert={data.alert} /> : null}

        {/* The daily budget card renders nothing until it is enabled; the capture card then takes the row. */}
        <div className="grid gap-5 lg:grid-cols-2 lg:[&>*:only-child]:col-span-2">
          <QuickCaptureCard />
          <DailyBudgetDashboardCard />
        </div>

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(290px,360px)]">
          <FinanceChartCard
            year={data.financeYear.year}
            months={data.financeYear.months}
            highlightMonth={data.financeYear.highlightMonth}
          />
          <UpcomingEventsCard events={data.upcomingEvents} />
        </div>

        {/* `xl`: the goal bar takes a row of its own above the lists. Phones show three rows per list. */}
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <AnnualGoalCard goal={data.annualGoal} className="xl:col-span-3" />
          <CategorySpendCard categories={data.categories} />
          <ShoppingPlanCard items={data.shoppingPlan} />
          <RecentActivityCard
            items={data.recentActivity}
            timeZone={user?.timezone ?? DEFAULT_TIMEZONE}
          />
        </div>
      </div>

      {toast && (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4 lg:bottom-6"
        >
          <p className="enter-message max-w-md rounded-inner border border-border bg-card px-4 py-2.5 text-[13px] font-medium leading-5 text-navy-950 shadow-popover">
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
        heroMode="full"
        profile={{ displayName: user?.displayName ?? shellData.fallbackName }}
        asOfDate={shellData.asOfDate}
        notifications={shellData.notifications}
        notify={() => undefined}
      >
        <div
          role="alert"
          className="rounded-card border border-danger/30 bg-danger-bg p-5 text-[13px] text-danger-text"
        >
          <p className="font-semibold">{tr('Không tải được dữ liệu Dashboard.')}</p>
          <p className="mt-1">{getApiErrorMessage(query.error)}</p>
          <Button variant="outline" className="mt-3" onClick={() => void query.refetch()}>
            {tr('Thử lại')}
          </Button>
        </div>
      </AppShell>
    );
  }

  return <DashboardPageSkeleton />;
}

export function DashboardPage() {
  return USE_PREVIEW_STORES ? <DashboardView data={dashboardDemoData} /> : <ApiDashboard />;
}
