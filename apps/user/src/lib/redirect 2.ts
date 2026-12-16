import type { Flow } from './flow';

const PUBLIC = ['/signin', '/signup', '/verify', '/forgot'];

/** Where a visitor must go instead of `path`, or null to stay (§6, §10). */
export function redirectFor(
  path: string,
  status: 'signedOut' | 'signedIn',
  mustChange: boolean,
  current: Flow | null,
): string | null {
  if (path.startsWith('/dev/')) return null;
  if (status === 'signedOut') return PUBLIC.includes(path) ? null : '/signin';
  if (current === 'onboarding' && (path === '/verify' || path === '/recovery-code')) return null;
  if (current === 'resetting' && path === '/forgot') return null;
  if (path === '/recovery-code') return '/';
  if (mustChange) return path === '/set-password' ? null : '/set-password';
  if (PUBLIC.includes(path) || path === '/set-password') return '/';
  return null;
}
