import { describe, expect, it } from 'vitest';
import { resolveReturnTo } from './return-to';

describe('resolveReturnTo', () => {
  it('falls back to /dashboard when no state is given', () => {
    expect(resolveReturnTo(undefined)).toBe('/dashboard');
    expect(resolveReturnTo(null)).toBe('/dashboard');
    expect(resolveReturnTo({})).toBe('/dashboard');
  });

  it('preserves safe in-app paths, including search and hash', () => {
    expect(resolveReturnTo({ from: '/transactions?type=expense#top' })).toBe(
      '/transactions?type=expense#top',
    );
    expect(
      resolveReturnTo({ from: { pathname: '/budgets', search: '?month=12', hash: '#items' } }),
    ).toBe('/budgets?month=12#items');
  });

  it('rejects external, protocol-relative and auth-loop paths', () => {
    for (const unsafe of [
      'https://evil.example/phish',
      '//evil.example/phish',
      'javascript:alert(1)',
      '/login',
      '/login?from=/dashboard',
      '/register',
    ]) {
      expect(resolveReturnTo({ from: unsafe })).toBe('/dashboard');
    }
  });
});
