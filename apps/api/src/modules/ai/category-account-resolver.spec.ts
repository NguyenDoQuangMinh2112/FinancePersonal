import type { AccountDto, DefaultAccountRule } from '@finmate/contracts';
import { describe, expect, it } from 'vitest';
import { resolveAccount } from './category-account-resolver';

const account = (id: string, name: string, type: string) => ({ id, name, type }) as AccountDto;

const accounts = [
  account('vcb', 'Vietcombank', 'BANK'),
  account('mb', 'MB Bank', 'BANK'),
  account('cash', 'Tiền mặt', 'CASH'),
  account('momo', 'Ví MoMo', 'EWALLET'),
  account('zalo', 'Ví ZaloPay', 'EWALLET'),
];

const rule = (categoryKeyword: string, accountKeyword: string): DefaultAccountRule => ({
  type: 'DEFAULT_ACCOUNT_FOR_CATEGORY',
  categoryKeyword,
  accountKeyword,
});

describe('resolveAccount', () => {
  it.each([
    ['vi momo', 'momo'],
    ['MoMo', 'momo'],
    ['VCB', 'vcb'],
    ['thẻ vcb', 'vcb'],
    ['mb', 'mb'],
    ['MBBank', 'mb'],
    ['zalo pay', 'zalo'],
    ['zalo', 'zalo'],
    ['tiền mặt', 'cash'],
    // A bare "ví" names no wallet: the usual default, without a warning.
    ['ví', 'cash'],
    [undefined, 'cash'],
  ])('%s -> %s', (requestedName, accountId) => {
    expect(resolveAccount(accounts, { requestedName })).toEqual({ accountId });
  });

  it('warns about a wallet the user does not have', () => {
    expect(resolveAccount(accounts, { requestedName: 'Techcombank' })).toEqual({
      accountId: 'cash',
      warning: {
        requestedAccountName: 'Techcombank',
        availableAccountNames: accounts.map(({ name }) => name),
        reason: 'not_found',
      },
    });
  });

  it('never reads the "mb" inside "Techcombank" as MB Bank', () => {
    const own = [account('tcb', 'Techcombank', 'BANK'), account('cash', 'Tiền mặt', 'CASH')];
    expect(resolveAccount(own, { requestedName: 'MB' }).warning?.reason).toBe('not_found');
    expect(resolveAccount(own, { requestedName: 'TCB' })).toEqual({ accountId: 'tcb' });
  });

  it('asks which one when two accounts fit', () => {
    const own = [account('a', 'VCB lương', 'BANK'), account('b', 'Vietcombank chi tiêu', 'BANK')];
    expect(resolveAccount(own, { requestedName: 'vietcombank' })).toEqual({
      accountId: 'a',
      warning: {
        requestedAccountName: 'vietcombank',
        availableAccountNames: ['VCB lương', 'Vietcombank chi tiêu'],
        reason: 'ambiguous',
      },
    });
    expect(resolveAccount(own, { requestedName: 'VCB lương' })).toEqual({ accountId: 'a' });
  });

  it('finds "Momo-Quang Minh" for "ví MoMo", ahead of another cash account', () => {
    const own = [account('cash', 'Tiền mặt', 'CASH'), account('momo', 'Momo-Quang Minh', 'CASH')];
    expect(resolveAccount(own, { requestedName: 'ví MoMo' })).toEqual({ accountId: 'momo' });
  });

  describe('saved default-account rules', () => {
    const rules = [rule('an uong', 'momo'), rule('ca phe', 'vcb')];

    it('fills in the wallet when the user names none', () => {
      expect(resolveAccount(accounts, { rules, about: ['Food', 'phở'] })).toEqual({
        accountId: 'momo',
      });
      expect(resolveAccount(accounts, { rules, about: ['cà phê sáng'] })).toEqual({
        accountId: 'vcb',
      });
      expect(resolveAccount(accounts, { rules, about: ['Travel', 'taxi'] })).toEqual({
        accountId: 'cash',
      });
    });

    it('gives way to a wallet the user names', () => {
      const request = { requestedName: 'zalo', rules, about: ['Food'] };
      expect(resolveAccount(accounts, request)).toEqual({ accountId: 'zalo' });
    });

    it('skips a rule whose account is gone', () => {
      const gone = [rule('an uong', 'techcombank')];
      expect(resolveAccount(accounts, { rules: gone, about: ['Food'] })).toEqual({
        accountId: 'cash',
      });
    });
  });
});
