import { tr } from '@/lib/i18n';
import { useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileSpreadsheet, FileText, LoaderCircle, Mail } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import type { AnnualReportDto, BudgetStatus, MonthlyReportDto } from '@finmate/contracts';
import { AppShell } from '@/components/layout/AppShell';
import { DataLoadState } from '@/components/layout/DataLoadState';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { PageGuide } from '@/components/ui/page-guide';
import { useAuth } from '@/features/auth/auth-context';
import {
  BUDGET_STATUS_LABELS,
  clampPercent,
  formatPercentDisplay,
  parseBudgetPeriodFromParams,
} from '@/features/budget/monthly-budget-format';
import { shellData } from '@/features/dashboard/shell-data';
import { Toast } from '@/features/goals/components/Toast';
import {
  ANNUAL_GOAL_STATUS_LABELS,
  SAVINGS_GOAL_STATUS_LABELS,
  barPercent,
  formatPercent,
  statusBadgeClass,
} from '@/features/goals/format';
import { EMAIL_DIGEST_SETTINGS_PATH } from '@/features/notifications/labels';
import { formatDateDisplay, formatVndMoney } from '@/features/transactions/format';
import { getApiErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { MiloInsightCard } from './MiloInsightCard';
import {
  CategoryTable,
  NetCashFlowBars,
  PeriodControls,
  ReportCard,
  SummaryPanel,
} from './report-components';
import {
  budgetBarClass,
  formatSignedMoney,
  isNegativeMoney,
  isZeroMoney,
  signedMoneyTone,
} from './report-format';
import { CATEGORY_TABLE_INFO, KPI_INFO, NET_CASH_FLOW_BARS_INFO } from './report-info';
import {
  downloadReport,
  fetchAnnualReport,
  fetchMonthlyReport,
  reportKeys,
  type ExportFormat,
} from './reports-api';

type ReportTab = 'monthly' | 'annual';

const TABS: ReadonlyArray<{ value: ReportTab; label: string }> = [
  { value: 'monthly', label: tr('Tháng') },
  { value: 'annual', label: tr('Năm') },
];

const EXPORTS: ReadonlyArray<{ format: ExportFormat; label: string; icon: typeof FileText }> = [
  { format: 'xlsx', label: 'Excel', icon: FileSpreadsheet },
  { format: 'pdf', label: 'PDF', icon: FileText },
];

const BUDGET_BADGE: Record<BudgetStatus, string> = {
  OK: 'bg-success-bg text-success-text',
  WARNING: 'bg-warning-bg text-warning-text',
  OVER: 'bg-danger-bg text-danger-text',
};

function budgetStatus(value: string): BudgetStatus {
  return value === 'WARNING' || value === 'OVER' ? value : 'OK';
}

/**
 * `/reports`: formal monthly and annual reports (DESIGN_SYSTEM §9.12). Every
 * figure comes from `GET /reports/{monthly|annual}`; tab and period live in
 * `?tab=&year=&month=`, and exports are authenticated downloads.
 */
export function ReportsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: ReportTab = searchParams.get('tab') === 'annual' ? 'annual' : 'monthly';
  const { year, month } = parseBudgetPeriodFromParams(searchParams);
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const [exporting, setExporting] = useState<Record<ExportFormat, boolean>>({
    xlsx: false,
    pdf: false,
  });

  useEffect(() => {
    document.title = tr('Báo cáo · FinMate');
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const notify = (message: string) => {
    setToast((current) => ({ id: (current?.id ?? 0) + 1, message }));
  };

  const updateParams = (next: { tab?: ReportTab; year: number; month: number }) => {
    setSearchParams(
      (current) => {
        const params = new URLSearchParams(current);
        params.set('tab', next.tab ?? tab);
        params.set('year', String(next.year));
        params.set('month', String(next.month));
        return params;
      },
      { replace: true },
    );
  };

  const runExport = async (format: ExportFormat) => {
    setExporting((current) => ({ ...current, [format]: true }));
    try {
      await downloadReport(tab, tab === 'monthly' ? { year, month, format } : { year, format });
      notify(format === 'xlsx' ? tr('Đã tải báo cáo Excel.') : tr('Đã tải báo cáo PDF.'));
    } catch (error) {
      notify(getApiErrorMessage(error, tr('Không thể xuất báo cáo. Vui lòng thử lại.')));
    } finally {
      setExporting((current) => ({ ...current, [format]: false }));
    }
  };

  return (
    <AppShell
      profile={{ displayName: user?.displayName ?? shellData.fallbackName }}
      asOfDate={shellData.asOfDate}
      notifications={shellData.notifications}
      notify={notify}
    >
      <div className="space-y-5">
        <section aria-labelledby="reports-page-heading" className="ledger-rule">
          <h1
            id="reports-page-heading"
            className="font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[28px]"
          >
            {tr('Báo cáo')}
          </h1>
          <p className="mt-1 text-sm leading-5 text-text-secondary">
            {tr(
              '{0} · số liệu thực tế từ sổ giao dịch.',
              tab === 'monthly' ? tr('Tháng {0}/{1}', month, year) : tr('Năm {0}', year),
            )}
          </p>
        </section>

        <PageGuide
          id="reports"
          summary={tr(
            'Báo cáo tổng hợp thu, chi và tiết kiệm của bạn theo tháng hoặc cả năm, tính từ các giao dịch đã ghi. Bạn có thể tải về dạng Excel hoặc PDF.',
          )}
          steps={[
            tr(
              'Chọn tab Tháng hoặc Năm rồi chọn kỳ. Ở tab Năm, bấm một cột hoặc tên tháng để mở báo cáo của tháng đó.',
            ),
            tr(
              'Chi tiêu ròng = tổng khoản chi − tiền được hoàn lại; Dòng tiền ròng (tiết kiệm thực tế) = Thu nhập − Chi tiêu ròng. Chuyển khoản và tiền nạp quỹ tiết kiệm không tính là thu hay chi.',
            ),
            <>
              {tr(
                'Tiết kiệm kế hoạch là số tiền cần để dành cho các mục tiêu năm theo số tiền, đặt ở ',
              )}
              <Link to="/goals" className="font-semibold underline">
                {tr('Mục tiêu năm')}
              </Link>
              {tr('. Chênh lệch = tiết kiệm thực tế − kế hoạch.')}
            </>,
            <>
              {tr('So sánh ngân sách đối chiếu hạn mức tháng (đặt ở ')}
              <Link to="/budgets" className="font-semibold underline">
                {tr('Ngân sách')}
              </Link>
              {tr(
                ') với chi tiêu ròng của các danh mục đó; phần chi ở danh mục chưa có hạn mức là “Chi tiêu ngoài ngân sách”.',
              )}
            </>,
            tr('Báo cáo tự cập nhật khi bạn thêm, sửa hay xoá giao dịch.'),
          ]}
        />

        {/* One row from tablet up; on phones the period drops to a second row. */}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 sm:justify-start">
          <div role="tablist" aria-label={tr('Loại báo cáo')} className="flex gap-2">
            {TABS.map((item) => (
              <button
                key={item.value}
                type="button"
                role="tab"
                aria-selected={tab === item.value}
                onClick={() => updateParams({ tab: item.value, year, month })}
                className={cn(
                  'h-11 rounded-control border px-4 text-[13px] font-semibold transition-colors lg:h-10',
                  tab === item.value
                    ? 'border-primary bg-info-bg text-info-text'
                    : 'border-border bg-card text-text-secondary hover:bg-surface-hover',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="max-sm:order-last max-sm:w-full">
            <PeriodControls
              mode={tab}
              year={year}
              month={month}
              idPrefix="reports-period"
              onChange={(nextYear, nextMonth) => updateParams({ year: nextYear, month: nextMonth })}
            />
          </div>
          {/* Below 1340px the row only fits with short labels; the full names stay for screen readers. */}
          <div className="flex gap-2 sm:ml-auto">
            {EXPORTS.map(({ format, label, icon: Icon }) => (
              <Button
                key={format}
                type="button"
                variant="outline"
                className="px-3 min-[1340px]:px-4"
                aria-label={tr('Xuất {0}', label)}
                disabled={exporting[format]}
                onClick={() => void runExport(format)}
              >
                {exporting[format] ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Icon className="hidden size-4 min-[1340px]:block" aria-hidden="true" />
                )}
                <span>
                  <span className="hidden min-[1340px]:inline">{tr('Xuất ')}</span>
                  {label}
                </span>
              </Button>
            ))}
            <Button asChild variant="ghost" className="px-3 min-[1340px]:px-4">
              <Link to={EMAIL_DIGEST_SETTINGS_PATH} title={tr('Nhận báo cáo qua email')}>
                <Mail className="size-4" aria-hidden="true" />
                <span className="sr-only min-[1340px]:not-sr-only">
                  {tr('Nhận báo cáo qua email')}
                </span>
              </Link>
            </Button>
          </div>
        </div>

        <div
          role="tabpanel"
          aria-label={tab === 'monthly' ? tr('Báo cáo tháng') : tr('Báo cáo năm')}
          className="space-y-5"
        >
          {tab === 'monthly' ? (
            <MonthlyReportView year={year} month={month} enabled={Boolean(user)} />
          ) : (
            <AnnualReportView
              year={year}
              enabled={Boolean(user)}
              onSelectMonth={(nextMonth) =>
                updateParams({ tab: 'monthly', year, month: nextMonth })
              }
            />
          )}
        </div>
      </div>
      <Toast message={toast?.message ?? null} />
    </AppShell>
  );
}

function MonthlyReportView({
  year,
  month,
  enabled,
}: {
  year: number;
  month: number;
  enabled: boolean;
}) {
  const query = useQuery({
    queryKey: reportKeys.monthly(year, month),
    queryFn: () => fetchMonthlyReport(year, month),
    enabled,
  });
  const insight = <MiloInsightCard month={`${year}-${String(month).padStart(2, '0')}`} />;

  if (query.isLoading || query.isError) {
    return (
      <>
        <DataLoadState
          loading={query.isLoading}
          error={
            query.isError
              ? getApiErrorMessage(query.error, tr('Không thể tải báo cáo tháng.'))
              : null
          }
          onRetry={() => void query.refetch()}
          label={tr('Đang tải báo cáo tháng…')}
        />
        {insight}
      </>
    );
  }
  const report = query.data;
  if (!report) return insight;
  return <MonthlyReportContent report={report} insight={insight} />;
}

function MonthlyReportContent({
  report,
  insight,
}: {
  report: MonthlyReportDto;
  insight: ReactNode;
}) {
  const { summary, budgetTotals, period } = report;
  const budgetsLink = `/budgets?tab=monthly&year=${period.year}&month=${period.month}`;
  const status = budgetTotals ? budgetStatus(budgetTotals.status) : 'OK';

  return (
    <div className="space-y-5">
      {summary.transactionCount === 0 ? <EmptyPeriodBanner /> : null}

      <SummaryPanel
        label={tr('Tổng quan tháng {0}/{1}', period.month, period.year)}
        lead={{
          label: tr('Dòng tiền ròng'),
          value: formatSignedMoney(summary.netCashFlow),
          tone: signedMoneyTone(summary.netCashFlow),
          hint: tr('Tiết kiệm thực tế'),
          info: KPI_INFO.netCashFlow,
        }}
        figures={[
          {
            label: tr('Thu nhập'),
            value: formatVndMoney(summary.income),
            tone: 'text-income',
            info: KPI_INFO.income,
          },
          {
            label: tr('Chi tiêu ròng'),
            value: formatVndMoney(summary.netExpenses),
            tone: 'text-expense',
            hint: tr(
              'Chi {0} · Hoàn {1}',
              formatVndMoney(summary.grossExpenses),
              formatVndMoney(summary.refunds),
            ),
            info: KPI_INFO.netExpenses,
          },
          {
            label: tr('Tiết kiệm kế hoạch'),
            value: formatVndMoney(summary.plannedSavings),
            hint: tr(
              'Thực tế {0} · Chênh lệch {1}',
              formatVndMoney(summary.actualSavings),
              formatSignedMoney(summary.savingsVariance),
            ),
            info: KPI_INFO.plannedSavings,
          },
          {
            label: tr('Số giao dịch'),
            value: String(summary.transactionCount),
            hint: `${formatDateDisplay(period.from)} – ${formatDateDisplay(period.to)}`,
          },
        ]}
      />

      {/* xl, not lg: at 1024px beside the sidebar the category table has no room for a neighbour. */}
      <div className="grid items-start gap-5 xl:grid-cols-12">
        <ReportCard
          title={tr('Phân bổ danh mục')}
          titleId="report-categories-heading"
          info={CATEGORY_TABLE_INFO}
          className="xl:col-span-7"
        >
          <CategoryTable
            categories={report.categories}
            caption={tr('Chi tiêu theo danh mục tháng {0}/{1}', period.month, period.year)}
          />
        </ReportCard>

        <div className="min-w-0 space-y-5 xl:col-span-5">
          <ReportCard
            title={tr('So sánh ngân sách')}
            titleId="report-budget-heading"
            info={tr(
              'Kế hoạch là tổng hạn mức của ngân sách tháng; Thực tế là chi tiêu ròng ở các danh mục có hạn mức. Tỷ lệ sử dụng = Thực tế ÷ Kế hoạch: dưới 80% là Ổn, từ 80% đến 100% là Gần giới hạn, trên 100% là Vượt.',
            )}
            action={
              <Link
                to={budgetsLink}
                className="-my-2 inline-flex min-h-11 items-center text-[12.5px] font-semibold text-primary hover:underline lg:min-h-10"
              >
                {budgetTotals ? tr('Xem theo danh mục') : tr('Lập ngân sách')}
              </Link>
            }
          >
            {budgetTotals ? (
              <div className="space-y-3">
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-2">
                  {[
                    [tr('Kế hoạch'), formatVndMoney(budgetTotals.planned)],
                    [tr('Thực tế'), formatVndMoney(budgetTotals.actual)],
                    [tr('Còn lại'), formatVndMoney(budgetTotals.remaining)],
                    [tr('Tỷ lệ sử dụng'), formatPercentDisplay(budgetTotals.utilizationPercent)],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-[12px] text-text-secondary">{label}</dt>
                      <dd className="mt-0.5 text-[15px] font-bold tabular-nums text-navy-950">
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
                <div className="flex items-center gap-3">
                  <div
                    role="progressbar"
                    aria-label={tr('Tỷ lệ sử dụng ngân sách tháng')}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={clampPercent(budgetTotals.utilizationPercent)}
                    className="h-2 flex-1 overflow-hidden rounded-full bg-surface-track"
                  >
                    <div
                      className={cn('h-full rounded-full', budgetBarClass(status))}
                      style={{ width: `${clampPercent(budgetTotals.utilizationPercent)}%` }}
                    />
                  </div>
                  <span
                    className={cn(
                      'shrink-0 rounded-control px-2 py-0.5 text-[11px] font-semibold',
                      BUDGET_BADGE[status],
                    )}
                  >
                    {BUDGET_STATUS_LABELS[status]}
                  </span>
                </div>
                {!isNegativeMoney(report.unbudgetedNetExpenses) &&
                !isZeroMoney(report.unbudgetedNetExpenses) ? (
                  <AlertBanner
                    tone="warning"
                    title={tr(
                      'Chi tiêu ngoài ngân sách: {0}',
                      formatVndMoney(report.unbudgetedNetExpenses),
                    )}
                  >
                    {tr('Phần chi ở các danh mục chưa có hạn mức trong tháng này.')}
                  </AlertBanner>
                ) : null}
              </div>
            ) : (
              <p className="py-2 text-[12.5px] leading-5 text-text-secondary">
                {tr(
                  'Chưa có ngân sách tháng này. Lập ngân sách để đặt hạn mức chi cho từng danh mục và theo dõi mức đã dùng tại đây.',
                )}
              </p>
            )}
          </ReportCard>
          {insight}
        </div>
      </div>
    </div>
  );
}

function AnnualReportView({
  year,
  enabled,
  onSelectMonth,
}: {
  year: number;
  enabled: boolean;
  onSelectMonth: (month: number) => void;
}) {
  const query = useQuery({
    queryKey: reportKeys.annual(year),
    queryFn: () => fetchAnnualReport(year),
    enabled,
  });

  if (query.isLoading || query.isError) {
    return (
      <DataLoadState
        loading={query.isLoading}
        error={
          query.isError ? getApiErrorMessage(query.error, tr('Không thể tải báo cáo năm.')) : null
        }
        onRetry={() => void query.refetch()}
        label={tr('Đang tải báo cáo năm…')}
      />
    );
  }
  const report = query.data;
  if (!report) return null;
  return <AnnualReportContent report={report} onSelectMonth={onSelectMonth} />;
}

function AnnualReportContent({
  report,
  onSelectMonth,
}: {
  report: AnnualReportDto;
  onSelectMonth: (month: number) => void;
}) {
  const { summary, period } = report;
  const hasTarget = !isZeroMoney(summary.annualSavingsTarget);

  return (
    <div className="space-y-5">
      {summary.transactionCount === 0 ? <EmptyPeriodBanner /> : null}

      <SummaryPanel
        label={tr('Tổng quan năm {0}', period.year)}
        lead={{
          label: tr('Tiết kiệm thực tế'),
          value: formatSignedMoney(summary.actualSavings),
          tone: signedMoneyTone(summary.actualSavings),
          info: tr('Tổng dòng tiền ròng (thu nhập − chi tiêu ròng) của các tháng trong năm.'),
        }}
        figures={[
          {
            label: tr('Thu nhập'),
            value: formatVndMoney(summary.income),
            tone: 'text-income',
            info: KPI_INFO.income,
          },
          {
            label: tr('Chi tiêu ròng'),
            value: formatVndMoney(summary.netExpenses),
            tone: 'text-expense',
            info: KPI_INFO.netExpenses,
          },
          {
            label: tr('Tiết kiệm kế hoạch'),
            value: formatVndMoney(summary.plannedSavings),
            info: KPI_INFO.plannedSavings,
          },
          {
            label: tr('Mục tiêu tiết kiệm năm'),
            value: hasTarget ? formatVndMoney(summary.annualSavingsTarget) : tr('Chưa đặt'),
            hint: hasTarget
              ? tr('Đạt {0}', formatPercent(summary.annualSavingsProgressPercent))
              : tr('Tạo mục tiêu năm theo số tiền để đặt'),
            info: tr(
              'Tổng số tiền mục tiêu của các mục tiêu năm theo số tiền trong năm này (đang thực hiện hoặc đã đạt). % đạt = tiết kiệm thực tế từ đầu năm đến nay ÷ mục tiêu.',
            ),
            progress: hasTarget
              ? {
                  pct: barPercent(summary.annualSavingsProgressPercent),
                  label: tr('Tiến độ mục tiêu tiết kiệm năm'),
                  barClass: 'bg-success',
                }
              : undefined,
          },
          {
            label: tr('Chênh lệch mục tiêu'),
            value:
              summary.targetVariance === null
                ? tr('Chưa có')
                : formatSignedMoney(summary.targetVariance),
            info: tr(
              'Tiết kiệm thực tế − mục tiêu tiết kiệm năm. Số âm là phần còn thiếu, số dương là phần vượt mục tiêu.',
            ),
            hint:
              summary.targetVariance === null
                ? tr('Chưa có mục tiêu để so sánh')
                : isNegativeMoney(summary.targetVariance)
                  ? tr('Còn thiếu so với mục tiêu')
                  : isZeroMoney(summary.targetVariance)
                    ? tr('Đạt đúng mục tiêu')
                    : tr('Vượt mục tiêu'),
          },
        ]}
      />

      <ReportCard
        title={tr('Hiệu suất theo tháng')}
        titleId="report-months-heading"
        info={tr(
          '{0} “Tốt nhất” và “Kém nhất” là tháng có dòng tiền ròng cao nhất và thấp nhất trong các tháng có giao dịch.',
          NET_CASH_FLOW_BARS_INFO,
        )}
      >
        <NetCashFlowBars months={report.monthly} year={period.year} onSelect={onSelectMonth} />
        <div className="mt-4 overflow-x-auto">
          {/* Phones: month, net and planned savings; the other columns fold under those two. */}
          <table className="w-full border-collapse text-left text-[12.5px] sm:min-w-[720px]">
            <caption className="sr-only">{tr('Hiệu suất theo tháng năm {0}', period.year)}</caption>
            <thead>
              <tr className="border-b border-border text-[11.5px] font-semibold text-text-secondary">
                <th scope="col" className="py-2 pr-3">
                  {tr('Tháng')}
                </th>
                <th scope="col" className="hidden py-2 pr-3 text-right sm:table-cell">
                  {tr('Thu nhập')}
                </th>
                <th scope="col" className="hidden py-2 pr-3 text-right sm:table-cell">
                  {tr('Chi tiêu ròng')}
                </th>
                <th scope="col" className="py-2 pr-3 text-right">
                  {tr('Dòng tiền ròng')}
                </th>
                <th scope="col" className="py-2 text-right sm:pr-3">
                  {tr('Tiết kiệm kế hoạch')}
                </th>
                <th scope="col" className="hidden py-2 pr-3 text-right sm:table-cell">
                  {tr('Ngân sách kế hoạch')}
                </th>
                <th scope="col" className="hidden py-2 text-right sm:table-cell">
                  {tr('Ngân sách thực tế')}
                </th>
              </tr>
            </thead>
            <tbody>
              {report.monthly.map((row) => {
                const best = report.bestMonth?.month === row.month;
                const worst = report.worstMonth?.month === row.month;
                const hasBudget = !isZeroMoney(row.budgetPlanned) || !isZeroMoney(row.budgetActual);
                return (
                  <tr key={row.month} className="border-b border-border last:border-0">
                    <th
                      scope="row"
                      className="whitespace-nowrap pr-1.5 max-sm:pb-2 max-sm:align-top sm:pr-3"
                    >
                      <span className="flex flex-col items-start gap-x-2 sm:flex-row sm:items-center">
                        <button
                          type="button"
                          aria-label={tr('Xem báo cáo tháng {0}/{1}', row.month, period.year)}
                          onClick={() => onSelectMonth(row.month)}
                          className="min-h-11 font-semibold text-primary hover:underline lg:min-h-10"
                        >
                          {tr('Tháng {0}', row.month)}
                        </button>
                        {best ? (
                          <span className="rounded-control bg-success-bg px-1.5 py-0.5 text-[11px] font-semibold text-success-text sm:px-2">
                            {tr('Tốt nhất')}
                          </span>
                        ) : null}
                        {worst ? (
                          <span className="rounded-control bg-danger-bg px-1.5 py-0.5 text-[11px] font-semibold text-danger-text sm:px-2">
                            {tr('Kém nhất')}
                          </span>
                        ) : null}
                      </span>
                    </th>
                    <td className="hidden py-2 pr-3 text-right tabular-nums sm:table-cell">
                      {formatVndMoney(row.income)}
                    </td>
                    <td className="hidden py-2 pr-3 text-right tabular-nums sm:table-cell">
                      {formatVndMoney(row.netExpenses)}
                    </td>
                    <td
                      className={cn(
                        'py-2 pr-1.5 text-right font-semibold tabular-nums max-sm:pt-3 max-sm:align-top sm:pr-3',
                        signedMoneyTone(row.netCashFlow),
                      )}
                    >
                      {formatSignedMoney(row.netCashFlow)}
                      <span className="mt-0.5 block text-[11.5px] font-normal leading-[18px] whitespace-nowrap text-text-secondary sm:hidden">
                        {tr('Thu {0}', formatVndMoney(row.income))}
                        <br />
                        {tr('Chi {0}', formatVndMoney(row.netExpenses))}
                      </span>
                    </td>
                    <td className="py-2 text-right tabular-nums text-text-secondary max-sm:pt-3 max-sm:align-top sm:pr-3">
                      {formatVndMoney(row.plannedSavings)}
                      {hasBudget ? (
                        <span className="mt-0.5 block text-[11.5px] leading-[18px] whitespace-nowrap sm:hidden">
                          {tr('Ngân sách {0}', formatVndMoney(row.budgetPlanned))}
                          <br />
                          {tr('Đã dùng {0}', formatVndMoney(row.budgetActual))}
                        </span>
                      ) : null}
                    </td>
                    <td className="hidden py-2 pr-3 text-right tabular-nums text-text-secondary sm:table-cell">
                      {formatVndMoney(row.budgetPlanned)}
                    </td>
                    <td className="hidden py-2 text-right tabular-nums text-text-secondary sm:table-cell">
                      {formatVndMoney(row.budgetActual)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </ReportCard>

      <div className="grid items-start gap-5 xl:grid-cols-12">
        <ReportCard
          title={tr('Phân bổ danh mục')}
          titleId="report-annual-categories-heading"
          info={CATEGORY_TABLE_INFO}
          className="xl:col-span-7"
        >
          <CategoryTable
            categories={report.categories}
            caption={tr('Chi tiêu theo danh mục năm {0}', period.year)}
          />
        </ReportCard>

        <div className="grid min-w-0 items-start gap-5 sm:grid-cols-2 xl:col-span-5 xl:grid-cols-1">
          <ReportCard title={tr('Mục tiêu năm')} titleId="report-annual-goals-heading">
            {report.annualGoals.length === 0 ? (
              <p className="py-2 text-[12.5px] text-text-secondary">
                {tr('Chưa có mục tiêu năm. ')}
                <Link to="/goals" className="font-semibold text-primary underline">
                  {tr('Tạo mục tiêu năm')}
                </Link>
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {report.annualGoals.map((goal) => (
                  <GoalRow
                    key={goal.id}
                    name={goal.title}
                    detail={goal.metric === 'COUNT' ? tr('Theo số lần') : tr('Theo số tiền')}
                    progressPercent={goal.progressPercent}
                    statusLabel={ANNUAL_GOAL_STATUS_LABELS[goal.status]}
                    statusClass={statusBadgeClass(goal.status)}
                  />
                ))}
              </ul>
            )}
          </ReportCard>
          <ReportCard title={tr('Quỹ tiết kiệm')} titleId="report-savings-goals-heading">
            {report.savingsGoals.length === 0 ? (
              <p className="py-2 text-[12.5px] text-text-secondary">
                {tr('Chưa có quỹ tiết kiệm. ')}
                <Link to="/savings" className="font-semibold text-primary underline">
                  {tr('Tạo quỹ tiết kiệm')}
                </Link>
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {report.savingsGoals.map((goal) => (
                  <GoalRow
                    key={goal.id}
                    name={goal.name}
                    detail={`${formatVndMoney(goal.currentBalance)} / ${formatVndMoney(goal.targetAmount)}`}
                    progressPercent={goal.progressPercent}
                    statusLabel={SAVINGS_GOAL_STATUS_LABELS[goal.status]}
                    statusClass={statusBadgeClass(goal.status)}
                  />
                ))}
              </ul>
            )}
          </ReportCard>
        </div>
      </div>
    </div>
  );
}

/** DESIGN_SYSTEM §9.12 empty-period banner, plus the next step. */
function EmptyPeriodBanner() {
  return (
    <AlertBanner tone="info">
      {tr('Chưa có hoạt động trong kỳ này. ')}
      <Link to="/transactions?new=1" className="font-semibold underline">
        {tr('Thêm giao dịch')}
      </Link>
    </AlertBanner>
  );
}

function GoalRow({
  name,
  detail,
  progressPercent,
  statusLabel,
  statusClass,
}: {
  name: string;
  detail: string;
  progressPercent: string | null;
  statusLabel: string;
  statusClass: string;
}) {
  return (
    <li className="py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-navy-950">{name}</p>
          <p className="text-[12px] tabular-nums text-text-secondary">{detail}</p>
        </div>
        <span
          className={cn(
            'shrink-0 rounded-control border px-2 py-0.5 text-[11px] font-semibold',
            statusClass,
          )}
        >
          {statusLabel}
        </span>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <div
          role="progressbar"
          aria-label={tr('Tiến độ {0}', name)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={barPercent(progressPercent)}
          className="h-2 flex-1 overflow-hidden rounded-full bg-surface-track"
        >
          <div
            className="h-full rounded-full bg-success"
            style={{ width: `${barPercent(progressPercent)}%` }}
          />
        </div>
        <span className="w-12 text-right text-[12px] tabular-nums text-text-secondary">
          {formatPercent(progressPercent)}
        </span>
      </div>
    </li>
  );
}
