/** Preview session storage key kept in browser storage until Increment 1 wires the API cookie. */
export const SESSION_STORAGE_KEY = 'finmate.preview.session';

/** Reads and sanitizes `?from=`/location state so login can only redirect inside the app. */
export function resolveReturnTo(state: unknown): string {
  const from =
    typeof state === 'object' && state !== null && 'from' in state
      ? (state as { from?: unknown }).from
      : undefined;

  let path: string | null = null;

  if (typeof from === 'string') {
    path = from;
  } else if (typeof from === 'object' && from !== null) {
    const location = from as { pathname?: unknown; search?: unknown; hash?: unknown };
    if (typeof location.pathname === 'string') {
      path = `${location.pathname}${typeof location.search === 'string' ? location.search : ''}${typeof location.hash === 'string' ? location.hash : ''}`;
    }
  }

  if (
    !path ||
    !path.startsWith('/') ||
    path.startsWith('//') ||
    path === '/login' ||
    path.startsWith('/login?') ||
    path === '/register' ||
    path.startsWith('/register?')
  ) {
    return '/dashboard';
  }

  return path;
}
