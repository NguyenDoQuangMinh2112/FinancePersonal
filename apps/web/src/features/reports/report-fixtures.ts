import { tr } from '@/lib/i18n';
import type {
  AnnualGoalDto,
  AnnualReportDto,
  MonthlyReportDto,
  SavingsGoalDto,
} from '@finmate/contracts';

/** Test-only report fixtures shared by the /reports and /financial page tests. */

const FOOD = { id: 'cat-food', name: tr('Ăn uống'), icon: null, color: null };
const SHOPPING = { id: 'cat-shopping', name: tr('Mua sắm'), icon: null, color: null };

export function monthlyReport(
  year: number,
  month: number,
  overrides: Partial<MonthlyReportDto> = {},
): MonthlyReportDto {
  const mm = String(month).padStart(2, '0');
  return {
    period: { year, month, from: `${year}-${mm}-01`, to: `${year}-${mm}-28` },
    currency: 'VND',
    summary: {
      income: '20000000.00',
      grossExpenses: '3500000.00',
      refunds: '200000.00',
      netExpenses: '3300000.00',
      netCashFlow: '16700000.00',
      actualSavings: '16700000.00',
      plannedSavings: '5000000.00',
      savingsVariance: '11700000.00',
      transactionCount: 12,
    },
    unbudgetedNetExpenses: '500000.00',
    budgetTotals: {
      planned: '4000000.00',
      actual: '2800000.00',
      remaining: '1200000.00',
      utilizationPercent: '70.0',
      status: 'OK',
    },
    budgets: [],
    categories: [
      {
        category: FOOD,
        grossExpenses: '3500000.00',
        refunds: '0.00',
        netExpenses: '3500000.00',
        sharePercent: '100.0',
      },
      {
        category: SHOPPING,
        grossExpenses: '0.00',
        refunds: '200000.00',
        netExpenses: '-200000.00',
        sharePercent: null,
      },
    ],
    ...overrides,
  };
}

export const ANNUAL_REPORT: AnnualReportDto = {
  period: { year: 2026, from: '2026-01-01', to: '2026-12-31' },
  currency: 'VND',
  summary: {
    income: '240000000.00',
    grossExpenses: '200000000.00',
    refunds: '0.00',
    netExpenses: '200000000.00',
    netCashFlow: '40000000.00',
    actualSavings: '40000000.00',
    plannedSavings: '60000000.00',
    savingsVariance: '-20000000.00',
    annualSavingsTarget: '60000000.00',
    annualSavingsProgressPercent: '66.7',
    targetVariance: '-20000000.00',
    transactionCount: 140,
  },
  monthly: Array.from({ length: 12 }, (_, index) => {
    const month = index + 1;
    const net = month === 3 ? '9000000.00' : month === 7 ? '-1500000.00' : '3000000.00';
    return {
      month,
      income: '20000000.00',
      grossExpenses: '17000000.00',
      refunds: '0.00',
      netExpenses: '17000000.00',
      netCashFlow: net,
      actualSavings: net,
      plannedSavings: '5000000.00',
      budgetPlanned: '4000000.00',
      budgetActual: '3000000.00',
    };
  }),
  categories: monthlyReport(2026, 12).categories,
  unbudgetedNetExpenses: '0.00',
  bestMonth: { month: 3, netCashFlow: '9000000.00' },
  worstMonth: { month: 7, netCashFlow: '-1500000.00' },
  annualGoals: [
    {
      id: 'goal-1',
      title: tr('Tiết kiệm mua xe'),
      metric: 'AMOUNT',
      progressPercent: '40.0',
      status: 'ACTIVE',
    } as AnnualGoalDto,
  ],
  savingsGoals: [
    {
      id: 'sg-1',
      name: tr('Quỹ khẩn cấp'),
      currentBalance: '30000000.00',
      targetAmount: '50000000.00',
      progressPercent: '60.0',
      status: 'ACTIVE',
    } as SavingsGoalDto,
  ],
};
