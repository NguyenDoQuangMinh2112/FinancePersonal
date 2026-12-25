import type { AccountDto } from '@finmate/contracts';
import { describe, expect, it } from 'vitest';
import { resolveAccountId } from './category-account-resolver';

const accounts = [
  { id: 'bank', name: 'Vietcombank', type: 'BANK' },
  { id: 'cash', name: 'Tiền mặt', type: 'CASH' },
  { id: 'momo', name: 'Ví MoMo', type: 'EWALLET' },
  { id: 'zalo', name: 'Ví ZaloPay', type: 'EWALLET' },
] as unknown as AccountDto[];

describe('resolveAccountId', () => {
  it.each([
    ['vi momo', 'momo'],
    ['MoMo', 'momo'],
    // Two wallets match, so the guess would be a coin toss.
    ['ví', 'cash'],
    ['Techcombank', 'cash'],
    [undefined, 'cash'],
  ])('%s -> %s', (name, id) => {
    expect(resolveAccountId(accounts, name)).toBe(id);
  });

  it('finds "Momo-Quang Minh" for "ví MoMo", ahead of another cash account', () => {
    const own = [
      { id: 'cash', name: 'Tiền mặt', type: 'CASH' },
      { id: 'momo', name: 'Momo-Quang Minh', type: 'CASH' },
    ] as unknown as AccountDto[];
    expect(resolveAccountId(own, 'ví MoMo')).toBe('momo');
  });
});
