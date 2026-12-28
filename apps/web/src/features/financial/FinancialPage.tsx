import { tr } from '@/lib/i18n';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import type { MonthlyReportDto } from '@finmate/contracts';
import { AppShell } from '@/components/layout/AppShell';
import { DataLoadState } from '@/components/layout/DataLoadState';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { PageGuide } from '@/components/ui/page-guide';
import { AccountTypeIcon } from '@/features/accounts/AccountTypeIcon';
import { accountKeys, fetchAccounts } from '@/features/accounts/accounts-api';
import { useAuth } from '@/features/auth/auth-context';
import {
  clampPercent,
  formatPercentDisplay,
  parseBudgetPeriodFromParams,
  previousBudgetPeriod,
} from '@/features/budget/monthly-budget-format';
import { shellData } from '@/features/dashboard/shell-data';
import { Toast } from '@/features/goals/components/Toast';
import {
  CategoryTable,
  NetCashFlowBars,
  PeriodControls,
  ReportCard,
  SummaryPanel,
} from '@/features/reports/report-components';
import {
  budgetBarClass,
  formatSignedMoney,
  signedMoneyTone,
} from '@/features/reports/report-format';
import {
  CATEGORY_TABLE_INFO,
  KPI_INFO,
  NET_CASH_FLOW_BARS_INFO,
} from '@/features/reports/report-info';
import { fetchAnnualReport, fetchMonthlyReport, reportKeys } from '@/features/reports/reports-api';
import { ACCOUNT_TYPE_LABELS, formatVndMoney } from '@/features/transactions/format';
import { getApiErrorMessage } from '@/lib/api-client';

function InlineRetry({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 py-2 text-[12.5px]">
      <span className="text-danger-text">{message}</span>
      <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
        <RefreshCw className="size-4" aria-hidden="true" />
        {tr('Thử lại')}
      </Button>
    </div>
  );
}

/** Rows of the previous-vs-selected table: selected month's order first, then previous-only categories. */
function comparisonRows(current: MonthlyReportDto, previous: MonthlyReportDto) {
  const previousById = new Map(previous.categories.map((row) => [row.category.id, row]));
  const currentIds = new Set(current.categories.map((row) => row.category.id));
  return [
    ...current.categories.map((row) => ({
      category: row.category,
      current: row.netExpenses,
      previous: previousById.get(row.category.id)?.netExpenses ?? null,
    })),
    ...previous.categories
      .filter((row) => !currentIds.has(row.category.id))
      .map((row) => ({ category: row.category, current: null, previous: row.netExpenses })),
  ];
}

/**
 * `/financial`: monthly lens between Dashboard and Reports (DESIGN_SYSTEM §9.2).
 * Built only from `GET /reports/monthly` (selected + previous month),
 * `GET /reports/annual` and `GET /accounts`; the period lives in `?year=&month=`.
 */
export function FinancialPage() {
  const { user } = useAuth();
  const enabled = Boolean(user);
  const [searchParams, setSearchParams] = useSearchParams();
  const { year, month } = parseBudgetPeriodFromParams(searchParams);
  const previous = previousBudgetPeriod({ year, month });
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    document.title = tr('Tổng quan tài chính · FinMate');
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const changePeriod = (nextYear: number, nextMonth: number) => {
    setSearchParams({ year: String(nextYear), month: String(nextMonth) }, { replace: true });
  };

  const monthlyQuery = useQuery({
    queryKey: reportKeys.monthly(year, month),
    queryFn: () => fetchMonthlyReport(year, month),
    enabled,
  });
  const previousQuery = useQuery({
    queryKey: reportKeys.monthly(previous?.year ?? 0, previous?.month ?? 0),
    queryFn: () => fetchMonthlyReport(previous?.year ?? year, previous?.month ?? month),
    enabled: enabled && previous !== null,
  });
  const annualQuery = useQuery({
    queryKey: reportKeys.annual(year),
    queryFn: () => fetchAnnualReport(year),
    enabled,
  });
  const accountsQuery = useQuery({ queryKey: accountKeys.list, queryFn: fetchAccounts, enabled });

  const report = monthlyQuery.data;
  const reportsLink = `/reports?tab=monthly&year=${year}&month=${month}`;
  const budgetsLink = `/budgets?tab=monthly&year=${year}&month=${month}`;
  const activeAccounts = (accountsQuery.data?.data ?? []).filter((account) => !account.isArchived);

  return (
    <AppShell
      profile={{ displayName: user?.displayName ?? shellData.fallbackName }}
      asOfDate={shellData.asOfDate}
      notifications={shellData.notifications}
      notify={setToast}
    >
      <div className="space-y-5">
        <section aria-labelledby="financial-page-heading" className="ledger-rule">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1
                id="financial-page-heading"
                className="font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[28px]"
              >
                {tr('Tổng quan tài chính')}
              </h1>
              <p className="mt-1 text-sm leading-5 text-text-secondary">
                {tr('Tháng {0}/{1}', month, year)}
              </p>
            </div>
            <PeriodControls
              mode="monthly"
              year={year}
              month={month}
              idPrefix="financial-period"
              onChange={changePeriod}
            />
          </div>
        </section>

        <PageGuide
          id="financial"
          summary={tr(
            'Bức tranh tài chính của bạn trong một tháng: tiền vào, tiền ra, phần để dành được và số dư các tài khoản, tính tự động từ các giao dịch bạn ghi.',
          )}
          steps={[
            tr(
              'Chọn tháng bằng nút mũi tên hoặc ô Tháng/Năm; bấm một cột trong biểu đồ để chuyển nhanh sang tháng đó.',
            ),
            tr(
              'Thu nhập là tổng các khoản thu; Chi tiêu ròng là tổng khoản chi trừ tiền được hoàn lại. Chuyển khoản giữa các tài khoản và tiền nạp quỹ tiết kiệm không tính là thu hay chi.',
            ),
            tr(
              'Dòng tiền ròng = Thu nhập − Chi tiêu ròng: số dương là phần bạn thực sự để dành được, số âm là bạn đã chi nhiều hơn thu.',
            ),
            tr(
              'Tỷ lệ sử dụng ngân sách = chi tiêu ròng của các danh mục có hạn mức ÷ tổng hạn mức của tháng.',
            ),
            <>
              {tr('Muốn lên kế hoạch? Đặt hạn mức chi ở ')}
              <Link to={budgetsLink} className="font-semibold underline">
                {tr('Ngân sách')}
              </Link>
              {tr(', đặt số tiền muốn để dành ở ')}
              <Link to="/goals" className="font-semibold underline">
                {tr('Mục tiêu năm')}
              </Link>
              {tr(', rồi mở ')}
              <Link to="/forecast" className="font-semibold underline">
                {tr('Dự báo tài chính')}
              </Link>
              {tr(' để xem các khoản chi dự kiến ảnh hưởng thế nào đến số tiền bạn để dành được.')}
            </>,
          ]}
        />

        {monthlyQuery.isLoading || monthlyQuery.isError || !report ? (
          <DataLoadState
            loading={monthlyQuery.isLoading}
            error={
              monthlyQuery.isError
                ? getApiErrorMessage(monthlyQuery.error, tr('Không thể tải báo cáo tháng.'))
                : null
            }
            onRetry={() => void monthlyQuery.refetch()}
            label={tr('Đang tải tổng quan tháng…')}
          />
        ) : (
          <>
            {report.summary.transactionCount === 0 ? (
              <AlertBanner tone="info">
                {tr('Chưa có hoạt động trong tháng này. ')}
                <Link to="/transactions?new=1" className="font-semibold underline">
                  {tr('Thêm giao dịch')}
                </Link>
              </AlertBanner>
            ) : null}

            <SummaryPanel
              label={tr('Chỉ số tháng {0}/{1}', month, year)}
              lead={{
                label: tr('Dòng tiền ròng'),
                value: formatSignedMoney(report.summary.netCashFlow),
                tone: signedMoneyTone(report.summary.netCashFlow),
                hint: tr('Tiết kiệm thực tế'),
                info: KPI_INFO.netCashFlow,
              }}
              figures={[
                {
                  label: tr('Thu nhập'),
                  value: formatVndMoney(report.summary.income),
                  tone: 'text-income',
                  info: KPI_INFO.income,
                },
                {
                  label: tr('Chi tiêu ròng'),
                  value: formatVndMoney(report.summary.netExpenses),
                  tone: 'text-expense',
                  hint: tr(
                    'Chi {0} · Hoàn {1}',
                    formatVndMoney(report.summary.grossExpenses),
                    formatVndMoney(report.summary.refunds),
                  ),
                  info: KPI_INFO.netExpenses,
                },
                report.budgetTotals
                  ? {
                      label: tr('Tỷ lệ sử dụng ngân sách'),
                      value: formatPercentDisplay(report.budgetTotals.utilizationPercent),
                      hint: `${formatVndMoney(report.budgetTotals.actual)} / ${formatVndMoney(report.budgetTotals.planned)}`,
                      info: KPI_INFO.budgetUtilization,
                      progress: {
                        pct: clampPercent(report.budgetTotals.utilizationPercent),
                        label: tr('Tỷ lệ sử dụng ngân sách tháng'),
                        barClass: budgetBarClass(report.budgetTotals.status),
                      },
                    }
                  : {
                      label: tr('Ngân sách'),
                      value: (
                        <Link
                          to={budgetsLink}
                          className="-my-2 inline-flex min-h-11 items-center text-primary hover:underline lg:min-h-10"
                        >
                          {tr('Chưa có ngân sách')}
                        </Link>
                      ),
                      hint: tr('Lập ngân sách tháng này để đặt hạn mức chi cho từng danh mục'),
                    },
              ]}
            />
          </>
        )}

        {/* Two independent stacks, so a tall card never leaves a hole beside it. */}
        <div className="grid items-start gap-5 xl:grid-cols-12">
          <div className="min-w-0 space-y-5 xl:col-span-7">
            <ReportCard
              title={tr('Xu hướng dòng tiền ròng')}
              titleId="financial-trend-heading"
              info={NET_CASH_FLOW_BARS_INFO}
            >
              {annualQuery.isError ? (
                <InlineRetry
                  message={tr('Không thể tải xu hướng 12 tháng.')}
                  onRetry={() => void annualQuery.refetch()}
                />
              ) : annualQuery.data ? (
                <NetCashFlowBars
                  months={annualQuery.data.monthly}
                  year={year}
                  selectedMonth={month}
                  onSelect={(nextMonth) => changePeriod(year, nextMonth)}
                />
              ) : (
                <p className="py-2 text-[12.5px] text-text-secondary">{tr('Đang tải…')}</p>
              )}
            </ReportCard>

            {report ? (
              <ReportCard
                title={tr('Chi tiêu theo danh mục')}
                titleId="financial-categories-heading"
                info={CATEGORY_TABLE_INFO}
              >
                <CategoryTable
                  categories={report.categories}
                  caption={tr('Chi tiêu theo danh mục tháng {0}/{1}', month, year)}
                />
              </ReportCard>
            ) : null}
          </div>

          <div className="min-w-0 space-y-5 xl:col-span-5">
            <ReportCard
              title={tr('Tổng quan tài khoản')}
              titleId="financial-accounts-heading"
              info={tr(
                'Tổng tài sản ròng là tổng số dư mọi tài khoản đang dùng, kể cả tài khoản tiết kiệm. Tiền khả dụng là phần có thể chi ngay: không tính tài khoản tiết kiệm. Tài khoản đã lưu trữ không được tính.',
              )}
              action={
                <Link
                  to="/accounts"
                  className="-my-2 inline-flex min-h-11 items-center text-[12.5px] font-semibold text-primary hover:underline lg:min-h-10"
                >
                  {tr('Quản lý tài khoản')}
                </Link>
              }
            >
              {accountsQuery.isError ? (
                <InlineRetry
                  message={tr('Không thể tải tài khoản.')}
                  onRetry={() => void accountsQuery.refetch()}
                />
              ) : accountsQuery.data ? (
                <>
                  <dl className="grid grid-cols-2 gap-3">
                    <div>
                      <dt className="text-[12px] text-text-secondary">{tr('Tổng tài sản ròng')}</dt>
                      <dd className="mt-0.5 text-[15px] font-bold tabular-nums text-navy-950">
                        {formatVndMoney(accountsQuery.data.summary.totalBalance)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[12px] text-text-secondary">{tr('Tiền khả dụng')}</dt>
                      <dd className="mt-0.5 text-[15px] font-bold tabular-nums text-navy-950">
                        {formatVndMoney(accountsQuery.data.summary.liquidBalance)}
                      </dd>
                    </div>
                  </dl>
                  {activeAccounts.length === 0 ? (
                    <p className="mt-3 text-[12.5px] leading-5 text-text-secondary">
                      {tr(
                        'Chưa có tài khoản. Thêm tài khoản tiền mặt, ngân hàng hoặc ví điện tử để ghi giao dịch và theo dõi số dư. ',
                      )}
                      <Link to="/accounts" className="font-semibold text-primary underline">
                        {tr('Thêm tài khoản')}
                      </Link>
                    </p>
                  ) : (
                    <ul className="mt-3 divide-y divide-border border-t border-border">
                      {activeAccounts.map((account) => (
                        <li
                          key={account.id}
                          className="relative flex min-h-11 items-center gap-2.5 py-1 lg:min-h-10"
                        >
                          <AccountTypeIcon
                            type={account.type}
                            color={account.color}
                            className="size-8"
                          />
                          <div className="min-w-0 sm:flex sm:items-baseline sm:gap-2.5">
                            <Link
                              to={`/accounts/${account.id}`}
                              className="block min-w-0 truncate text-sm font-semibold text-navy-950 after:absolute after:inset-0 hover:text-primary hover:underline"
                            >
                              {account.name}
                            </Link>
                            <span className="block shrink-0 text-[12px] leading-4 text-text-secondary">
                              {ACCOUNT_TYPE_LABELS[account.type] ?? account.type}
                            </span>
                          </div>
                          <span className="ml-auto shrink-0 text-sm font-semibold tabular-nums text-navy-950">
                            {formatVndMoney(account.balance)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : (
                <p className="py-2 text-[12.5px] text-text-secondary">{tr('Đang tải…')}</p>
              )}
            </ReportCard>

            {report ? (
              <ReportCard
                title={tr('So sánh tháng trước')}
                titleId="financial-compare-heading"
                info={tr(
                  'Chi tiêu ròng của từng danh mục trong tháng trước và tháng đang xem, để bạn thấy danh mục nào tăng hay giảm. “-” nghĩa là tháng đó không chi gì cho danh mục này.',
                )}
              >
                {previousQuery.isError ? (
                  <InlineRetry
                    message={tr('Không thể tải tháng trước.')}
                    onRetry={() => void previousQuery.refetch()}
                  />
                ) : !previous || previousQuery.data?.summary.transactionCount === 0 ? (
                  <p className="py-2 text-[12.5px] text-text-secondary">
                    {tr('Chưa có hoạt động trong tháng trước.')}
                  </p>
                ) : previousQuery.data ? (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-[12.5px]">
                      <caption className="sr-only">
                        {tr(
                          'Chi tiêu ròng theo danh mục: tháng {0}/{1} và tháng {2}/{3}',
                          previous.month,
                          previous.year,
                          month,
                          year,
                        )}
                      </caption>
                      <thead>
                        <tr className="border-b border-border text-[11.5px] font-semibold text-text-secondary">
                          <th scope="col" className="py-2 pr-3">
                            {tr('Danh mục')}
                          </th>
                          <th scope="col" className="py-2 pr-3 text-right">
                            T{previous.month}/{previous.year}
                          </th>
                          <th scope="col" className="py-2 text-right">
                            T{month}/{year}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {comparisonRows(report, previousQuery.data).map((row) => (
                          <tr
                            key={row.category.id}
                            className="border-b border-border last:border-0"
                          >
                            <th scope="row" className="py-2 pr-3 font-semibold text-navy-950">
                              {row.category.name}
                            </th>
                            <td className="py-2 pr-3 text-right tabular-nums text-text-secondary">
                              {row.previous === null ? '-' : formatVndMoney(row.previous)}
                            </td>
                            <td className="py-2 text-right font-semibold tabular-nums text-navy-950">
                              {row.current === null ? '-' : formatVndMoney(row.current)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="py-2 text-[12.5px] text-text-secondary">{tr('Đang tải…')}</p>
                )}
              </ReportCard>
            ) : null}
          </div>
        </div>

        <div className="flex justify-end">
          <Link
            to={reportsLink}
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-info-text hover:underline"
          >
            {tr('Mở báo cáo đầy đủ')}
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
      <Toast message={toast} />
    </AppShell>
  );
}
