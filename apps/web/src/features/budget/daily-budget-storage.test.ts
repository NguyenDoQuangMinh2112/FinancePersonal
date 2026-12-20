import { afterEach, describe, expect, it } from 'vitest';
import { previewTransactionsKey } from '@/features/assistant/assistant-storage';
import {
  createDefaultDailyBudgetConfig,
  dailyBudgetStorageKey,
  loadDailyBudgetConfig,
  loadPreviewSpendingTransactions,
  saveDailyBudgetConfig,
} from './daily-budget-storage';
import { DEFAULT_BUDGET_AMOUNT, DEFAULT_BUDGET_DAYS, DEFAULT_INCLUDED_CATEGORY_IDS } from './types';

afterEach(() => {
  window.localStorage.clear();
});

describe('daily budget storage', () => {
  it('defaults to disabled for a new user and stores per-user keys', () => {
    const loaded = loadDailyBudgetConfig('user-minh', '2026-12-19');

    expect(loaded.enabled).toBe(false);
    expect(loaded.totalAmount).toBe(DEFAULT_BUDGET_AMOUNT);
    expect(loaded.days).toBe(DEFAULT_BUDGET_DAYS);
    expect(loaded.startDate).toBe('2026-12-19');
    expect(loaded.includedCategoryIds).toEqual([...DEFAULT_INCLUDED_CATEGORY_IDS]);
    expect(loaded.includedCategoryIds).not.toContain('housing');

    saveDailyBudgetConfig('user-minh', {
      ...createDefaultDailyBudgetConfig('2026-12-19'),
      enabled: true,
      totalAmount: 60_000,
      days: 2,
      includedCategoryIds: ['food', 'fun'],
    });

    expect(window.localStorage.getItem(dailyBudgetStorageKey('user-minh'))).not.toBeNull();
    expect(loadDailyBudgetConfig('user-minh').enabled).toBe(true);
    expect(loadDailyBudgetConfig('user-lan').enabled).toBe(false);
    expect(loadDailyBudgetConfig('user-minh').includedCategoryIds).toEqual(['food', 'fun']);
  });

  it('sanitizes corrupt or invalid stored values back to safe defaults', () => {
    window.localStorage.setItem(dailyBudgetStorageKey('broken'), '{not json');
    expect(loadDailyBudgetConfig('broken', '2026-12-19')).toMatchObject({
      enabled: false,
      totalAmount: DEFAULT_BUDGET_AMOUNT,
      days: DEFAULT_BUDGET_DAYS,
    });

    window.localStorage.setItem(
      dailyBudgetStorageKey('invalid'),
      JSON.stringify({
        enabled: 'yes',
        totalAmount: -50,
        startDate: '2026-02-31',
        days: 999,
        includedCategoryIds: ['housing', 'ghost'],
      }),
    );
    const sanitized = loadDailyBudgetConfig('invalid', '2026-12-19');
    expect(sanitized.enabled).toBe(false);
    expect(sanitized.totalAmount).toBe(DEFAULT_BUDGET_AMOUNT);
    expect(sanitized.startDate).toBe('2026-12-19');
    expect(sanitized.days).toBe(DEFAULT_BUDGET_DAYS);
    expect(sanitized.includedCategoryIds).toEqual([...DEFAULT_INCLUDED_CATEGORY_IDS]);
  });

  it('reads only valid confirmed preview transactions for a user', () => {
    window.localStorage.setItem(
      previewTransactionsKey('user-minh'),
      JSON.stringify([
        {
          type: 'EXPENSE',
          amount: 50_000,
          transactionDate: '2026-12-19',
          categoryId: 'food',
        },
        {
          type: 'INCOME',
          amount: 2_000_000,
          transactionDate: '2026-12-19',
          categoryId: 'salary',
        },
        { type: 'EXPENSE', amount: 'bad' },
        null,
      ]),
    );

    expect(loadPreviewSpendingTransactions('user-minh')).toEqual([
      {
        type: 'EXPENSE',
        amount: 50_000,
        transactionDate: '2026-12-19',
        categoryId: 'food',
      },
      {
        type: 'INCOME',
        amount: 2_000_000,
        transactionDate: '2026-12-19',
        categoryId: 'salary',
      },
    ]);
    expect(loadPreviewSpendingTransactions('user-lan')).toEqual([]);
  });
});
