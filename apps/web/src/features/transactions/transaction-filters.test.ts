import { describe, expect, it } from 'vitest';
import { parseTransactionFilters, periodRange, toListParams } from './transaction-filters';

const ACCOUNT_ID = '33333333-3333-4333-8333-333333333333';

describe('parseTransactionFilters', () => {
  it('falls back to defaults for malformed params instead of sending them to the API', () => {
    const filters = parseTransactionFilters(
      new URLSearchParams(
        'period=week&from=2026-02-30&type=TRANSFER&accountId=abc&minAmount=0&maxAmount=12.5&sort=name&page=-2',
      ),
    );

    expect(filters).toEqual({
      q: '',
      period: 'this_month',
      from: '',
      to: '',
      type: '',
      categoryId: '',
      accountId: '',
      minAmount: '',
      maxAmount: '',
      sort: 'date_desc',
      page: 1,
    });
  });

  it('keeps valid params', () => {
    const filters = parseTransactionFilters(
      new URLSearchParams(
        `q= cafe &period=custom&from=2026-12-01&to=2026-12-15&type=EXPENSE&accountId=${ACCOUNT_ID}&minAmount=50000&sort=amount_desc&page=3`,
      ),
    );

    expect(filters).toMatchObject({
      q: 'cafe',
      period: 'custom',
      from: '2026-12-01',
      to: '2026-12-15',
      type: 'EXPENSE',
      accountId: ACCOUNT_ID,
      minAmount: '50000',
      sort: 'amount_desc',
      page: 3,
    });
  });
});

describe('periodRange', () => {
  const range = (period: Parameters<typeof periodRange>[0]['period'], today: string) =>
    periodRange({ period, from: '', to: '' }, today);

  it('crosses year boundaries for month presets', () => {
    expect(range('this_month', '2026-01-15')).toEqual({ from: '2026-01-01', to: '2026-01-31' });
    expect(range('last_month', '2026-01-15')).toEqual({ from: '2025-12-01', to: '2025-12-31' });
    expect(range('last_3_months', '2026-01-15')).toEqual({ from: '2025-11-01', to: '2026-01-31' });
    expect(range('this_year', '2026-01-15')).toEqual({ from: '2026-01-01', to: '2026-12-31' });
    expect(range('all', '2026-01-15')).toEqual({});
  });

  it('ends February on the 29th in leap years', () => {
    expect(range('last_month', '2028-03-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });

  it('passes custom bounds through, leaving a missing side open', () => {
    expect(periodRange({ period: 'custom', from: '2026-12-05', to: '' }, '2026-12-22')).toEqual({
      from: '2026-12-05',
    });
  });
});

describe('toListParams', () => {
  it('only sends search once it has 2 characters', () => {
    const base = parseTransactionFilters(new URLSearchParams('q=a'));
    expect(toListParams(base, '2026-12-22').search).toBeUndefined();
    expect(toListParams({ ...base, q: 'ab' }, '2026-12-22').search).toBe('ab');
  });
});
