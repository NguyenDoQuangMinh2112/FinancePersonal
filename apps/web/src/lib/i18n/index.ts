import { en } from './en';

export type Language = 'vi' | 'en';

const STORAGE_KEY = 'finmate.language';

function storedLanguage(): Language {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'vi';
  } catch {
    return 'vi';
  }
}

/**
 * Fixed for the life of the page: label tables are built when their module loads, so switching
 * reloads instead of re-rendering.
 */
export const LANGUAGE: Language = storedLanguage();

/** For dates only. Money is VND and keeps Vietnamese grouping in both languages. */
export const DATE_LOCALE = LANGUAGE === 'en' ? 'en-GB' : 'vi-VN';

if (typeof document !== 'undefined') document.documentElement.lang = LANGUAGE;

/** The Vietnamese text is the key; `{0}`, `{1}`… take the arguments. */
export function tr(text: string, ...args: unknown[]): string {
  const template = LANGUAGE === 'en' ? (en[text] ?? text) : text;
  return args.length === 0
    ? template
    : template.replace(/\{(\d+)\}/g, (_, index) => String(args[Number(index)]));
}

export function setLanguage(language: Language): void {
  window.localStorage.setItem(STORAGE_KEY, language);
  window.location.reload();
}
