import { useSyncExternalStore } from 'react';
import { DEFAULT_APPEARANCE, appearanceSchema, type Appearance } from '@finmate/contracts';

/**
 * The look on screen now. The account owns it (`user.appearance`); this localStorage copy only
 * lets `index.html` paint the right colours before the session is restored.
 */
export const APPEARANCE_STORAGE_KEY = 'finmate:appearance';

export type ResolvedTheme = 'light' | 'dark';

const listeners = new Set<() => void>();
let current: Appearance = DEFAULT_APPEARANCE;

function readStored(): Appearance {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? 'null');
    return appearanceSchema.safeParse(raw).data ?? DEFAULT_APPEARANCE;
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

/** Missing in jsdom. */
function darkQuery(): MediaQueryList | undefined {
  return window.matchMedia?.('(prefers-color-scheme: dark)');
}

function resolvedTheme(): ResolvedTheme {
  if (current.mode !== 'system') return current.mode;
  return darkQuery()?.matches ? 'dark' : 'light';
}

function paint() {
  const root = document.documentElement;
  root.dataset.theme = resolvedTheme();
  root.dataset.accent = current.accent;
  listeners.forEach((listener) => listener());
}

export function applyAppearance(next: Appearance) {
  current = next;
  paint();
  try {
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage unavailable: the next visit starts from the default until the session is restored.
  }
}

/** Called once before the first render; also keeps "system" in step with the device. */
export function initAppearance() {
  current = readStored();
  paint();
  darkQuery()?.addEventListener('change', paint);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useCurrentAppearance(): Appearance {
  return useSyncExternalStore(subscribe, () => current);
}

export function useResolvedTheme(): ResolvedTheme {
  return useSyncExternalStore(subscribe, resolvedTheme);
}
