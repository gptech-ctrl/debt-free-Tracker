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
  /** Wraps the timed fetch (the dev-only screen-state preview uses this). */
  wrapFetch?: (f: typeof fetch) => typeof fetch;
}

/** Every request gives up after this long, so a save on a bad connection never spins forever. */
export const REQUEST_TIMEOUT_MS = 20_000;

/** One signal that aborts when any of `signals` does (AbortSignal.any isn't in older phones). */
function anySignal(signals: AbortSignal[]): AbortSignal {
  const c = new AbortController();
  for (const s of signals) {
    if (s.aborted) {
      c.abort(s.reason);
      break;
    }
    s.addEventListener('abort', () => c.abort(s.reason), { once: true });
  }
  return c.signal;
}

function timeoutSignal(ms: number): AbortSignal {
  if (typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(ms);
  const c = new AbortController();
  setTimeout(() => c.abort(new DOMException('The operation timed out.', 'TimeoutError')), ms);
  return c.signal;
}

/** fetch with a time limit, keeping any signal the caller passed. */
export function timedFetch(ms = REQUEST_TIMEOUT_MS, base?: typeof fetch): typeof fetch {
  return (input, init = {}) => {
    const limit = timeoutSignal(ms);
    const signal = init.signal ? anySignal([init.signal, limit]) : limit;
    return (base ?? globalThis.fetch)(input, { ...init, signal });
  };
}

/** True for "couldn't reach the server" errors: offline, timed out, connection dropped. */
export function isNetworkError(e: unknown): boolean {
  const x = (e ?? {}) as { name?: string; message?: string; hint?: string; code?: string };
  const text = `${x.name ?? ''} ${x.message ?? ''} ${x.hint ?? ''}`;
  return (
    x.name === 'TimeoutError' ||
    x.name === 'AuthRetryableFetchError' ||
    /TimeoutError|timed out|Failed to fetch|NetworkError|Load failed|network|aborted/i.test(text)
  );
}

/** A failed session renewal that really ends the session (refused), not a dropped connection. */
export function refreshEnded(e: unknown): boolean {
  return !!e && !isNetworkError(e);
}

/**
 * A refused insert whose own id is already there (the table's primary key): an earlier send of
 * the same row got through. Other duplicates (a phone number taken) are real refusals.
 */
export function isDuplicateId(e: unknown): boolean {
  const x = (e ?? {}) as { code?: string; message?: string; details?: string };
  return x.code === '23505' && /_pkey/.test(`${x.message ?? ''} ${x.details ?? ''}`);
}

/** The error of a failed request with its HTTP status, so a server fault (5xx) can be told apart. */
export function withStatus(r: { error: unknown; status?: number }): unknown {
  const e = r.error;
  return e && typeof e === 'object' && r.status ? Object.assign(e, { status: r.status }) : e;
}

export type ErrorKind = 'network' | 'session' | 'denied' | 'server';

/** What kind of trouble a failed request had, so the message can say how to fix it. */
export function errorKind(e: unknown): ErrorKind {
  if (isNetworkError(e)) return 'network';
  const x = (e ?? {}) as { status?: number; code?: string; message?: string };
  const msg = x.message ?? '';
  if (
    x.status === 401 ||
    x.code === 'PGRST301' ||
    /JWT expired|invalid JWT|not authenticated/i.test(msg)
  )
    return 'session';
  if (x.status === 403 || x.code === '42501' || /permission denied|row-level security/i.test(msg))
    return 'denied';
  return 'server';
}

export function createDftClient({
  url,
  anonKey,
  storageKey,
  storage,
  wrapFetch,
}: ClientOptions): DftClient {
  if (!url || !anonKey) throw new Error('VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY must be set');
  return createClient<Database>(url, anonKey, {
    global: { fetch: wrapFetch ? wrapFetch(timedFetch()) : timedFetch() },
    auth: {
      storageKey,
      ...(storage ? { storage } : {}),
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });
}
