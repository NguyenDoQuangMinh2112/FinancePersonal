import { useEffect, useState, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router';
import {
  CalendarDays,
  CircleAlert,
  House,
  Power,
  Sparkles,
  TrendingDown,
  Wallet,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { DataLoadState } from '@/components/layout/DataLoadState';
import { Button } from '@/components/ui/button';
import { PageGuide } from '@/components/ui/page-guide';
import { useAuth } from '@/features/auth/auth-context';
import { getApiErrorMessage } from '@/lib/api-client';
import { shellData } from '@/features/dashboard/shell-data';
import { cn } from '@/lib/utils';
import { BudgetSettingsCard } from './BudgetSettingsCard';
import { DailyBudgetCalendar } from './DailyBudgetCalendar';
import { DailyBudgetOverview } from './DailyBudgetOverview';
import { MonthlyBudgetTab } from './MonthlyBudgetTab';
import { useDailyBudget } from './useDailyBudget';
import type { DailyBudgetConfig } from './types';

interface ToastState {
  id: number;
  message: string;
}

type BudgetTab = 'monthly' | 'daily';

const BUDGET_TABS: ReadonlyArray<{ id: BudgetTab; label: string }> = [
  { id: 'monthly', label: 'Ngân sách tháng' },
  { id: 'daily', label: 'Hạn mức ngày' },
];

// Formulas and thresholds mirror apps/api/src/modules/budgets/budgets.service.ts.
const BUDGET_GUIDE_STEPS = [
  'Chọn tháng ở “Kỳ ngân sách”, bấm “Tạo ngân sách” rồi thêm từng danh mục chi với số tiền tối đa. Mỗi tháng có một ngân sách; bạn có thể sao chép từ tháng trước.',
  '“Thực tế” là tổng khoản chi trong tháng của các danh mục đó, đã trừ tiền được hoàn lại; mỗi giao dịch bạn ghi sẽ tự được cộng vào.',
  '% đã dùng = Thực tế ÷ Số tiền kế hoạch × 100. Dưới 80% là “Ổn”, từ 80% đến 100% là “Gần giới hạn”, trên 100% là “Vượt”; FinMate cũng nhắc trong chuông thông báo.',
  'Khoản chi ở danh mục chưa có trong ngân sách được cộng riêng ở dòng “Chi tiêu chưa có trong ngân sách”.',
  'Tab “Hạn mức ngày” (tuỳ chọn) chia một khoản tiền thành mức chi cho từng ngày và tự tính lại khi bạn chi vượt; nó tách biệt với ngân sách tháng.',
];

/**
 * “Hạn mức ngày” tab — optional daily spending allowance. Disabled by default:
 * until the user enables it, the tab shows only an explanatory card and the
 * enable control. Once enabled it shows settings, today/tomorrow summary,
 * reminders and the month calendar of allowances.
 */
function DailyBudgetTab({ notify }: { notify: (message: string) => void }) {
  const { config, plan, todayKey, categories, isLoading, loadError, retry, saveConfig } =
    useDailyBudget();

  const enabled = plan.status !== 'DISABLED';

  const handleEnable = async () => {
    try {
      await saveConfig({ ...config, enabled: true, updatedAt: new Date().toISOString() });
      notify('Đã bật hạn mức chi tiêu mỗi ngày.');
    } catch (error) {
      notify(getApiErrorMessage(error, 'Không thể bật hạn mức chi tiêu.'));
    }
  };

  const handleDisable = async () => {
    try {
      await saveConfig({ ...config, enabled: false, updatedAt: new Date().toISOString() });
      notify('Đã tắt hạn mức chi tiêu mỗi ngày.');
    } catch (error) {
      notify(getApiErrorMessage(error, 'Không thể tắt hạn mức chi tiêu.'));
    }
  };

  const handleSave = async (next: DailyBudgetConfig, message: string) => {
    try {
      await saveConfig(next);
      notify(message);
    } catch (error) {
      notify(getApiErrorMessage(error, 'Không thể lưu thiết lập hạn mức chi tiêu.'));
    }
  };

  return isLoading || loadError ? (
    <DataLoadState
      loading={isLoading}
      error={loadError}
      onRetry={retry}
      label="Đang tải hạn mức chi tiêu…"
    />
  ) : !enabled ? (
    <section
      aria-labelledby="budget-disabled-heading"
      className="rounded-card border border-border bg-card p-5 shadow-card sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="flex size-11 shrink-0 items-center justify-center rounded-inner bg-[#f7f5ff] text-primary"
          >
            <CalendarDays className="size-[22px]" strokeWidth={2} />
          </span>
          <div>
            <h2
              id="budget-disabled-heading"
              className="font-display text-[19px] font-bold leading-7 tracking-[-0.015em] text-navy-950"
            >
              Hạn mức chi tiêu mỗi ngày
            </h2>
            <p className="mt-0.5 max-w-[560px] text-[13px] leading-5 text-text-secondary">
              Tính năng này đang tắt. Bạn có thể bật khi muốn chia một khoản ngân sách thành hạn mức
              cho từng ngày, ví dụ 2.000.000đ cho 30 ngày để chi ăn uống, đi lại và đi chơi.
            </p>
          </div>
        </div>
        <span className="rounded-pill border border-border bg-surface-subtle px-3 py-1 text-[11px] font-semibold text-text-secondary">
          Đang tắt
        </span>
      </div>

      <div className="mt-6 grid gap-3 md:grid-cols-3">
        <div className="rounded-inner border border-border bg-surface-subtle p-4">
          <Wallet className="size-[18px] text-primary" aria-hidden="true" />
          <h3 className="mt-2 font-display text-[14px] font-bold text-navy-950">
            1. Chia đều theo kỳ
          </h3>
          <p className="mt-1 text-[12px] leading-5 text-text-secondary">
            Chọn tổng ngân sách, ngày bắt đầu và số ngày (mặc định 30). FinMate tính hạn mức cho mỗi
            ngày trong lịch.
          </p>
        </div>
        <div className="rounded-inner border border-border bg-surface-subtle p-4">
          <TrendingDown className="size-[18px] text-warning" aria-hidden="true" />
          <h3 className="mt-2 font-display text-[14px] font-bold text-navy-950">
            2. Tự cân lại khi vượt
          </h3>
          <p className="mt-1 text-[12px] leading-5 text-text-secondary">
            Ví dụ 60.000đ cho 2 ngày, ngày 1 chi 50.000đ thì ngày 2 chỉ còn 10.000đ. Lịch và nhắc
            nhở tự cập nhật theo số tiền thực chi.
          </p>
        </div>
        <div className="rounded-inner border border-border bg-surface-subtle p-4">
          <House className="size-[18px] text-success" aria-hidden="true" />
          <h3 className="mt-2 font-display text-[14px] font-bold text-navy-950">
            3. Chỉ tính khoản bạn chọn
          </h3>
          <p className="mt-1 text-[12px] leading-5 text-text-secondary">
            Chỉ khoản chi thuộc danh mục bạn tích mới trừ vào hạn mức; thu nhập không bị trừ. Bỏ
            tích các khoản cố định như tiền nhà để tách riêng.
          </p>
        </div>
      </div>

      <div className="mt-5 flex flex-col gap-3 rounded-inner border border-warning/35 bg-warning-bg/70 p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-start gap-2 text-[12px] leading-5 text-warning-text">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            Chỉ bật khi bạn muốn dùng. Khi tắt, lịch và tiện ích trên Dashboard sẽ ẩn hoàn toàn.
          </span>
        </p>
        <Button type="button" onClick={handleEnable} className="shrink-0">
          <Power className="size-4" aria-hidden="true" />
          Bật hạn mức chi tiêu
        </Button>
      </div>
    </section>
  ) : (
    <>
      <BudgetSettingsCard
        key={`${config.updatedAt}-${plan.today}`}
        config={config}
        categories={categories}
        defaultStartDate={todayKey}
        onSave={handleSave}
        onDisable={handleDisable}
      />
      <DailyBudgetOverview plan={plan} />
      <DailyBudgetCalendar
        key={`${plan.today}-${plan.periodStart ?? 'none'}-${plan.periodEnd ?? 'none'}-${config.updatedAt}`}
        plan={plan}
      />
    </>
  );
}

/**
 * `/budgets` — two URL-synced tabs (`?tab=monthly|daily`, default monthly):
 * the monthly category budget (docs/DESIGN_SYSTEM.md §9.6) and the optional
 * daily spending allowance. The two are separate plans and never mix numbers.
 */
export function BudgetPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [toast, setToast] = useState<ToastState | null>(null);
  const tab: BudgetTab = searchParams.get('tab') === 'daily' ? 'daily' : 'monthly';

  useEffect(() => {
    document.title = 'Ngân sách · FinMate';
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const notify = (message: string) => {
    setToast((current) => ({ id: (current?.id ?? 0) + 1, message }));
  };

  const selectTab = (next: BudgetTab) => {
    // Keep `year`/`month` so switching tabs does not lose the selected period.
    setSearchParams(
      (current) => {
        const params = new URLSearchParams(current);
        params.set('tab', next);
        return params;
      },
      { replace: true },
    );
  };

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const next: BudgetTab = tab === 'monthly' ? 'daily' : 'monthly';
    selectTab(next);
    document.getElementById(`budget-tab-${next}`)?.focus();
  };

  return (
    <AppShell
      profile={{ displayName: user?.displayName ?? shellData.fallbackName }}
      asOfDate={shellData.asOfDate}
      notifications={shellData.notifications}
      notify={notify}
    >
      <div className="mx-auto max-w-5xl space-y-5">
        <section
          aria-labelledby="budget-page-heading"
          className="relative overflow-hidden rounded-card border border-[#bfe0fb] p-5 shadow-card sm:p-6"
          style={{
            backgroundImage:
              'radial-gradient(380px 200px at 92% 0%, rgba(56, 189, 248, 0.26), transparent 70%), radial-gradient(320px 180px at 4% 100%, rgba(79, 125, 243, 0.14), transparent 72%), linear-gradient(120deg, #e2f4ff 0%, #f0f9ff 52%, #eef2ff 100%)',
          }}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 200 200"
            className="pointer-events-none absolute -right-10 -top-10 size-56 opacity-55"
          >
            <rect
              x="34"
              y="36"
              width="132"
              height="128"
              rx="22"
              fill="none"
              stroke="#9bd4f8"
              strokeWidth="2"
            />
            <line x1="34" y1="72" x2="166" y2="72" stroke="#9bd4f8" strokeWidth="2" />
            <rect x="54" y="90" width="24" height="20" rx="6" fill="#bae6fd" />
            <rect x="88" y="90" width="24" height="20" rx="6" fill="#bae6fd" />
            <rect x="122" y="90" width="24" height="20" rx="6" fill="#7dd3fc" />
            <rect x="54" y="124" width="24" height="20" rx="6" fill="#bae6fd" />
            <rect x="88" y="124" width="24" height="20" rx="6" fill="#7dd3fc" />
          </svg>

          <div className="relative flex items-start gap-3">
            <span
              aria-hidden="true"
              className="flex size-12 shrink-0 items-center justify-center rounded-inner bg-[linear-gradient(140deg,#38bdf8_0%,#2563eb_100%)] text-white shadow-[0_10px_22px_rgba(37,99,235,0.26)]"
            >
              <Wallet className="size-6" strokeWidth={2} />
            </span>
            <div>
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#1d6fa5]">
                Kế hoạch chi tiêu
              </p>
              <h1
                id="budget-page-heading"
                className="mt-0.5 font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[28px]"
              >
                Ngân sách
              </h1>
              <p className="mt-0.5 max-w-[560px] text-sm leading-5 text-text-secondary">
                Lập ngân sách tháng theo danh mục để so sánh thực tế với kế hoạch, hoặc bật hạn mức
                chi tiêu tự động cho từng ngày.
              </p>
            </div>
          </div>
        </section>

        <PageGuide
          id="budgets"
          summary="Ngân sách tháng là kế hoạch chi tiêu: bạn đặt mức chi tối đa cho từng danh mục, FinMate so với số tiền đã chi thực tế để bạn biết còn được chi bao nhiêu. Ngân sách không làm thay đổi số dư tài khoản."
          steps={BUDGET_GUIDE_STEPS}
        />

        <div
          role="tablist"
          aria-label="Loại ngân sách"
          className="flex gap-1 border-b border-border"
        >
          {BUDGET_TABS.map((item) => {
            const selected = tab === item.id;
            return (
              <button
                key={item.id}
                id={`budget-tab-${item.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`budget-panel-${item.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => selectTab(item.id)}
                onKeyDown={onTabKeyDown}
                className={cn(
                  '-mb-px border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors',
                  selected
                    ? 'border-primary text-primary'
                    : 'border-transparent text-text-secondary hover:text-navy-900',
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div
          id={`budget-panel-${tab}`}
          role="tabpanel"
          aria-labelledby={`budget-tab-${tab}`}
          className="space-y-5"
        >
          {tab === 'monthly' ? (
            <MonthlyBudgetTab notify={notify} />
          ) : (
            <DailyBudgetTab notify={notify} />
          )}
        </div>
      </div>

      {toast && (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-0 bottom-28 z-50 flex justify-center px-4 lg:bottom-8"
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
