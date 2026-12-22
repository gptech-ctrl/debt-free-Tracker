import { newId } from './ids';
import { bySeq, type Base, type Op, type OpLabel, type OpStore } from './store';

export interface NewOp {
  kind: string;
  payload: unknown;
  base?: Base;
  rows: string[];
  creates?: string[];
  needs?: string[];
  label: OpLabel;
  blob?: Blob;
  /** Wait this long (ms) before sending it, so Undo can still take it back. */
  holdMs?: number;
}
type Patch = Partial<Omit<Op, 'id' | 'uid' | 'seq'>>;

const EMPTY: Op[] = [];

/**
 * The queue of changes waiting to be sent, per user. `list` is a snapshot for screens, refreshed by
 * `load` and when another tab says it changed the store.
 */
export function createQueue(store: OpStore) {
  // Time-ordered so ops from two tabs keep the order they were made in; `last` keeps this queue's
  // numbers rising. Two tabs may pick the same number: the store and `bySeq` tell them apart by id.
  let last = 0;
  const nextSeq = () =>
    (last = Math.max(Date.now() * 1000 + Math.floor(Math.random() * 1000), last + 1));
  const snaps = new Map<string, Op[]>();
  // Bumped on every change shown, so a store read that began before it is not shown over it.
  let version = 0;
  const subs = new Set<() => void>();
  const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('dft-sync');
  const tell = (uid: string) => channel?.postMessage({ uid });
  // Cancelled or discarded: still shown while the store deletes them, but never written or sent.
  const dropping = new Set<string>();
  // Deleted from the store: a read that began before can't show them again.
  const gone = new Set<string>();
  // `${opId} ${rowId}` → the version an op left a row at, once landed (kept for the app's life).
  const versions = new Map<string, string>();
  /**
   * `{after}` of an op that has landed is that op's version of the row. An op's base is always
   * its first row's (others are listed only to show their waiting tag).
   */
  const resolve = (base: Base, rows: string[]): Base => {
    if (!base || typeof base === 'string' || !rows[0]) return base;
    return versions.get(`${base.after} ${rows[0]}`) ?? base;
  };
  const show = (uid: string, ops: Op[]) => {
    version++;
    snaps.set(
      uid,
      ops.filter((o) => !gone.has(o.id)),
    );
    for (const f of subs) f();
  };
  const showOne = (op: Op) =>
    show(op.uid, [...(snaps.get(op.uid) ?? []).filter((o) => o.id !== op.id), op].sort(bySeq));
  const find = (id: string) => {
    for (const ops of snaps.values()) {
      const op = ops.find((o) => o.id === id);
      if (op) return op;
    }
  };
  // Written to the store first, so the list never shows what isn't kept.
  const save = async (op: Op) => {
    if (dropping.has(op.id) || gone.has(op.id)) return;
    await store.put(op);
    if (find(op.id) && !dropping.has(op.id)) showOne(op);
    else await store.del(op.id, op.uid); // cancelled while this was written: don't bring it back
    tell(op.uid);
  };
  const hide = (uid: string, gone: Op[]) => {
    const ids = new Set(gone.map((o) => o.id));
    show(
      uid,
      (snaps.get(uid) ?? []).filter((o) => !ids.has(o.id)),
    );
  };
  const del = async (uid: string, gone: Op[]) => {
    await Promise.all(
      gone.map((op) =>
        Promise.all([store.del(op.id, uid), op.hasBlob ? store.delBlob(op.id) : undefined]),
      ),
    );
    tell(uid);
  };
  /**
   * Cancel and Discard: off the phone first, then off the list, so a reload can't bring back (and
   * send) what the user took back. A failed delete leaves it shown.
   */
  const drop = (uid: string, ops: Op[]) => {
    for (const o of ops) dropping.add(o.id);
    del(uid, ops)
      .then(
        () => {
          for (const o of ops) gone.add(o.id);
          hide(uid, ops);
        },
        () => refresh(uid),
      )
      .finally(() => {
        for (const o of ops) dropping.delete(o.id);
      });
  };
  const refresh = (uid: string) => {
    const v = version;
    store.all(uid).then(
      (ops) => {
        if (v === version) show(uid, ops);
      },
      () => {},
    );
  };
  if (channel)
    channel.onmessage = (e: MessageEvent<{ uid?: unknown }>) => {
      const uid = e.data?.uid;
      if (typeof uid === 'string' && snaps.has(uid)) refresh(uid);
    };

  return {
    /** Keep a change (and its file) for user `uid`. Throws if the store is full. */
    async enqueue(uid: string, o: NewOp): Promise<Op> {
      const op: Op = {
        id: newId(),
        uid,
        seq: nextSeq(),
        kind: o.kind,
        payload: o.payload,
        base: resolve(o.base ?? null, o.rows),
        rows: o.rows,
        creates: o.creates ?? [],
        needs: o.needs ?? [],
        label: o.label,
        createdAt: new Date().toISOString(),
        status: 'pending',
        tries: 0,
        ...(o.blob && { hasBlob: true }),
        ...(o.holdMs && { notBefore: Date.now() + o.holdMs }),
      };
      if (o.blob) await store.putBlob(op.id, o.blob);
      await store.put(op);
      showOne(op);
      tell(uid);
      return op;
    },
    list: (uid: string): Op[] => snaps.get(uid) ?? EMPTY,
    /**
     * Read this user's ops. With `recover` (only the tab holding the send lock), one left
     * `sending` (the app closed mid-send) is pending again, counted as tried: it may have landed.
     */
    async load(uid: string, o: { recover?: boolean } = {}) {
      let wrote = false;
      for (;;) {
        const v = version;
        const ops = await store.all(uid);
        const fixed = ops.map((op): Op =>
          o.recover && op.status === 'sending'
            ? { ...op, status: 'pending', tries: op.tries + 1 }
            : op,
        );
        const changed = fixed.filter((op, i) => op !== ops[i]);
        await Promise.all(changed.map((op) => store.put(op)));
        wrote ||= changed.length > 0;
        // A change was shown while this read was out (an enqueue, say): read again so the
        // older read can't hide it.
        if (v !== version) continue;
        show(uid, fixed);
        if (wrote) tell(uid);
        return;
      }
    },
    async update(id: string, patch: Patch) {
      const op = find(id);
      if (op) await save({ ...op, ...patch });
    },
    async remove(id: string) {
      const op = find(id);
      if (op) {
        await del(op.uid, [op]);
        hide(op.uid, [op]);
      }
    },
    /** Take back a change not yet being sent. */
    cancel(id: string): boolean {
      const op = find(id);
      if (op && dropping.has(id)) return true;
      if (!op || op.status === 'sending') return false;
      drop(op.uid, [op]);
      return true;
    },
    /** Drop a change and every later one that needs a row it makes. Returns the ids dropped. */
    discard(id: string): string[] {
      const op = find(id);
      if (!op) return [];
      const ops = withDependents(snaps.get(op.uid) ?? [], op);
      drop(op.uid, ops);
      return ops.map((o) => o.id);
    },
    /** Op `opId` landed on `rowId`: later waiting edits of that row now start from its version. */
    async rebase(rowId: string, landed: { opId: string; updatedAt: string }) {
      versions.set(`${landed.opId} ${rowId}`, landed.updatedAt);
      const from = find(landed.opId);
      if (!from) return;
      const later = (snaps.get(from.uid) ?? []).filter(
        (o) =>
          bySeq(o, from) > 0 &&
          (o.status === 'pending' || o.status === 'blocked') &&
          o.rows[0] === rowId &&
          o.base !== null &&
          (typeof o.base === 'string' || o.base.after === landed.opId),
      );
      for (const o of later) await save({ ...o, base: landed.updatedAt });
    },
    /** The version op `opId` left row `rowId` at, if it landed from this tab. */
    landedAt: (opId: string, rowId: string) => versions.get(`${opId} ${rowId}`),
    /** Back online: this user's waiting ops may go now, without waiting out their backoff. */
    async wake(uid: string) {
      for (const op of snaps.get(uid) ?? [])
        if (op.status === 'pending' && op.nextAt) await save({ ...op, nextAt: undefined });
    },
    blob: (opId: string) => store.getBlob(opId),
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
  };
}

export type Queue = ReturnType<typeof createQueue>;

/** `op` and every later op in `ops` that needs a row it (or one of those) makes: what Discard drops. */
export function withDependents(ops: readonly Op[], op: Op): Op[] {
  const made = new Set(op.creates);
  const gone = [op];
  for (const o of ops)
    if (bySeq(o, op) > 0 && o.needs.some((n) => made.has(n))) {
      gone.push(o);
      for (const c of o.creates) made.add(c);
    }
  return gone;
}
