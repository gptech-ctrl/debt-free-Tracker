import { createDftClient, rememberMeStorage, type DftClient } from '@dft/api';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** "Keep me signed in": localStorage when ticked, sessionStorage when not (§10.2). */
export const remember = rememberMeStorage(window.localStorage, window.sessionStorage);

/** Its own storage key: admin and user sessions stay separate (§10.6). */
export const supabase: DftClient | null =
  url && anonKey
    ? createDftClient({ url, anonKey, storageKey: 'dft.admin.auth', storage: remember.storage })
    : null;

export const turnstileSiteKey =
  (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) || null;
export const userAppUrl =
  (import.meta.env.VITE_USER_APP_URL as string | undefined) ||
  (import.meta.env.MODE === 'pages' ? '../' : '/');
export const allowDemo = import.meta.env.VITE_ALLOW_DEMO === 'true';
