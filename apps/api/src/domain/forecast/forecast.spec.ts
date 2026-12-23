import { describe, expect, it } from 'vitest';
import type { ForecastSimulateInput } from '@finmate/contracts';
import { moneyStringToCents } from '../../common/money';
import { simulateForecast, type ForecastContext } from './forecast';

function cents(value: string): bigint {
  return moneyStringToCents(value);
}

function goldenInput(overrides: Partial<ForecastSimulateInput> = {}): ForecastSimulateInput {
  return {
    horizonMonths: 12,
    baselineMode: 'TRAILING_3_MONTHS',
    includePlannedShopping: true,
    includePlannedEvents: true,
    safetyBuffer: '0.00',
    adjustments: [
      {
        label: 'Buy laptop',
        direction: 'EXPENSE',
        amount: '20000000.00',
        startMonth: '2027-01',
        endMonth: '2027-01',
      },
    ],
    ...overrides,
  };
}

function goldenContext(overrides: Partial<ForecastContext> = {}): ForecastContext {
  return {
    todayMonthKey: '2026-12',
    trailingHistory: [
      { month: '2026-09', income: cents('30000000.00'), netExpenses: cents('18000000.00') },
      { month: '2026-10', income: cents('30000000.00'), netExpenses: cents('20000000.00') },
      { month: '2026-11', income: cents('30000000.00'), netExpenses: cents('19000000.00') },
    ],
    currentLiquidBalance: cents('50000000.00'),
    plannedShoppingByMonth: new Map([['2027-02', cents('3000000.00')]]),
    unscheduledShoppingTotal: 0n,
    plannedEventsByMonth: new Map([['2027-03', cents('5000000.00')]]),
    annualSavingsTargetsByYear: new Map([[2027, cents('120000000.00')]]),
    currentYearActualSavingsYtd: 0n,
    ...overrides,
  };
}

describe('simulateForecast', () => {
  it('matches the §4.7 golden example', () => {
    const result = simulateForecast(goldenInput(), goldenContext());

    expect(result.horizon).toEqual({
      startMonth: '2027-01',
      horizonMonths: 12,
      startDate: '2027-01-01',
      endDate: '2027-12-31',
    });
    expect(result.assumptions).toMatchObject({
      baselineMode: 'TRAILING_3_MONTHS',
      trailingMonths: ['2026-09', '2026-10', '2026-11'],
      monthlyIncome: '30000000.00',
      monthlyExpenses: '19000000.00',
      openingLiquidBalance: '50000000.00',
      openingLiquidBalanceSource: 'DERIVED_CURRENT',
      safetyBuffer: '0.00',
    });
    expect(result.months).toHaveLength(12);
    expect(result.months[0]).toEqual({
      month: '2027-01',
      openingLiquidBalance: '50000000.00',
      baselineIncome: '30000000.00',
      baselineExpenses: '19000000.00',
      plannedShopping: '0.00',
      plannedEvents: '0.00',
      adjustmentIncome: '0.00',
      adjustmentExpenses: '20000000.00',
      totalIncome: '30000000.00',
      totalExpenses: '39000000.00',
      netCashFlow: '-9000000.00',
      closingLiquidBalance: '41000000.00',
      negativeCashFlow: true,
    });
    expect(result.months[1]).toMatchObject({
      month: '2027-02',
      openingLiquidBalance: '41000000.00',
      plannedShopping: '3000000.00',
      totalExpenses: '22000000.00',
      netCashFlow: '8000000.00',
      closingLiquidBalance: '49000000.00',
    });
    expect(result.months[2]).toMatchObject({
      month: '2027-03',
      openingLiquidBalance: '49000000.00',
      plannedEvents: '5000000.00',
      totalExpenses: '24000000.00',
      netCashFlow: '6000000.00',
      closingLiquidBalance: '55000000.00',
    });
    expect(result.months[11]).toMatchObject({
      month: '2027-12',
      netCashFlow: '11000000.00',
      closingLiquidBalance: '154000000.00',
    });
    expect(result.totals).toEqual({
      income: '360000000.00',
      expenses: '256000000.00',
      netCashFlow: '104000000.00',
      plannedShopping: '3000000.00',
      plannedEvents: '5000000.00',
      adjustmentIncome: '0.00',
      adjustmentExpenses: '20000000.00',
      endingLiquidBalance: '154000000.00',
      minimumLiquidBalance: '41000000.00',
      negativeCashFlowMonths: ['2027-01'],
    });
    expect(result.annualAssessment).toEqual([
      {
        year: 2027,
        annualSavingsTarget: '120000000.00',
        projectedAnnualSavings: '104000000.00',
        attainmentPercent: '86.7',
        variance: '-16000000.00',
        complete: true,
      },
    ]);
    expect(result.unscheduledShoppingTotal).toBe('0.00');
    expect(result.warnings).toEqual([
      {
        code: 'NEGATIVE_CASH_FLOW',
        month: '2027-01',
        message: 'Projected expenses exceed income.',
      },
    ]);
  });

  it('spreads multi-month adjustments over the inclusive range (§4.7 extra scenario)', () => {
    const result = simulateForecast(
      goldenInput({
        adjustments: [
          {
            label: 'Buy laptop',
            direction: 'EXPENSE',
            amount: '20000000.00',
            startMonth: '2027-01',
            endMonth: '2027-01',
          },
          {
            label: 'Extra travel',
            direction: 'EXPENSE',
            amount: '3000000.00',
            startMonth: '2027-03',
            endMonth: '2027-05',
          },
        ],
      }),
      goldenContext(),
    );

    expect(result.months[2]).toMatchObject({
      totalExpenses: '27000000.00',
      netCashFlow: '3000000.00',
    });
    expect(result.months[3]).toMatchObject({
      totalExpenses: '22000000.00',
      netCashFlow: '8000000.00',
    });
    expect(result.months[4]).toMatchObject({
      totalExpenses: '22000000.00',
      netCashFlow: '8000000.00',
    });
    expect(result.months[5]).toMatchObject({
      totalExpenses: '19000000.00',
      netCashFlow: '11000000.00',
    });
    expect(result.totals.expenses).toBe('265000000.00');
    expect(result.totals.endingLiquidBalance).toBe('145000000.00');
    expect(result.totals.negativeCashFlowMonths).toEqual(['2027-01']);
    expect(result.annualAssessment[0]).toMatchObject({
      projectedAnnualSavings: '95000000.00',
      attainmentPercent: '79.2',
      variance: '-25000000.00',
    });
  });

  it('treats omitted or null endMonth as a one-time adjustment and includes planned items only when enabled', () => {
    const result = simulateForecast(
      goldenInput({
        includePlannedShopping: false,
        includePlannedEvents: false,
        adjustments: [
          {
            label: 'Bonus',
            direction: 'INCOME',
            amount: '5000000.00',
            startMonth: '2027-02',
            endMonth: null,
          },
        ],
      }),
      goldenContext({ unscheduledShoppingTotal: cents('900000.00') }),
    );

    expect(result.months[0]?.adjustmentIncome).toBe('0.00');
    expect(result.months[1]).toMatchObject({
      adjustmentIncome: '5000000.00',
      totalIncome: '35000000.00',
      plannedShopping: '0.00',
      plannedEvents: '0.00',
    });
    expect(result.months[2]?.plannedEvents).toBe('0.00');
    expect(result.totals.plannedShopping).toBe('0.00');
    expect(result.totals.plannedEvents).toBe('0.00');
    expect(result.unscheduledShoppingTotal).toBe('900000.00');
  });

  it('supports CUSTOM baseline with empty trailing months and report warnings in order', () => {
    const result = simulateForecast(
      goldenInput({
        horizonMonths: 2,
        baselineMode: 'CUSTOM',
        customMonthlyIncome: '1000000.00',
        customMonthlyExpenses: '600000.00',
        openingLiquidBalance: '1000000.00',
        safetyBuffer: '2000000.00',
        adjustments: [
          {
            label: 'Big bill',
            direction: 'EXPENSE',
            amount: '3000000.00',
            startMonth: '2027-01',
            endMonth: '2027-01',
          },
        ],
      }),
      goldenContext({
        plannedShoppingByMonth: new Map(),
        plannedEventsByMonth: new Map(),
        annualSavingsTargetsByYear: new Map(),
        currentYearActualSavingsYtd: 0n,
      }),
    );

    expect(result.assumptions).toMatchObject({
      baselineMode: 'CUSTOM',
      trailingMonths: [],
      monthlyIncome: '1000000.00',
      monthlyExpenses: '600000.00',
      openingLiquidBalance: '1000000.00',
      openingLiquidBalanceSource: 'PROVIDED',
      safetyBuffer: '2000000.00',
    });
    expect(result.months[0]).toMatchObject({
      month: '2027-01',
      netCashFlow: '-2600000.00',
      closingLiquidBalance: '-1600000.00',
      negativeCashFlow: true,
    });
    expect(result.months[1]).toMatchObject({
      month: '2027-02',
      netCashFlow: '400000.00',
      closingLiquidBalance: '-1200000.00',
      negativeCashFlow: false,
    });
    expect(result.warnings).toEqual([
      {
        code: 'NEGATIVE_CASH_FLOW',
        month: '2027-01',
        message: 'Projected expenses exceed income.',
      },
      {
        code: 'NEGATIVE_BALANCE',
        month: '2027-01',
        message: 'Projected closing balance is negative.',
      },
      {
        code: 'BUFFER_BREACH',
        month: '2027-01',
        message: 'Projected closing balance falls below the safety buffer.',
      },
      {
        code: 'NEGATIVE_BALANCE',
        month: '2027-02',
        message: 'Projected closing balance is negative.',
      },
      {
        code: 'BUFFER_BREACH',
        month: '2027-02',
        message: 'Projected closing balance falls below the safety buffer.',
      },
    ]);
    expect(result.annualAssessment).toEqual([
      {
        year: 2027,
        annualSavingsTarget: '0.00',
        projectedAnnualSavings: '-2200000.00',
        attainmentPercent: null,
        variance: '-2200000.00',
        complete: false,
      },
    ]);
  });

  it('computes current-year assessment from YTD actual plus remaining horizon months', () => {
    const result = simulateForecast(
      goldenInput({
        horizonMonths: 2,
        adjustments: [
          {
            label: 'Year-end trip',
            direction: 'EXPENSE',
            amount: '5000000.00',
            startMonth: '2026-12',
          },
        ],
      }),
      goldenContext({
        todayMonthKey: '2026-11',
        trailingHistory: [],
        plannedShoppingByMonth: new Map(),
        plannedEventsByMonth: new Map(),
        annualSavingsTargetsByYear: new Map([
          [2026, cents('100000000.00')],
          [2027, cents('120000000.00')],
        ]),
        currentYearActualSavingsYtd: cents('10000000.00'),
      }),
    );

    expect(result.horizon).toEqual({
      startMonth: '2026-12',
      horizonMonths: 2,
      startDate: '2026-12-01',
      endDate: '2027-01-31',
    });
    expect(result.months).toHaveLength(2);
    expect(result.months[0]).toMatchObject({
      month: '2026-12',
      openingLiquidBalance: '50000000.00',
      netCashFlow: '-5000000.00',
      closingLiquidBalance: '45000000.00',
    });
    expect(result.assumptions).toMatchObject({
      trailingMonths: [],
      monthlyIncome: '0.00',
      monthlyExpenses: '0.00',
    });
    expect(result.annualAssessment).toEqual([
      {
        year: 2026,
        annualSavingsTarget: '100000000.00',
        projectedAnnualSavings: '5000000.00',
        attainmentPercent: '5.0',
        variance: '-95000000.00',
        complete: true,
      },
      {
        year: 2027,
        annualSavingsTarget: '120000000.00',
        projectedAnnualSavings: '0.00',
        attainmentPercent: '0.0',
        variance: '-120000000.00',
        complete: false,
      },
    ]);
  });
});
