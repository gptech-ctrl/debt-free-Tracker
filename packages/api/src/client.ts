/** Supabase client factory (§4, §10.2). */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

export type DftClient = SupabaseClient<Database>;

const REMEMBER_KEY = 'dft.remember';

/** Minimal storage interface, so tests and non-browser code can pass their own. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * Session storage that follows "Keep me signed in on this device": the session lives in
 * localStorage when ticked, sessionStorage when not. The choice itself is kept in localStorage.
 */
export function rememberMeStorage(local: KeyValueStorage, session: KeyValueStorage) {
  const remember = (): boolean => local.getItem(REMEMBER_KEY) !== 'false';
  const target = (): KeyValueStorage => (remember() ? local : session);
  return {
    setRememberMe(on: boolean): void {
      local.setItem(REMEMBER_KEY, on ? 'true' : 'false');
    },
    getRememberMe: remember,
    storage: {
      getItem: (k: string) => target().getItem(k),
      setItem: (k: string, v: string) => {
        target().setItem(k, v);
        // Never leave a copy in the other store.
        (remember() ? session : local).removeItem(k);
      },
      removeItem: (k: string) => {
        local.removeItem(k);
        session.removeItem(k);
      },
    } satisfies KeyValueStorage,
  };
}

export interface ClientOptions {
  url: string;
  anonKey: string;
  /** Separate keys keep the user and admin apps' sessions apart on localhost. */
  storageKey: string;
  storage?: KeyValueStorage;
}

export function createDftClient({ url, anonKey, storageKey, storage }: ClientOptions): DftClient {
  if (!url || !anonKey) throw new Error('VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY must be set');
  return createClient<Database>(url, anonKey, {
    auth: {
      storageKey,
      ...(storage ? { storage } : {}),
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });
}
