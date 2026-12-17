/**
 * Development and test builds only: `?state=<name>` previews a screen state by bending the
 * network (never imported by a production build). Sign-in calls are left alone.
 */
export const DEV_STATES = [
  'loading',
  'slow',
  'error',
  'offline',
  'empty',
  'noresults',
  'denied',
  'session',
  'validation',
  'success',
] as const;
export type DevState = (typeof DEV_STATES)[number];

/** The state asked for in `?state=` (in the search, or after `?` in the hash), if any. */
export function stateFromUrl(loc: { search: string; hash: string }): DevState | null {
  const q = loc.search || (loc.hash.includes('?') ? loc.hash.slice(loc.hash.indexOf('?')) : '');
  const v = new URLSearchParams(q).get('state');
  return (DEV_STATES as readonly string[]).includes(v ?? '') ? (v as DevState) : null;
}

/** The user's own data, as opposed to their profile, settings and the app's config. */
const DATA_TABLES =
  /\/rest\/v1\/(debts|debt_payments|investments|investment_payments|goals|expenses|split_[a-z_]+)(\?|$)/;

/** What the app needs to open at all; loading and slow leave these alone so the screen shows. */
const BOOT = /\/rest\/v1\/(profiles|app_config)(\?|$)/;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Wraps fetch to produce `state` on data calls. */
export function devFetch(state: DevState): (f: typeof fetch) => typeof fetch {
  let slowN = 0;
  let sessionEnded = false;
  return (f) => async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = (
      init?.method ?? (input instanceof Request ? input.method : 'GET')
    ).toUpperCase();
    const data = url.includes('/rest/v1/') || url.includes('/functions/v1/');
    if (state === 'session') {
      if (!sessionEnded && data) {
        return json(401, { code: 'PGRST301', message: 'JWT expired' });
      }
      if (!sessionEnded && url.includes('/auth/v1/token') && url.includes('refresh_token')) {
        sessionEnded = true;
        return json(400, { error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' });
      }
      return f(input, init);
    }
    if (!data) return f(input, init);
    switch (state) {
      case 'loading':
        if (BOOT.test(url)) return f(input, init);
        return new Promise<Response>(() => {});
      case 'slow':
        if (BOOT.test(url)) return f(input, init);
        await new Promise((r) => setTimeout(r, ++slowN * 4000));
        return f(input, init);
      case 'error':
        return json(500, { message: 'Preview: the server had a problem' });
      case 'offline':
        throw new TypeError('Failed to fetch');
      case 'denied':
        return DATA_TABLES.test(url) || url.includes('/rpc/')
          ? json(403, { code: '42501', message: 'permission denied (preview)' })
          : f(input, init);
      case 'empty':
        return method === 'GET' && DATA_TABLES.test(url) ? json(200, []) : f(input, init);
      case 'noresults':
        return url.includes('/rpc/admin_users') ? json(200, []) : f(input, init);
      default:
        return f(input, init);
    }
  };
}
