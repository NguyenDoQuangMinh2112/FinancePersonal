import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_APPEARANCE } from '@finmate/contracts';
import { App } from '@/app/App';
import { SESSION_STORAGE_KEY } from '@/features/auth/return-to';
import { APPEARANCE_STORAGE_KEY, applyAppearance, initAppearance } from '@/lib/appearance';

const root = document.documentElement;

function savedAppearance() {
  return JSON.parse(window.localStorage.getItem(SESSION_STORAGE_KEY) ?? '{}').appearance;
}

function renderTab() {
  return render(
    <MemoryRouter initialEntries={['/settings?tab=appearance']}>
      <App />
    </MemoryRouter>,
  );
}

/** jsdom has no matchMedia: a device setting the test can flip. */
function stubDevice(matches: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    matches,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
  };
  vi.stubGlobal('matchMedia', () => query);
  return (dark: boolean) => {
    query.matches = dark;
    listeners.forEach((listener) => listener());
  };
}

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem(
    SESSION_STORAGE_KEY,
    JSON.stringify({ id: 'preview-minh', email: 'minh@example.com', displayName: 'Minh' }),
  );
  applyAppearance(DEFAULT_APPEARANCE);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Settings: Giao diện', () => {
  it('applies a choice at once, saves it to the account and resets to the default', async () => {
    const user = userEvent.setup();
    renderTab();
    const reset = screen.getByRole('button', { name: 'Đặt lại mặc định' });
    expect(screen.getByRole('radio', { name: 'Hệ thống' })).toBeChecked();
    expect(reset).toBeDisabled();

    await user.click(screen.getByRole('radio', { name: 'Tối' }));
    expect(root.dataset.theme).toBe('dark');
    await user.click(screen.getByRole('radio', { name: 'Xanh ngọc' }));
    expect(root.dataset.accent).toBe('teal');

    // Two quick choices are saved one after the other; the last one wins.
    await waitFor(() => expect(savedAppearance()).toEqual({ mode: 'dark', accent: 'teal' }), {
      timeout: 3000,
    });
    expect(await screen.findByText('Đã lưu vào tài khoản.')).toBeInTheDocument();

    await user.click(reset);
    expect(root.dataset).toMatchObject({ theme: 'light', accent: 'blue' });
    await waitFor(() => expect(savedAppearance()).toEqual(DEFAULT_APPEARANCE), { timeout: 3000 });
  });

  it('keeps the accent when the header button switches the mode', async () => {
    applyAppearance({ mode: 'light', accent: 'plum' });
    const user = userEvent.setup();
    renderTab();

    await user.click(screen.getByRole('button', { name: 'Chuyển sang giao diện tối' }));

    expect(root.dataset).toMatchObject({ theme: 'dark', accent: 'plum' });
    expect(screen.getByRole('radio', { name: 'Tối' })).toBeChecked();
  });
});

describe('appearance store', () => {
  it('restores the cached look and follows the device only in system mode', () => {
    const setDevice = stubDevice(true);
    window.localStorage.setItem(
      APPEARANCE_STORAGE_KEY,
      JSON.stringify({ mode: 'system', accent: 'pink' }),
    );
    initAppearance();
    expect(root.dataset).toMatchObject({ theme: 'dark', accent: 'pink' });

    act(() => setDevice(false));
    expect(root.dataset.theme).toBe('light');

    applyAppearance({ mode: 'light', accent: 'pink' });
    act(() => setDevice(true));
    expect(root.dataset.theme).toBe('light');
  });

  it.each(['{broken', '{"mode":"neon","accent":"blue"}'])('ignores a bad cache: %s', (raw) => {
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, raw);
    initAppearance();
    expect(root.dataset).toMatchObject({ theme: 'light', accent: 'blue' });
  });
});
