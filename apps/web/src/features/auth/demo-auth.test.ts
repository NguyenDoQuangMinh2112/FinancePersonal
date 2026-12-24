import { beforeEach, describe, expect, it } from 'vitest';
import { deriveDisplayName, readStoredSession, writeStoredSession } from './demo-auth';
import { SESSION_STORAGE_KEY } from './return-to';

beforeEach(() => {
  window.localStorage.clear();
});

describe('deriveDisplayName', () => {
  it('builds a friendly name from the email local part', () => {
    expect(deriveDisplayName('alex@example.com')).toBe('Alex');
    expect(deriveDisplayName('minh.nguyen+test@example.com')).toBe('Minh Nguyen');
    expect(deriveDisplayName('lan_anh-96@example.com')).toBe('Lan Anh 96');
  });

  it('falls back to Bạn and caps at 50 characters', () => {
    expect(deriveDisplayName('+tag@example.com')).toBe('Bạn');
    expect(deriveDisplayName(`${'a'.repeat(80)}@example.com`).length).toBeLessThanOrEqual(50);
  });
});

describe('stored preview session', () => {
  it('round-trips a valid user', () => {
    const user = {
      id: 'preview-a@b.co',
      email: 'a@b.co',
      displayName: 'A',
      timezone: 'Asia/Ho_Chi_Minh',
      locale: 'vi',
      onboarded: true,
      birthDate: '1995-03-15',
    };
    writeStoredSession(user);

    expect(readStoredSession()).toEqual(user);
  });

  it('defaults missing fields for sessions saved before onboarding existed', () => {
    window.localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ id: 'preview-a@b.co', email: 'a@b.co', displayName: 'A' }),
    );

    expect(readStoredSession()).toEqual({
      id: 'preview-a@b.co',
      email: 'a@b.co',
      displayName: 'A',
      timezone: 'Asia/Ho_Chi_Minh',
      locale: 'vi',
      onboarded: true,
      birthDate: null,
    });
  });

  it('ignores malformed or incomplete storage entries', () => {
    window.localStorage.setItem(SESSION_STORAGE_KEY, '{not-json');
    expect(readStoredSession()).toBeNull();

    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ email: 'a@b.co' }));
    expect(readStoredSession()).toBeNull();
  });

  it('clears the session on logout', () => {
    writeStoredSession({
      id: 'preview-a@b.co',
      email: 'a@b.co',
      displayName: 'A',
      timezone: 'Asia/Ho_Chi_Minh',
      locale: 'vi',
      onboarded: true,
    });
    writeStoredSession(null);

    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });
});
