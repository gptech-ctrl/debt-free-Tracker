import { createStore, del, delMany, get, getMany, keys, set } from 'idb-keyval';

export type OpStatus = 'pending' | 'sending' | 'conflict' | 'refused' | 'blocked';
/** Why an op couldn't land: a clash on a shared item, or the server refusing it. */
export type Reason = 'changed' | 'deleted' | 'closed' | 'locked' | 'removed' | 'refused';
/** The row's `updated_at` when the edit began; `{ after: opId }` while that op's create is queued. */
export type Base = string | { after: string } | null;

export interface OpLabel {
  area:
    | 'spend'
    | 'tab'
    | 'event'
    | 'debt'
    | 'savings'
    | 'split'
    | 'biz'
    | 'settings'
    | 'accounts'
    | 'garage';
  title: string;
  amount?: number;
}

/** One queued change, waiting to be sent for user `uid`. */
export interface Op {
  id: string;
  uid: string;
  seq: number;
  kind: string;
  payload: unknown;
  base: Base;
  /** Ids of the rows it writes; `base` is the first one's version. */
  rows: string[];
  /** Ids of rows it makes, and of rows made by earlier ops that it depends on. */
  creates: string[];
  needs: string[];
  label: OpLabel;
  createdAt: string;
  status: OpStatus;
  reason?: Reason;
  errorKey?: string;
  tries: number;
  nextAt?: number;
  /** Not sent before this time (epoch ms), so Undo can still take it back. */
  notBefore?: number;
  hasBlob?: boolean;
}

export interface OpStore {
  /** This user's ops, oldest first. */
  all(uid: string): Promise<Op[]>;
  put(op: Op): Promise<void>;
  del(id: string, uid: string): Promise<void>;
  putBlob(opId: string, b: Blob): Promise<void>;
  getBlob(opId: string): Promise<Blob | undefined>;
  delBlob(opId: string): Promise<void>;
  /** A receipt user `uid` has opened, kept so it opens offline later. */
  putSeen(uid: string, path: string, b: Blob): Promise<void>;
  getSeen(uid: string, path: string): Promise<Blob | undefined>;
  /** Forget one kept receipt, or with no path every receipt kept for `uid`. */
  delSeen(uid: string, path?: string): Promise<void>;
}

// One record per op, so two tabs adding at once can't overwrite each other's (the id keeps two
// ops with the same seq apart).
const opKey = (op: Pick<Op, 'uid' | 'seq' | 'id'>) =>
  `op.${op.uid}.${String(op.seq).padStart(12, '0')}.${op.id}`;
const blobKey = (opId: string) => `blob.${opId}`;
const seenKey = (uid: string, path = '') => `seen.${uid}.${path}`;
/** Queue order: by seq, then id. */
export const bySeq = (a: Op, b: Op) => a.seq - b.seq || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Ops kept in IndexedDB (database `dft-sync`), so they survive closing the app. */
export function idbStore(): OpStore {
  const db = createStore('dft-sync', 'kv');
  const mine = async (uid: string) =>
    (await keys<string>(db)).filter((k) => k.startsWith(`op.${uid}.`));
  return {
    all: async (uid) =>
      (await getMany<Op>(await mine(uid), db)).filter((op): op is Op => !!op).sort(bySeq),
    put: (op) => set(opKey(op), op, db),
    async del(id, uid) {
      const k = (await mine(uid)).find((k) => k.endsWith(`.${id}`));
      if (k) await del(k, db);
    },
    putBlob: (opId, b) => set(blobKey(opId), b, db),
    getBlob: (opId) => get<Blob>(blobKey(opId), db),
    delBlob: (opId) => del(blobKey(opId), db),
    putSeen: (uid, path, b) => set(seenKey(uid, path), b, db),
    getSeen: (uid, path) => get<Blob>(seenKey(uid, path), db),
    async delSeen(uid, path) {
      if (path) return del(seenKey(uid, path), db);
      const all = (await keys<string>(db)).filter((k) => k.startsWith(seenKey(uid)));
      await delMany(all, db);
    },
  };
}

/** Ops kept only until the app closes (no IndexedDB, and tests). */
export function memoryStore(): OpStore {
  const ops = new Map<string, Op>();
  const blobs = new Map<string, Blob>();
  return {
    all: async (uid) =>
      [...ops.values()]
        .filter((op) => op.uid === uid)
        .map((op) => structuredClone(op))
        .sort(bySeq),
    put: async (op) => void ops.set(opKey(op), structuredClone(op)),
    async del(id, uid) {
      for (const [k, op] of ops) if (op.id === id && op.uid === uid) ops.delete(k);
    },
    putBlob: async (opId, b) => void blobs.set(opId, b),
    getBlob: async (opId) => blobs.get(opId),
    delBlob: async (opId) => void blobs.delete(opId),
    putSeen: async (uid, path, b) => void blobs.set(seenKey(uid, path), b),
    getSeen: async (uid, path) => blobs.get(seenKey(uid, path)),
    async delSeen(uid, path) {
      for (const k of [...blobs.keys()])
        if (path ? k === seenKey(uid, path) : k.startsWith(seenKey(uid))) blobs.delete(k);
    },
  };
}
