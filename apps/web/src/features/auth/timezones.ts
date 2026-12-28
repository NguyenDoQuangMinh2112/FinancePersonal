import { tr } from '@/lib/i18n';
export interface TimezoneOption {
  value: string;
  label: string;
}

/** Common IANA zones for the Vietnamese-first onboarding and profile pickers. */
export const TIMEZONE_OPTIONS: ReadonlyArray<TimezoneOption> = [
  { value: 'Asia/Ho_Chi_Minh', label: tr('Việt Nam (GMT+7)') },
  { value: 'Asia/Bangkok', label: 'Bangkok (GMT+7)' },
  { value: 'Asia/Singapore', label: 'Singapore (GMT+8)' },
  { value: 'Asia/Tokyo', label: 'Tokyo (GMT+9)' },
  { value: 'Asia/Seoul', label: 'Seoul (GMT+9)' },
  { value: 'Australia/Sydney', label: 'Sydney (GMT+10/11)' },
  { value: 'Europe/London', label: 'London (GMT+0/1)' },
  { value: 'America/New_York', label: 'New York (GMT-5/-4)' },
  { value: 'America/Los_Angeles', label: 'Los Angeles (GMT-8/-7)' },
  { value: 'UTC', label: 'UTC' },
];

export const DEFAULT_TIMEZONE = 'Asia/Ho_Chi_Minh';

export function isValidTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

/** Prefills the picker from the browser, falling back to Asia/Ho_Chi_Minh. */
export function detectBrowserTimezone(): string {
  try {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (timezone && isValidTimezone(timezone)) return timezone;
  } catch {
    // ignore and use the product default
  }
  return DEFAULT_TIMEZONE;
}

/** Includes the current value when it is not one of the preset options. */
export function timezoneOptionsWith(current: string): TimezoneOption[] {
  if (!current || TIMEZONE_OPTIONS.some((option) => option.value === current)) {
    return [...TIMEZONE_OPTIONS];
  }
  return [{ value: current, label: current }, ...TIMEZONE_OPTIONS];
}
