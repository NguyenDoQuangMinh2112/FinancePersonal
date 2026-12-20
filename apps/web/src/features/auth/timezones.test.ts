import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TIMEZONE,
  detectBrowserTimezone,
  isValidTimezone,
  timezoneOptionsWith,
} from './timezones';

describe('timezone helpers', () => {
  it('validates IANA zone names', () => {
    expect(isValidTimezone('Asia/Ho_Chi_Minh')).toBe(true);
    expect(isValidTimezone('America/New_York')).toBe(true);
    expect(isValidTimezone('Not/A_Zone')).toBe(false);
    expect(isValidTimezone('')).toBe(false);
  });

  it('adds the current zone to the preset list when missing', () => {
    const withDefault = timezoneOptionsWith(DEFAULT_TIMEZONE);
    expect(withDefault).toHaveLength(10);

    const withCustom = timezoneOptionsWith('Europe/Paris');
    expect(withCustom[0]).toEqual({ value: 'Europe/Paris', label: 'Europe/Paris' });
    expect(withCustom).toHaveLength(11);
  });

  it('detects a valid browser timezone', () => {
    expect(isValidTimezone(detectBrowserTimezone())).toBe(true);
  });
});
