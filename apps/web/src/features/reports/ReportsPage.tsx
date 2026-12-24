import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ChartColumn,
  FileSpreadsheet,
  FileText,
  LoaderCircle,
  Mail,
  TriangleAlert,
  Trophy,
} from 'lucide-react';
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
import { SummaryTile } from '@/features/goals/components/SummaryTile';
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
import { CategoryTable, NetCashFlowBars, PeriodControls, ReportCard } from './report-components';
import { formatSignedMoney, isNegativeMoney, isZeroMoney, signedMoneyTone } from './report-format';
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
  { value: 'monthly', label: 'Tháng' },
  { value: 'annual', label: 'Năm' },
];

const EXPORTS: ReadonlyArray<{ format: ExportFormat; label: string; icon: typeof FileText }> = [
  { format: 'xlsx', label: 'Xuất Excel', icon: FileSpreadsheet },
  { format: 'pdf', label: 'Xuất PDF', icon: FileText },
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
 * `/reports` — formal monthly and annual reports (DESIGN_SYSTEM §9.12). Every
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
    document.title = 'Báo cáo · FinMate';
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
      notify(format === 'xlsx' ? 'Đã tải báo cáo Excel.' : 'Đã tải báo cáo PDF.');
    } catch (error) {
      notify(getApiErrorMessage(error, 'Không thể xuất báo cáo. Vui lòng thử lại.'));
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
      <div className="mx-auto max-w-6xl space-y-5">
        <section
          aria-labelledby="reports-page-heading"
          className="rounded-card border border-border bg-card p-5 shadow-card sm:p-6"
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="flex size-12 shrink-0 items-center justify-center rounded-inner bg-info-bg text-primary"
              >
                <ChartColumn className="size-6" strokeWidth={2} />
              </span>
              <div>
                <h1
                  id="reports-page-heading"
                  className="font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[28px]"
                >
                  Báo cáo
                </h1>
                <p className="mt-0.5 text-sm leading-5 text-text-secondary">
                  {tab === 'monthly' ? `Tháng ${month}/${year}` : `Năm ${year}`} · số liệu thực tế
                  từ sổ giao dịch.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {EXPORTS.map(({ format, label, icon: Icon }) => (
                <Button
                  key={format}
                  type="button"
                  variant="outline"
                  disabled={exporting[format]}
                  onClick={() => void runExport(format)}
                >
                  {exporting[format] ? (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Icon className="size-4" aria-hidden="true" />
                  )}
                  {label}
                </Button>
              ))}
              <Button asChild variant="ghost">
                <Link to={EMAIL_DIGEST_SETTINGS_PATH}>
                  <Mail className="size-4" aria-hidden="true" />
                  Nhận báo cáo qua email
                </Link>
              </Button>
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-end sm:justify-between">
            <div
              role="tablist"
              aria-label="Loại báo cáo"
              className="inline-flex w-fit rounded-pill bg-surface-subtle p-1"
            >
              {TABS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  role="tab"
                  aria-selected={tab === item.value}
                  onClick={() => updateParams({ tab: item.value, year, month })}
                  className={cn(
                    'rounded-pill px-4 py-1.5 text-[13px] font-semibold transition-colors',
                    tab === item.value
                      ? 'bg-card text-primary shadow-card'
                      : 'text-text-secondary hover:text-navy-950',
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <PeriodControls
              mode={tab}
              year={year}
              month={month}
              idPrefix="reports-period"
              onChange={(nextYear, nextMonth) => updateParams({ year: nextYear, month: nextMonth })}
            />
          </div>
        </section>

        <PageGuide
          id="reports"
          summary="Báo cáo tổng hợp thu, chi và tiết kiệm của bạn theo tháng hoặc cả năm, tính từ các giao dịch đã ghi. Bạn có thể tải về dạng Excel hoặc PDF."
          steps={[
            'Chọn tab Tháng hoặc Năm rồi chọn kỳ. Ở tab Năm, bấm một cột hoặc tên tháng để mở báo cáo của tháng đó.',
            'Chi tiêu ròng = tổng khoản chi − tiền được hoàn lại; Dòng tiền ròng (tiết kiệm thực tế) = Thu nhập − Chi tiêu ròng. Chuyển khoản và tiền nạp quỹ tiết kiệm không tính là thu hay chi.',
            <>
              Tiết kiệm kế hoạch là số tiền cần để dành cho các mục tiêu năm theo số tiền, đặt ở{' '}
              <Link to="/goals" className="font-semibold underline">
                Mục tiêu năm
              </Link>
              . Chênh lệch = tiết kiệm thực tế − kế hoạch.
            </>,
            <>
              So sánh ngân sách đối chiếu hạn mức tháng (đặt ở{' '}
              <Link to="/budgets" className="font-semibold underline">
                Ngân sách
              </Link>
              ) với chi tiêu ròng của các danh mục đó; phần chi ở danh mục chưa có hạn mức là “Chi
              tiêu ngoài ngân sách”.
            </>,
            'Báo cáo tự cập nhật khi bạn thêm, sửa hay xoá giao dịch.',
          ]}
        />

        <div role="tabpanel" aria-label={tab === 'monthly' ? 'Báo cáo tháng' : 'Báo cáo năm'}>
          {tab === 'monthly' ? (
            <>
              <MiloInsightCard month={`${year}-${String(month).padStart(2, '0')}`} />
              <MonthlyReportView year={year} month={month} enabled={Boolean(user)} />
            </>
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

  if (query.isLoading || query.isError) {
    return (
      <DataLoadState
        loading={query.isLoading}
        error={
          query.isError ? getApiErrorMessage(query.error, 'Không thể tải báo cáo tháng.') : null
        }
        onRetry={() => void query.refetch()}
        label="Đang tải báo cáo tháng…"
      />
    );
  }
  const report = query.data;
  if (!report) return null;
  return <MonthlyReportContent report={report} />;
}

function MonthlyReportContent({ report }: { report: MonthlyReportDto }) {
  const { summary, budgetTotals, period } = report;
  const budgetsLink = `/budgets?tab=monthly&year=${period.year}&month=${period.month}`;
  const status = budgetTotals ? budgetStatus(budgetTotals.status) : 'OK';

  return (
    <div className="space-y-5">
      {summary.transactionCount === 0 ? <EmptyPeriodBanner /> : null}

      <section
        aria-label={`Tổng quan tháng ${period.month}/${period.year}`}
        className="grid grid-cols-2 gap-3 lg:grid-cols-5"
      >
        <SummaryTile
          label="Thu nhập"
          value={formatVndMoney(summary.income)}
          info={KPI_INFO.income}
        />
        <SummaryTile
          label="Chi tiêu ròng"
          value={formatVndMoney(summary.netExpenses)}
          hint={`Chi ${formatVndMoney(summary.grossExpenses)} · Hoàn ${formatVndMoney(summary.refunds)}`}
          info={KPI_INFO.netExpenses}
        />
        <SummaryTile
          label="Dòng tiền ròng"
          value={formatSignedMoney(summary.netCashFlow)}
          hint="Tiết kiệm thực tế"
          info={KPI_INFO.netCashFlow}
        />
        <SummaryTile
          label="Tiết kiệm kế hoạch"
          value={formatVndMoney(summary.plannedSavings)}
          hint={`Thực tế ${formatVndMoney(summary.actualSavings)} · Chênh lệch ${formatSignedMoney(summary.savingsVariance)}`}
          info={KPI_INFO.plannedSavings}
        />
        <SummaryTile
          label="Số giao dịch"
          value={String(summary.transactionCount)}
          hint={`${formatDateDisplay(period.from)} – ${formatDateDisplay(period.to)}`}
        />
      </section>

      <ReportCard
        title="So sánh ngân sách"
        titleId="report-budget-heading"
        info="Kế hoạch là tổng hạn mức của ngân sách tháng; Thực tế là chi tiêu ròng ở các danh mục có hạn mức. Tỷ lệ sử dụng = Thực tế ÷ Kế hoạch: dưới 80% là Ổn, từ 80% đến 100% là Gần giới hạn, trên 100% là Vượt."
        action={
          <Link
            to={budgetsLink}
            className="text-[12.5px] font-semibold text-primary hover:underline"
          >
            {budgetTotals ? 'Xem theo danh mục' : 'Lập ngân sách'}
          </Link>
        }
      >
        {budgetTotals ? (
          <div className="space-y-3">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ['Kế hoạch', formatVndMoney(budgetTotals.planned)],
                ['Thực tế', formatVndMoney(budgetTotals.actual)],
                ['Còn lại', formatVndMoney(budgetTotals.remaining)],
                ['Tỷ lệ sử dụng', formatPercentDisplay(budgetTotals.utilizationPercent)],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.05em] text-text-secondary">
                    {label}
                  </dt>
                  <dd className="mt-0.5 text-[15px] font-bold tabular-nums text-navy-950">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
            <div className="flex items-center gap-3">
              <div
                role="progressbar"
                aria-label="Tỷ lệ sử dụng ngân sách tháng"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={clampPercent(budgetTotals.utilizationPercent)}
                className="h-2 flex-1 overflow-hidden rounded-pill bg-surface-track"
              >
                <div
                  className={cn(
                    'h-full rounded-pill',
                    status === 'OK'
                      ? 'bg-success'
                      : status === 'WARNING'
                        ? 'bg-warning'
                        : 'bg-danger',
                  )}
                  style={{ width: `${clampPercent(budgetTotals.utilizationPercent)}%` }}
                />
              </div>
              <span
                className={cn(
                  'shrink-0 rounded-pill px-2 py-0.5 text-[11px] font-semibold',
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
                title={`Chi tiêu ngoài ngân sách: ${formatVndMoney(report.unbudgetedNetExpenses)}`}
              >
                Phần chi ở các danh mục chưa có hạn mức trong tháng này.
              </AlertBanner>
            ) : null}
          </div>
        ) : (
          <p className="py-2 text-[12.5px] leading-5 text-text-secondary">
            Chưa có ngân sách tháng này. Lập ngân sách để đặt hạn mức chi cho từng danh mục và theo
            dõi mức đã dùng tại đây.
          </p>
        )}
      </ReportCard>

      <ReportCard
        title="Phân bổ danh mục"
        titleId="report-categories-heading"
        info={CATEGORY_TABLE_INFO}
      >
        <CategoryTable
          categories={report.categories}
          caption={`Chi tiêu theo danh mục tháng ${period.month}/${period.year}`}
        />
      </ReportCard>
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
        error={query.isError ? getApiErrorMessage(query.error, 'Không thể tải báo cáo năm.') : null}
        onRetry={() => void query.refetch()}
        label="Đang tải báo cáo năm…"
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

      <section
        aria-label={`Tổng quan năm ${period.year}`}
        className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6"
      >
        <SummaryTile
          label="Thu nhập"
          value={formatVndMoney(summary.income)}
          info={KPI_INFO.income}
        />
        <SummaryTile
          label="Chi tiêu ròng"
          value={formatVndMoney(summary.netExpenses)}
          info={KPI_INFO.netExpenses}
        />
        <SummaryTile
          label="Tiết kiệm thực tế"
          value={formatSignedMoney(summary.actualSavings)}
          info="Tổng dòng tiền ròng (thu nhập − chi tiêu ròng) của các tháng trong năm."
        />
        <SummaryTile
          label="Tiết kiệm kế hoạch"
          value={formatVndMoney(summary.plannedSavings)}
          info={KPI_INFO.plannedSavings}
        />
        <SummaryTile
          label="Mục tiêu tiết kiệm năm"
          value={hasTarget ? formatVndMoney(summary.annualSavingsTarget) : 'Chưa đặt'}
          hint={
            hasTarget
              ? `Đạt ${formatPercent(summary.annualSavingsProgressPercent)}`
              : 'Tạo mục tiêu năm theo số tiền để đặt'
          }
          info="Tổng số tiền mục tiêu của các mục tiêu năm theo số tiền trong năm này (đang thực hiện hoặc đã đạt). % đạt = tiết kiệm thực tế từ đầu năm đến nay ÷ mục tiêu."
          progress={
            hasTarget
              ? {
                  pct: barPercent(summary.annualSavingsProgressPercent),
                  label: 'Tiến độ mục tiêu tiết kiệm năm',
                }
              : undefined
          }
        />
        <SummaryTile
          label="Chênh lệch mục tiêu"
          value={summary.targetVariance === null ? '—' : formatSignedMoney(summary.targetVariance)}
          info="Tiết kiệm thực tế − mục tiêu tiết kiệm năm. Số âm là phần còn thiếu, số dương là phần vượt mục tiêu."
          hint={
            summary.targetVariance === null
              ? 'Chưa có mục tiêu để so sánh'
              : isNegativeMoney(summary.targetVariance)
                ? 'Còn thiếu so với mục tiêu'
                : isZeroMoney(summary.targetVariance)
                  ? 'Đạt đúng mục tiêu'
                  : 'Vượt mục tiêu'
          }
        />
      </section>

      <ReportCard
        title="Hiệu suất theo tháng"
        titleId="report-months-heading"
        info={`${NET_CASH_FLOW_BARS_INFO} “Tốt nhất” và “Kém nhất” là tháng có dòng tiền ròng cao nhất và thấp nhất trong các tháng có giao dịch.`}
      >
        <NetCashFlowBars months={report.monthly} year={period.year} onSelect={onSelectMonth} />
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left text-[12.5px]">
            <caption className="sr-only">Hiệu suất theo tháng năm {period.year}</caption>
            <thead>
              <tr className="border-b border-border text-[10.5px] font-semibold uppercase tracking-[0.04em] text-text-tertiary">
                <th scope="col" className="py-2 pr-3">
                  Tháng
                </th>
                <th scope="col" className="py-2 pr-3 text-right">
                  Thu nhập
                </th>
                <th scope="col" className="py-2 pr-3 text-right">
                  Chi tiêu ròng
                </th>
                <th scope="col" className="py-2 pr-3 text-right">
                  Dòng tiền ròng
                </th>
                <th scope="col" className="py-2 pr-3 text-right">
                  Tiết kiệm kế hoạch
                </th>
                <th scope="col" className="py-2 pr-3 text-right">
                  Ngân sách kế hoạch
                </th>
                <th scope="col" className="py-2 text-right">
                  Ngân sách thực tế
                </th>
              </tr>
            </thead>
            <tbody>
              {report.monthly.map((row) => {
                const best = report.bestMonth?.month === row.month;
                const worst = report.worstMonth?.month === row.month;
                return (
                  <tr key={row.month} className="border-b border-border last:border-0">
                    <th scope="row" className="py-2 pr-3">
                      <span className="flex items-center gap-2">
                        <button
                          type="button"
                          aria-label={`Xem báo cáo tháng ${row.month}/${period.year}`}
                          onClick={() => onSelectMonth(row.month)}
                          className="font-semibold text-primary hover:underline"
                        >
                          Tháng {row.month}
                        </button>
                        {best ? (
                          <span className="inline-flex items-center gap-1 rounded-pill bg-success-bg px-2 py-0.5 text-[10.5px] font-semibold text-success-text">
                            <Trophy className="size-3" aria-hidden="true" />
                            Tốt nhất
                          </span>
                        ) : null}
                        {worst ? (
                          <span className="inline-flex items-center gap-1 rounded-pill bg-danger-bg px-2 py-0.5 text-[10.5px] font-semibold text-danger-text">
                            <TriangleAlert className="size-3" aria-hidden="true" />
                            Kém nhất
                          </span>
                        ) : null}
                      </span>
                    </th>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {formatVndMoney(row.income)}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {formatVndMoney(row.netExpenses)}
                    </td>
                    <td
                      className={cn(
                        'py-2 pr-3 text-right font-semibold tabular-nums',
                        signedMoneyTone(row.netCashFlow),
                      )}
                    >
                      {formatSignedMoney(row.netCashFlow)}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums text-text-secondary">
                      {formatVndMoney(row.plannedSavings)}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums text-text-secondary">
                      {formatVndMoney(row.budgetPlanned)}
                    </td>
                    <td className="py-2 text-right tabular-nums text-text-secondary">
                      {formatVndMoney(row.budgetActual)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </ReportCard>

      <div className="grid gap-5 lg:grid-cols-2">
        <ReportCard title="Mục tiêu năm" titleId="report-annual-goals-heading">
          {report.annualGoals.length === 0 ? (
            <p className="py-2 text-[12.5px] text-text-secondary">
              Chưa có mục tiêu năm.{' '}
              <Link to="/goals" className="font-semibold text-primary underline">
                Tạo mục tiêu năm
              </Link>
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {report.annualGoals.map((goal) => (
                <GoalRow
                  key={goal.id}
                  name={goal.title}
                  detail={goal.metric === 'COUNT' ? 'Theo số lần' : 'Theo số tiền'}
                  progressPercent={goal.progressPercent}
                  statusLabel={ANNUAL_GOAL_STATUS_LABELS[goal.status]}
                  statusClass={statusBadgeClass(goal.status)}
                />
              ))}
            </ul>
          )}
        </ReportCard>
        <ReportCard title="Quỹ tiết kiệm" titleId="report-savings-goals-heading">
          {report.savingsGoals.length === 0 ? (
            <p className="py-2 text-[12.5px] text-text-secondary">
              Chưa có quỹ tiết kiệm.{' '}
              <Link to="/savings" className="font-semibold text-primary underline">
                Tạo quỹ tiết kiệm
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

      <ReportCard
        title="Phân bổ danh mục"
        titleId="report-annual-categories-heading"
        info={CATEGORY_TABLE_INFO}
      >
        <CategoryTable
          categories={report.categories}
          caption={`Chi tiêu theo danh mục năm ${period.year}`}
        />
      </ReportCard>
    </div>
  );
}

/** DESIGN_SYSTEM §9.12 empty-period banner, plus the next step. */
function EmptyPeriodBanner() {
  return (
    <AlertBanner tone="info">
      Chưa có hoạt động trong kỳ này.{' '}
      <Link to="/transactions?new=1" className="font-semibold underline">
        Thêm giao dịch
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
            'shrink-0 rounded-pill border px-2 py-0.5 text-[11px] font-semibold',
            statusClass,
          )}
        >
          {statusLabel}
        </span>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <div
          role="progressbar"
          aria-label={`Tiến độ ${name}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={barPercent(progressPercent)}
          className="h-2 flex-1 overflow-hidden rounded-pill bg-surface-track"
        >
          <div
            className="h-full rounded-pill bg-success"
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
