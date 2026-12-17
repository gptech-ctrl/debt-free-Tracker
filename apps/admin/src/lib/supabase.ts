import { createDftClient, rememberMeStorage, type DftClient } from '@dft/api';
import { devWrap } from '../dev/states';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** "Keep me signed in": localStorage when ticked, sessionStorage when not (§10.2). */
export const remember = rememberMeStorage(window.localStorage, window.sessionStorage);

let onSessionRefused: (() => void) | null = null;
/** Called when the server refuses the session (401 on data): the auth provider checks it. */
export const watchSession = (f: (() => void) | null) => {
  onSessionRefused = f;
};
const sessionWatch =
  (f: typeof fetch): typeof fetch =>
  async (input, init) => {
    const r = await f(input, init);
    const u = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (r.status === 401 && u.includes('/rest/v1/')) onSessionRefused?.();
    return r;
  };

/** Its own storage key: admin and user sessions stay separate (§10.6). */
export const supabase: DftClient | null =
  url && anonKey
    ? createDftClient({
        url,
        anonKey,
        storageKey: 'dft.admin.auth',
        storage: remember.storage,
        // The dev/test ?state= preview bends the network under the session check.
        wrapFetch: devWrap ? (f) => sessionWatch(devWrap!(f)) : sessionWatch,
      })
    : null;

export const turnstileSiteKey =
  (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) || null;
export const userAppUrl =
  (import.meta.env.VITE_USER_APP_URL as string | undefined) ||
  (import.meta.env.MODE === 'pages' ? '../' : '/');
export const allowDemo = import.meta.env.VITE_ALLOW_DEMO === 'true';
