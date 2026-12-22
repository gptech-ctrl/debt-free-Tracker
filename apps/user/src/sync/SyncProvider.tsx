import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  SHARED_KINDS,
  classifySyncError,
  keepMine,
  refreshEnded,
  sendOp,
  syncErrorKey,
  type OpKind,
  type OpPayloads,
} from '@dft/api';
import { useToast } from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../lib/i18n';
import { persistNow } from '../lib/persistNow';
import { supabase } from '../lib/supabase';
import { keepSeen } from './keepSeen';
import { migrateOutbox } from './migrateOutbox';
import { OpsContext, familiesOf } from './overlay';
import { createQueue } from './queue';
import { createRunner } from './runner';
import { idbStore, memoryStore, type Base, type Op, type OpLabel } from './store';

export interface SyncApi {
  /** Keep a change on this phone and send it in the background. Throws if the phone is full. */
  enqueue<K extends OpKind>(
    kind: K,
    payload: OpPayloads[K],
    o: {
      rows: string[];
      label: OpLabel;
      base?: Base;
      creates?: string[];
      needs?: string[];
      blob?: Blob;
      /** Wait this long (ms) before sending it, so Undo can still take it back. */
      holdMs?: number;
    },
  ): Promise<Op>;
  /** Take back a change not yet being sent; false if it is (or is gone). */
  cancel(id: string): boolean;
  discard(id: string): string[];
  keepMine(id: string): void;
  retry(id: string): void;
  /** This user's queued changes as they are now, not as at the last render. */
  list(): Op[];
  /** The version op `opId` left row `rowId` at, if it landed from this tab. */
  landedAt(opId: string, rowId: string): string | undefined;
  /** Changes still to send. */
  waiting: number;
  /** Changes that couldn't sync, or wait on one that couldn't. */
  problems: Op[];
  stateOf(rowId: string): 'waiting' | 'problem' | null;
  /** No IndexedDB here: changes are kept only until the app closes. */
  memoryOnly: boolean;
  /** The file kept with op `opId` (a receipt waiting to upload). */
  blob(opId: string): Promise<Blob | undefined>;
  /**
   * Receipts this user has opened, kept on this phone so they open offline too. Only for the
   * signed-in user; all of them are forgotten when they sign out.
   */
  seen: {
    keep(path: string, b: Blob): Promise<void>;
    get(path: string): Promise<Blob | undefined>;
    forget(path: string): void;
    /** Moves when one is kept, so a screen can look again. */
    version: number;
  };
}

const SyncContext = createContext<SyncApi | null>(null);
const EMPTY: Op[] = [];
const isWaiting = (op: Op) => op.status === 'pending' || op.status === 'sending';
const sleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

/** The signed-in user's queue of changes, sent in the background while the app is open. */
export function SyncProvider({ children }: { children: ReactNode }) {
  const uid = useAuth().session?.user.id;
  const qc = useQueryClient();
  const toast = useToast();
  const { t } = useI18n();
  const [{ queue, store, memoryOnly }] = useState(() => {
    const memoryOnly = typeof indexedDB === 'undefined';
    const store = memoryOnly ? memoryStore() : idbStore();
    return { queue: createQueue(store), store, memoryOnly };
  });
  const [seenVersion, setSeenVersion] = useState(0);
  // Signed out (or the session ended): the receipts kept for that user go from this phone.
  const lastUid = useRef(uid);
  useEffect(() => {
    const was = lastUid.current;
    lastUid.current = uid;
    if (was && was !== uid) void store.delSeen(was).catch(() => {});
  }, [uid, store]);
  const ops = useSyncExternalStore(
    queue.subscribe,
    () => (uid ? queue.list(uid) : EMPTY),
    () => EMPTY,
  );
  // Landed and waiting for the screens to refetch: no longer shown as waiting.
  const [landed, setLanded] = useState<ReadonlySet<string>>(() => new Set());
  // Drop landed ids once their op has left the queue.
  useEffect(() => {
    setLanded((s) => {
      const kept = [...s].filter((id) => ops.some((o) => o.id === id));
      return kept.length === s.size ? s : new Set(kept);
    });
  }, [ops]);
  // The user signed in right now, read by a send already under way: set while rendering, so it
  // is never a step behind the session.
  const uidNow = useRef(uid);
  uidNow.current = uid;
  // Read by the runner, which outlives a change of language or currency.
  const say = useRef({ toast, t });
  say.current = { toast, t };
  const kick = useRef<(announce?: boolean) => void>(() => {});

  useEffect(() => {
    const db = supabase;
    if (!db) return;
    const refetch = (op: Op) =>
      Promise.all(familiesOf(op.kind).map((f) => qc.invalidateQueries({ queryKey: [f, op.uid] })));
    const runner = createRunner({
      queue,
      uid: () => uidNow.current,
      isCurrent: (u) => uidNow.current === u,
      send: (op, blob) => sendOp(db, { ...op, retried: op.tries > 0 }, blob),
      classify: (e, op) => {
        const c = classifySyncError(e, SHARED_KINDS.has(op.kind as OpKind));
        if (c === 'retry' || c === 'session') return c;
        return { reason: c, errorKey: syncErrorKey(e) };
      },
      refreshSession: async () => {
        try {
          const { error } = await db.auth.refreshSession();
          return !error ? 'ok' : refreshEnded(error) ? 'ended' : 'network';
        } catch {
          return 'network';
        }
      },
      // Only the tab sending it gets here, once per refusal.
      onRefused: (op) =>
        say.current.toast.show(say.current.t('sync_failed_t', { t: op.label.title })),
      onLanded: async (op) => {
        // A receipt uploaded from this phone stays here, so it opens offline without a first view.
        if (op.kind === 'biz.receipt.upload' && op.hasBlob && uidNow.current === op.uid) {
          const path = (op.payload as { path: string }).path;
          try {
            const b = await queue.blob(op.id);
            if (b && (await keepSeen(store, () => uidNow.current, op.uid, path, b)))
              setSeenVersion((v) => v + 1);
          } catch {
            // Not kept (no space, say): it opens from the server instead.
          }
        }
        setLanded((s) => new Set(s).add(op.id));
        await Promise.race([refetch(op), sleep(10_000)]);
        // Saved before the op leaves the queue, so a reload never shows the data from before it.
        await persistNow();
      },
      // Only one tab sends; without Web Locks every tab may, which is safe: ops are idempotent.
      lock: (name, f) =>
        typeof navigator !== 'undefined' && navigator.locks
          ? navigator.locks.request(name, { ifAvailable: true }, (l) => (l ? f() : undefined))
          : f(),
      now: () => Date.now(),
      sleep,
    });
    // Offline, nothing is tried: the 'online' event starts it again.
    kick.current = (announce = false) => {
      if (!navigator.onLine) return;
      runner.kick().then(
        ({ sent }) => {
          if (announce && sent) say.current.toast.show(say.current.t('sync_done_n', { n: sent }));
        },
        () => {},
      );
    };
    // Back online or back in the app: what waits goes now, not after its backoff.
    const resume = () => {
      const u = uidNow.current;
      if (u)
        queue.wake(u).then(
          () => kick.current(true),
          () => kick.current(true),
        );
    };
    const visible = () => document.visibilityState === 'visible' && resume();
    window.addEventListener('online', resume);
    document.addEventListener('visibilitychange', visible);
    return () => {
      runner.stop();
      kick.current = () => {};
      window.removeEventListener('online', resume);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [queue, store, qc]);

  // Signed in (or opening the app): bring in the old outbox, show what waits, and send it.
  useEffect(() => {
    if (!uid) return;
    let live = true;
    void (async () => {
      if (typeof localStorage !== 'undefined')
        await migrateOutbox(localStorage, queue, uid).catch(() => 0);
      await queue.load(uid).catch(() => {});
      if (live) kick.current(true);
    })();
    return () => {
      live = false;
    };
  }, [uid, queue]);

  const shown = useMemo(() => ops.filter((o) => !landed.has(o.id)), [ops, landed]);
  const waiting = shown.filter(isWaiting).length;
  // While changes wait, try again every 30 s: 'online' can fire before the link really works.
  const anyWaiting = waiting > 0;
  useEffect(() => {
    if (!anyWaiting) return;
    const h = setInterval(() => kick.current(true), 30_000);
    return () => clearInterval(h);
  }, [anyWaiting]);

  // Stable, so a screen showing a kept receipt doesn't load it again on every queue change.
  const seenGet = useCallback(
    async (path: string) => (uid ? store.getSeen(uid, path) : undefined),
    [uid, store],
  );
  const api = useMemo<SyncApi>(() => {
    const find = (id: string) => ops.find((o) => o.id === id);
    const again = (id: string, patch: Partial<Op>) =>
      void queue
        .update(id, {
          status: 'pending',
          reason: undefined,
          errorKey: undefined,
          nextAt: undefined,
          ...patch,
        })
        .then(() => kick.current());
    return {
      async enqueue(kind, payload, o) {
        if (!uid) throw new Error('Not signed in');
        const op = await queue.enqueue(uid, { kind, payload, ...o });
        kick.current();
        return op;
      },
      cancel: (id) => queue.cancel(id),
      discard(id) {
        const ids = queue.discard(id);
        const fams = new Set(ids.flatMap((x) => familiesOf(find(x)?.kind ?? '')));
        for (const f of fams) void qc.invalidateQueries({ queryKey: [f, uid] });
        return ids;
      },
      keepMine(id) {
        const op = find(id);
        if (op?.reason) again(id, keepMine(op, op.reason));
      },
      retry: (id) => again(id, {}),
      list: () => (uid ? queue.list(uid) : EMPTY),
      landedAt: (opId, rowId) => queue.landedAt(opId, rowId),
      waiting,
      problems: shown.filter((o) => !isWaiting(o)),
      stateOf(rowId) {
        const mine = shown.filter((o) => o.rows.includes(rowId));
        if (!mine.length) return null;
        return mine.every(isWaiting) ? 'waiting' : 'problem';
      },
      memoryOnly,
      blob: queue.blob,
      seen: {
        // Read again when saving: a download that ends after signing out keeps nothing.
        keep: async (path, b) => {
          if (uid && (await keepSeen(store, () => uidNow.current, uid, path, b)))
            setSeenVersion((v) => v + 1);
        },
        get: seenGet,
        forget: (path) => void (uid && store.delSeen(uid, path).catch(() => {})),
        version: seenVersion,
      },
    };
  }, [ops, shown, waiting, queue, store, qc, uid, memoryOnly, seenVersion, seenGet]);

  return (
    <SyncContext.Provider value={api}>
      <OpsContext.Provider value={ops}>{children}</OpsContext.Provider>
    </SyncContext.Provider>
  );
}

export function useSync(): SyncApi {
  const api = useContext(SyncContext);
  if (!api) throw new Error('useSync must be used inside <SyncProvider>');
  return api;
}

/**
 * A link to the receipt at `path` kept on this phone, so it opens at once, offline too: while its
 * upload still waits, or once this user has opened it. Null if it is only on the server.
 */
export function useLocalBlobUrl(path: string | null): string | null {
  const sync = useSync();
  const { blob, seen } = sync;
  const opId = path
    ? sync
        .list()
        .find(
          (o) => o.kind === 'biz.receipt.upload' && (o.payload as { path?: string }).path === path,
        )?.id
    : undefined;
  const [url, setUrl] = useState<string | null>(null);
  const getSeen = seen.get;
  const version = seen.version;
  useEffect(() => {
    if (!path) return;
    let live = true;
    let made: string | null = null;
    (opId ? blob(opId) : getSeen(path)).then(
      (b) => {
        if (!live || !b) return;
        made = URL.createObjectURL(b);
        setUrl(made);
      },
      () => {},
    );
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
      setUrl(null);
    };
  }, [path, opId, blob, getSeen, version]);
  return path ? url : null;
}
