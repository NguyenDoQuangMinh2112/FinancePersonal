import { describe, expect, it } from 'vitest';
import { pageLoaders, prefetchRoute, resolveRouteLoader } from './page-loaders';

describe('resolveRouteLoader', () => {
  it('maps pathnames to the shared route loaders, ignoring query, hash and trailing slashes', () => {
    expect(resolveRouteLoader('/')).toBe(pageLoaders.dashboard);
    expect(resolveRouteLoader('/dashboard')).toBe(pageLoaders.dashboard);
    expect(resolveRouteLoader('/calendar')).toBe(pageLoaders.calendar);
    expect(resolveRouteLoader('/calendar/?month=2027-03#top')).toBe(pageLoaders.calendar);
    expect(resolveRouteLoader('/events/ev-dalat-2027?tab=cost')).toBe(pageLoaders.eventDetail);
    expect(resolveRouteLoader('/savings/sg-iphone/')).toBe(pageLoaders.savingsDetail);
    expect(resolveRouteLoader('/shopping')).toBe(pageLoaders.shopping);
    expect(resolveRouteLoader('/settings')).toBe(pageLoaders.settings);
  });

  it('returns null for unknown paths', () => {
    expect(resolveRouteLoader('/khong-ton-tai')).toBeNull();
    expect(resolveRouteLoader('/savings/a/b')).toBeNull();
  });
});

describe('prefetchRoute', () => {
  it('resolves quietly for unmatched and matched routes', async () => {
    await expect(prefetchRoute('/khong-ton-tai')).resolves.toBeUndefined();
    await expect(prefetchRoute('/calendar')).resolves.toBeUndefined();
  });
});
