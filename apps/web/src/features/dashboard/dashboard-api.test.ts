import type { DashboardDto } from '@finmate/contracts';
import { describe, expect, it } from 'vitest';
import { toDashboardData } from './dashboard-api';

const cat = (id: string, name: string) => ({ id, name, icon: null, color: null });

function emptyDto(): DashboardDto {
  return {
    period: { year: 2026, month: 12 },
    currency: 'VND',
    generatedAt: '2026-12-21T00:00:00.000Z',
    kpis: {
      income: '0.00',
      grossExpenses: '0.00',
      refunds: '0.00',
      netExpenses: '0.00',
      netCashFlow: '0.00',
      actualSavings: '0.00',
      savingsGoalBalance: '0.00',
      budget: null,
      safeToSpend: null,
      annualSavings: {
        year: 2026,
        actualSavings: '0.00',
        target: '0.00',
        progressPercent: null,
        projectedYearEndSavings: null,
        projectedAttainmentPercent: null,
      },
    },
    incomeVsExpenses: [],
    spendingByCategory: [],
    netRefundCategories: [],
    budgets: [],
    upcomingEvents: [],
    upcomingShopping: [],
    alerts: [],
    recentActivity: [],
  };
}

const context = {
  displayName: 'An',
  timeZone: 'Asia/Ho_Chi_Minh',
  now: new Date('2026-12-21T05:00:00Z'),
};

describe('toDashboardData', () => {
  it('shows zeros and empty lists for a brand-new user instead of invented values', () => {
    const data = toDashboardData(emptyDto(), context);

    expect(data.asOfDate).toBe('2026-12-21');
    expect(data.kpis.income.amount).toBe(0);
    expect(data.kpis.budget).toBeNull();
    expect(data.financeYear.months).toHaveLength(12);
    expect(data.financeYear.months.every((m) => m.income === 0 && m.expense === 0)).toBe(true);
    expect(data.upcomingEvents).toEqual([]);
    expect(data.shoppingPlan).toEqual([]);
    expect(data.categories.items).toEqual([]);
    expect(data.alert).toBeNull();
    expect(data.notifications).toEqual([]);
    expect(data.recentActivity).toEqual([]);
  });

  it('maps real values and folds categories beyond the fourth into "Khác"', () => {
    const dto = emptyDto();
    dto.kpis.income = '30000000.00';
    dto.kpis.netExpenses = '12000000.00';
    dto.kpis.budget = {
      planned: '15000000.00',
      actual: '12000000.00',
      remaining: '3000000.00',
      utilizationPercent: '80.00',
      status: 'ON_TRACK',
    };
    dto.incomeVsExpenses = [{ month: 12, income: '30000000.00', netExpenses: '12000000.00' }];
    dto.spendingByCategory = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => ({
      category: cat(id, id.toUpperCase()),
      netAmount: `${(6 - i) * 1000000}.00`,
      sharePercent: '10.00',
    }));
    dto.upcomingEvents = [
      {
        id: 'e1',
        title: 'Tết',
        category: 'HOLIDAY',
        startAt: '2027-01-01T00:00:00.000Z',
        endAt: '2027-01-01T23:59:00.000Z',
        allDay: true,
        location: null,
        status: 'PLANNED',
      },
    ];

    dto.recentActivity = Array.from({ length: 7 }, (_, i) => ({
      id: String(10 - i),
      actor: null,
      action: 'transaction.created',
      entityType: 'transaction',
      entityId: `tx-${i}`,
      summary: 'Created expense transaction',
      metadata: null,
      createdAt: '2026-12-20T00:00:00.000Z',
    }));

    const data = toDashboardData(dto, context);

    expect(data.recentActivity.map((row) => row.id)).toEqual(['10', '9', '8', '7', '6']);
    expect(data.kpis.budget).toEqual({ remaining: 3_000_000, usedPct: 80 });
    expect(data.financeYear.months[11]).toMatchObject({ income: 30_000_000, savings: 18_000_000 });
    expect(data.categories.items.map((i) => i.label)).toEqual(['A', 'B', 'C', 'D', 'Khác']);
    expect(data.categories.items[4]).toMatchObject({ amount: 3_000_000, sharePct: 20 });
    expect(data.upcomingEvents[0]).toMatchObject({ daysUntil: 11, icon: 'tree', tone: 'green' });
  });
});
