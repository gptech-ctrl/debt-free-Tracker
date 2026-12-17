import { createDftClient, rememberMeStorage, type DftClient } from '@dft/api';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** "Keep me signed in on this device": localStorage when ticked, sessionStorage when not (§10.2). */
export const remember = rememberMeStorage(window.localStorage, window.sessionStorage);

/** Null when the build has no Supabase settings; the app then shows a setup notice. */
export const supabase: DftClient | null =
  url && anonKey
    ? createDftClient({ url, anonKey, storageKey: 'dft.user.auth', storage: remember.storage })
    : null;

export const turnstileSiteKey =
  (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) || null;
