import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';

const P = 'dft.draft.';
const RET = 'dft.return';
const AUTH_PATHS = ['/signin', '/signup', '/verify', '/forgot', '/set-password'];

interface Rec {
  u: string;
  v: unknown;
}

/**
 * What the user typed, kept in this tab (session storage) and tagged with whose it is, so that a
 * session that ends mid-form loses nothing, and the next person on the device never sees it.
 * Passwords are never kept. Signing out on purpose clears it all.
 */
export function createDrafts(storage: Storage | null) {
  let owner: string | null = null;
  let route: string | null = null;
  const keys = () => {
    const out: string[] = [];
    for (let i = 0; i < (storage?.length ?? 0); i++) {
      const k = storage?.key(i);
      if (k?.startsWith(P)) out.push(k);
    }
    return out;
  };
  const read = (k: string): Rec | null => {
    try {
      return JSON.parse(storage?.getItem(k) ?? 'null') as Rec | null;
    } catch {
      return null;
    }
  };
  const del = (k: string) => {
    try {
      storage?.removeItem(k);
    } catch {
      // ignore
    }
  };
  const safePath = (p: string | null) =>
    p && p.startsWith('/') && !p.startsWith('//') && !AUTH_PATHS.includes(p.split('?')[0]!)
      ? p
      : null;

  return {
    /** Who is signed in (null: nobody). Another person's drafts are dropped. */
    setOwner(uid: string | null) {
      owner = uid;
      if (!uid) return;
      for (const k of keys()) if (read(k)?.u !== uid) del(k);
      const r = read(RET);
      if (r && r.u !== uid) del(RET);
    },
    get<T>(key: string): T | undefined {
      if (!owner) return undefined;
      const r = read(P + key);
      return r && r.u === owner ? (r.v as T) : undefined;
    },
    set(key: string, v: unknown) {
      if (!owner) return;
      try {
        storage?.setItem(P + key, JSON.stringify({ u: owner, v } satisfies Rec));
      } catch {
        // Storage full or blocked: the form still works, it just isn't kept.
      }
    },
    clear: (key: string) => del(P + key),
    clearPrefix(prefix: string) {
      for (const k of keys()) if (k.startsWith(P + prefix)) del(k);
    },
    clearAll() {
      for (const k of keys()) del(k);
      del(RET);
    },
    /** Where to go back to after signing in again. */
    returnTo: {
      track(path: string) {
        route = path;
      },
      save(uid: string) {
        const p = safePath(route);
        if (!p) return del(RET);
        try {
          storage?.setItem(RET, JSON.stringify({ u: uid, v: p } satisfies Rec));
        } catch {
          // ignore
        }
      },
      pending: () => !!read(RET),
      /** Coming back to the signed-in user's saved place after their session ended. */
      returning: () => !!owner && read(RET)?.u === owner,
      peek(uid: string): string | null {
        const r = read(RET);
        return r && r.u === uid ? safePath(r.v as string) : null;
      },
      clear: () => del(RET),
    },
  };
}

export const drafts = createDrafts(typeof sessionStorage === 'undefined' ? null : sessionStorage);

/**
 * useState that survives the session ending: restored when the same person signs in again.
 * `key` null keeps nothing (e.g. a form for something not loaded yet).
 */
export function useDraft<T>(
  key: string | null,
  initial: T | (() => T),
): [T, Dispatch<SetStateAction<T>>, () => void] {
  const [v, setV] = useState<T>(() => {
    const d = key ? drafts.get<T>(key) : undefined;
    return d !== undefined ? d : typeof initial === 'function' ? (initial as () => T)() : initial;
  });
  // Only what the user changed is kept, not the starting values.
  const dirty = useRef(false);
  useEffect(() => {
    if (key && dirty.current) drafts.set(key, v);
  }, [key, v]);
  const set = useCallback<Dispatch<SetStateAction<T>>>((n) => {
    dirty.current = true;
    setV(n);
  }, []);
  const clear = useCallback(() => {
    dirty.current = false;
    if (key) drafts.clear(key);
  }, [key]);
  return [v, set, clear];
}
