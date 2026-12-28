import { tr } from '@/lib/i18n';
import { useEffect, useState, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router';
import { Power } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { DataLoadState } from '@/components/layout/DataLoadState';
import { Button } from '@/components/ui/button';
import { PageGuide } from '@/components/ui/page-guide';
import { useAuth } from '@/features/auth/auth-context';
import { getApiErrorMessage } from '@/lib/api-client';
import { shellData } from '@/features/dashboard/shell-data';
import { Toast } from '@/features/goals/components/Toast';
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
  { id: 'monthly', label: tr('Ngân sách tháng') },
  { id: 'daily', label: tr('Hạn mức ngày') },
];

// Formulas and thresholds mirror apps/api/src/modules/budgets/budgets.service.ts.
const BUDGET_GUIDE_STEPS = [
  tr(
    'Chọn tháng và năm ngay dưới hai tab, bấm “Tạo ngân sách” rồi thêm từng danh mục chi với số tiền tối đa. Mỗi tháng có một ngân sách; bạn có thể sao chép từ tháng trước.',
  ),
  tr(
    '“Thực tế” là tổng khoản chi trong tháng của các danh mục đó, đã trừ tiền được hoàn lại; mỗi giao dịch bạn ghi sẽ tự được cộng vào.',
  ),
  tr(
    '% đã dùng = Thực tế ÷ Số tiền kế hoạch × 100. Dưới 80% là “Ổn”, từ 80% đến 100% là “Gần giới hạn”, trên 100% là “Vượt”; FinMate cũng nhắc trong chuông thông báo.',
  ),
  tr(
    'Khoản chi ở danh mục chưa có trong ngân sách được cộng riêng ở dòng “Chi tiêu chưa có trong ngân sách”.',
  ),
  tr(
    'Tab “Hạn mức ngày” (tuỳ chọn) chia một khoản tiền thành mức chi cho từng ngày và tự tính lại khi bạn chi vượt; nó tách biệt với ngân sách tháng.',
  ),
];

/** How the daily allowance works, shown only while the feature is off. */
const DAILY_BUDGET_STEPS = [
  {
    title: tr('1. Chia đều theo kỳ'),
    body: tr(
      'Chọn tổng ngân sách, ngày bắt đầu và số ngày (mặc định 30). FinMate tính hạn mức cho mỗi ngày trong lịch.',
    ),
  },
  {
    title: tr('2. Tự cân lại khi vượt'),
    body: tr(
      'Ví dụ 60.000đ cho 2 ngày, ngày 1 chi 50.000đ thì ngày 2 chỉ còn 10.000đ. Lịch và nhắc nhở tự cập nhật theo số tiền thực chi.',
    ),
  },
  {
    title: tr('3. Chỉ tính khoản bạn chọn'),
    body: tr(
      'Chỉ khoản chi thuộc danh mục bạn tích mới trừ vào hạn mức; thu nhập không bị trừ. Bỏ tích các khoản cố định như tiền nhà để tách riêng.',
    ),
  },
];

/**
 * “Hạn mức ngày” tab: optional daily spending allowance. Disabled by default:
 * until the user enables it, the tab shows only an explanatory card and the
 * enable control. Once enabled it shows today's figures first, then the
 * month calendar of allowances and the settings.
 */
function DailyBudgetTab({ notify }: { notify: (message: string) => void }) {
  const { config, plan, todayKey, categories, isLoading, loadError, retry, saveConfig } =
    useDailyBudget();

  const enabled = plan.status !== 'DISABLED';

  const handleEnable = async () => {
    try {
      await saveConfig({ ...config, enabled: true, updatedAt: new Date().toISOString() });
      notify(tr('Đã bật hạn mức chi tiêu mỗi ngày.'));
    } catch (error) {
      notify(getApiErrorMessage(error, tr('Không thể bật hạn mức chi tiêu.')));
    }
  };

  const handleDisable = async () => {
    try {
      await saveConfig({ ...config, enabled: false, updatedAt: new Date().toISOString() });
      notify(tr('Đã tắt hạn mức chi tiêu mỗi ngày.'));
    } catch (error) {
      notify(getApiErrorMessage(error, tr('Không thể tắt hạn mức chi tiêu.')));
    }
  };

  const handleSave = async (next: DailyBudgetConfig, message: string) => {
    try {
      await saveConfig(next);
      notify(message);
    } catch (error) {
      notify(getApiErrorMessage(error, tr('Không thể lưu thiết lập hạn mức chi tiêu.')));
    }
  };

  return isLoading || loadError ? (
    <DataLoadState
      loading={isLoading}
      error={loadError}
      onRetry={retry}
      label={tr('Đang tải hạn mức chi tiêu…')}
    />
  ) : !enabled ? (
    <section
      aria-labelledby="budget-disabled-heading"
      className="rounded-card border border-border bg-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 p-4 sm:p-5">
        <div>
          <h2
            id="budget-disabled-heading"
            className="font-display text-[19px] font-bold leading-7 tracking-[-0.015em] text-navy-950"
          >
            {tr('Hạn mức chi tiêu mỗi ngày')}
          </h2>
          <p className="mt-0.5 max-w-[560px] text-[13px] leading-5 text-text-secondary">
            {tr(
              'Tính năng này đang tắt. Bạn có thể bật khi muốn chia một khoản ngân sách thành hạn mức cho từng ngày, ví dụ 2.000.000đ cho 30 ngày để chi ăn uống, đi lại và đi chơi.',
            )}
          </p>
        </div>
        <span className="rounded-control border border-border bg-surface-subtle px-2 py-0.5 text-[11px] font-semibold text-text-secondary">
          {tr('Đang tắt')}
        </span>
      </div>

      <div className="grid divide-y divide-border border-y border-border md:grid-cols-3 md:divide-x md:divide-y-0">
        {DAILY_BUDGET_STEPS.map((step) => (
          <div key={step.title} className="px-4 py-3.5 sm:px-5 sm:py-4">
            <h3 className="font-display text-[14px] font-bold text-navy-950">{step.title}</h3>
            <p className="mt-1 text-[12.5px] leading-5 text-text-secondary">{step.body}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <p className="text-[12.5px] leading-5 text-text-secondary">
          {tr(
            'Chỉ bật khi bạn muốn dùng. Khi tắt, lịch và tiện ích trên Dashboard sẽ ẩn hoàn toàn.',
          )}
        </p>
        <Button type="button" onClick={handleEnable} className="shrink-0">
          <Power className="size-4" aria-hidden="true" />
          {tr('Bật hạn mức chi tiêu')}
        </Button>
      </div>
    </section>
  ) : (
    <>
      <DailyBudgetOverview plan={plan} />
      {/* The calendar is read daily, the settings rarely: calendar first, settings beside or below. */}
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <DailyBudgetCalendar
          key={`${plan.today}-${plan.periodStart ?? 'none'}-${plan.periodEnd ?? 'none'}-${config.updatedAt}`}
          plan={plan}
        />
        <BudgetSettingsCard
          key={`${config.updatedAt}-${plan.today}`}
          config={config}
          categories={categories}
          defaultStartDate={todayKey}
          onSave={handleSave}
          onDisable={handleDisable}
        />
      </div>
    </>
  );
}

/**
 * `/budgets`: two URL-synced tabs (`?tab=monthly|daily`, default monthly):
 * the monthly category budget (docs/DESIGN_SYSTEM.md §9.6) and the optional
 * daily spending allowance. The two are separate plans and never mix numbers.
 */
export function BudgetPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [toast, setToast] = useState<ToastState | null>(null);
  const tab: BudgetTab = searchParams.get('tab') === 'daily' ? 'daily' : 'monthly';

  useEffect(() => {
    document.title = tr('Ngân sách · FinMate');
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
      <div className="space-y-5">
        <section aria-labelledby="budget-page-heading" className="ledger-rule">
          <h1
            id="budget-page-heading"
            className="font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[28px]"
          >
            {tr('Ngân sách')}
          </h1>
          <p className="mt-1 text-sm leading-5 text-text-secondary">
            {tr(
              'Lập ngân sách tháng theo danh mục để so sánh thực tế với kế hoạch, hoặc bật hạn mức chi tiêu tự động cho từng ngày.',
            )}
          </p>
        </section>

        <PageGuide
          id="budgets"
          summary={tr(
            'Ngân sách tháng là kế hoạch chi tiêu: bạn đặt mức chi tối đa cho từng danh mục, FinMate so với số tiền đã chi thực tế để bạn biết còn được chi bao nhiêu. Ngân sách không làm thay đổi số dư tài khoản.',
          )}
          steps={BUDGET_GUIDE_STEPS}
        />

        <div
          role="tablist"
          aria-label={tr('Loại ngân sách')}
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
                  '-mb-px min-h-11 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors',
                  selected
                    ? 'border-primary text-info-text'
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

      <Toast message={toast?.message ?? null} />
    </AppShell>
  );
}
