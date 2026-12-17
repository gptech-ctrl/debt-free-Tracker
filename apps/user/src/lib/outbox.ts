import { useSyncExternalStore } from 'react';
import { errorKind, type SpendInput } from '@dft/api';
import { errorKey, type ErrorMessageKey } from './errors';

/** An expense saved on this device while offline, waiting to be sent. */
export type Queued = SpendInput & {
  id: string;
  /** Set when the server refused it (not a connection problem): the reason to show. */
  failed?: ErrorMessageKey;
};

const key = (uid: string) => `dft.outbox.${uid}`;

/**
 * Expenses logged offline, per user, kept in local storage so they survive closing the app.
 * Each has its own id, so sending one twice can't make a duplicate (the server keeps the first).
 */
export function createOutbox(storage: Storage | null) {
  const subs = new Set<() => void>();
  // One send at a time per user: a second call while one runs gets nothing new to report.
  const running = new Set<string>();
  // Always read storage, so two tabs share one queue; keep the parsed list while the text is the
  // same, so React gets the same object until something changes.
  const cache = new Map<string, { raw: string | null; v: Queued[] }>();
  const read = (uid: string): Queued[] => {
    let raw: string | null = null;
    try {
      raw = storage?.getItem(key(uid)) ?? null;
    } catch {
      raw = null;
    }
    const hit = cache.get(uid);
    if (hit && hit.raw === raw) return hit.v;
    let v: Queued[] = [];
    try {
      const parsed = JSON.parse(raw ?? '[]') as unknown;
      if (Array.isArray(parsed)) v = parsed as Queued[];
    } catch {
      v = [];
    }
    cache.set(uid, { raw, v });
    return v;
  };
  const write = (uid: string, v: Queued[]) => {
    const raw = v.length ? JSON.stringify(v) : null;
    cache.set(uid, { raw, v });
    try {
      if (raw) storage?.setItem(key(uid), raw);
      else storage?.removeItem(key(uid));
    } catch {
      // Storage full or blocked: the queue still lives for this visit.
    }
    for (const f of subs) f();
  };
  // Another tab changed a queue: tell this tab's screens.
  if (typeof window !== 'undefined' && storage)
    window.addEventListener('storage', (e) => {
      if (e.key?.startsWith('dft.outbox.')) for (const f of subs) f();
    });
  return {
    list: read,
    add(uid: string, item: Queued) {
      write(uid, [...read(uid).filter((x) => x.id !== item.id), { ...item, failed: undefined }]);
    },
    remove(uid: string, id: string) {
      write(
        uid,
        read(uid).filter((x) => x.id !== id),
      );
    },
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
    /**
     * Send in order. Stops at a connection problem, a server hiccup, an ended session, or when
     * `isCurrent()` says the signed-in user is no longer `uid` (so one user's expenses never go
     * into another's account). Only the server refusing the expense itself marks it failed.
     */
    async flush(
      uid: string,
      send: (x: Queued) => Promise<unknown>,
      isCurrent: () => boolean = () => true,
    ) {
      let sent = 0;
      if (running.has(uid)) return { sent, left: read(uid).length };
      running.add(uid);
      try {
        for (const x of read(uid)) {
          if (x.failed) continue;
          if (!isCurrent()) break;
          if (!read(uid).some((y) => y.id === x.id)) continue; // sent or deleted in another tab
          try {
            await send(x);
            write(
              uid,
              read(uid).filter((y) => y.id !== x.id),
            );
            sent++;
          } catch (e) {
            if (!refused(e)) break;
            write(
              uid,
              read(uid).map((y) => (y.id === x.id ? { ...y, failed: errorKey(e) } : y)),
            );
          }
        }
      } finally {
        running.delete(uid);
      }
      return { sent, left: read(uid).length };
    },
  };
}

/** The server turned this expense down for what it is (bad value, not allowed), not a hiccup. */
function refused(e: unknown): boolean {
  const kind = errorKind(e);
  if (kind === 'denied') return true;
  if (kind !== 'server') return false;
  const x = (e ?? {}) as { status?: number; code?: string };
  return /^(22|23)/.test(x.code ?? '') || (!!x.status && x.status >= 400 && x.status < 500);
}

export const outbox = createOutbox(typeof localStorage === 'undefined' ? null : localStorage);

const EMPTY: Queued[] = [];
/** This user's queued expenses, live. */
export function useOutbox(uid: string | undefined): Queued[] {
  return useSyncExternalStore(
    outbox.subscribe,
    () => (uid ? outbox.list(uid) : EMPTY),
    () => EMPTY,
  );
}

export const newSpendId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : // Old browsers: a v4-shaped id from Math.random (only used to avoid duplicates).
      'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });
