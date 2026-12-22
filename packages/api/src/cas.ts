/**
 * Shared rows (Split, Business) are written only if nobody changed them since the phone last
 * saw them: compare-and-set on `updated_at` (spec 2026-12-24 D4).
 */
import { isDuplicateId, withStatus, type DftClient } from './client';

/** Why a queued change couldn't land as it was. */
export type SyncReason = 'changed' | 'deleted' | 'closed' | 'locked' | 'removed' | 'refused';

/** A shared write that clashed: someone else changed or deleted it, or we lost access. */
export class SyncConflict extends Error {
  readonly reason: SyncReason;
  constructor(reason: SyncReason) {
    super(reason);
    this.name = 'SyncConflict';
    this.reason = reason;
  }
}

/** The group or project a shared row belongs to. */
export interface Parent {
  table: string;
  id: string;
}

// The client's table types can't follow a table name chosen at run time.
type Loose = {
  from(t: string): {
    select(c: string): Q;
    insert(r: object): Q;
    update(r: object): Q;
    delete(): Q;
  };
};
type Q = {
  eq(k: string, v: unknown): Q;
  select(c: string): Q;
  single(): Q;
  maybeSingle(): Q;
} & PromiseLike<{ data: unknown; error: unknown; status?: number }>;
const loose = (c: DftClient) => c as unknown as Loose;
/** bpt_business is keyed by its project. */
const keyOf = (table: string) => (table === 'bpt_business' ? 'project_id' : 'id');

async function read(c: DftClient, table: string, id: string) {
  const r = await loose(c).from(table).select('*').eq(keyOf(table), id).maybeSingle();
  if (r.error) throw withStatus(r);
  return r.data as Record<string, unknown> | null;
}

/** Same value as stored: numbers by value, json whatever its key order, '' and null alike. */
function same(a: unknown, b: unknown): boolean {
  if (a == null || a === '') return b == null || b === '';
  if (b == null || b === '') return false;
  if (typeof a === 'number' || typeof b === 'number') return Number(a) === Number(b);
  if (typeof a === 'object' && a && typeof b === 'object' && b) {
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    return (
      ka.length === kb.length &&
      ka.every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
    );
  }
  return a === b;
}

async function missed(
  c: DftClient,
  table: string,
  id: string,
  sent: object,
  parent?: Parent,
): Promise<{
  why: 'echo' | 'changed' | 'deleted' | 'removed';
  row: Record<string, unknown> | null;
}> {
  const row = await read(c, table, id);
  if (row) {
    const echo = Object.entries(sent).every(([k, v]) => same(v, row[k]));
    return { why: echo ? 'echo' : 'changed', row };
  }
  if (parent && !(await read(c, parent.table, parent.id))) return { why: 'removed', row };
  return { why: 'deleted', row };
}

/**
 * Why a write found no row to change. `echo`: the row holds exactly what we sent (our earlier
 * send landed, its answer was lost); `changed`: it differs; `deleted`: it's gone but its group
 * or project is visible; `removed`: the group or project isn't visible to us any more.
 */
export async function whyMissed(
  client: DftClient,
  table: string,
  id: string,
  sent: object,
  parent?: Parent,
): Promise<'echo' | 'changed' | 'deleted' | 'removed'> {
  return (await missed(client, table, id, sent, parent)).why;
}

/** Update row `id` only if it is still at version `base` (null: no check). Answers the new version. */
export async function casUpdate(
  client: DftClient,
  table: string,
  id: string,
  base: string | null,
  patch: object,
  parent?: Parent,
): Promise<string> {
  let q = loose(client).from(table).update(patch).eq(keyOf(table), id);
  if (base) q = q.eq('updated_at', base);
  const r = await q.select('updated_at');
  if (r.error) throw withStatus(r);
  const hit = (r.data as { updated_at: string }[] | null)?.[0];
  if (hit) return hit.updated_at;
  const m = await missed(client, table, id, patch, parent);
  if (m.why === 'echo') return String(m.row!.updated_at);
  // No check and still not written: row security let us see it but not change it.
  throw new SyncConflict(m.why === 'changed' && !base ? 'refused' : m.why);
}

/**
 * After a save was refused as changed: the row's version if it holds exactly what we `sent`
 * (our own earlier send landed and its answer was lost), else a SyncConflict saying why not.
 */
export async function echoVersion(
  client: DftClient,
  table: string,
  id: string,
  sent: object,
  parent?: Parent,
): Promise<string> {
  const m = await missed(client, table, id, sent, parent);
  if (m.why === 'echo') return String(m.row!.updated_at);
  throw new SyncConflict(m.why);
}

/** Delete row `id` only if it is still at version `base`. Already gone counts as done. */
export async function casDelete(
  client: DftClient,
  table: string,
  id: string,
  base: string | null,
  parent?: Parent,
): Promise<void> {
  let q = loose(client).from(table).delete().eq(keyOf(table), id);
  if (base) q = q.eq('updated_at', base);
  const r = await q.select('updated_at');
  if (r.error) throw withStatus(r);
  if ((r.data as unknown[] | null)?.length) return;
  const m = await missed(client, table, id, {}, parent);
  if (m.why === 'deleted') return;
  if (m.why === 'removed') throw new SyncConflict('removed');
  throw new SyncConflict(base ? 'changed' : 'refused');
}

/** Insert a shared row with its own id (a repeat lands once); answers its version. */
export async function insertShared(
  client: DftClient,
  table: string,
  row: { id: string } & Record<string, unknown>,
): Promise<string> {
  const r = await loose(client).from(table).insert(row).select('updated_at').single();
  if (!r.error) return (r.data as { updated_at: string }).updated_at;
  if (!isDuplicateId(r.error)) throw withStatus(r);
  // Ours if it holds what we sent (an earlier send landed); otherwise someone else's row.
  const m = await missed(client, table, row.id, row);
  if (m.why === 'echo') return String(m.row!.updated_at);
  if (!m.row) throw withStatus(r);
  throw new SyncConflict('changed');
}

/**
 * Whether the child rows of `id` (in `table`, linked by `fk`) hold what we sent: each sent row,
 * compared on `cols`, is there. `all`: and no other row is, except those `extra` allows.
 * `absent`: ids that must not be there.
 */
export async function sameKids(
  client: DftClient,
  table: string,
  fk: string,
  id: string,
  rows: readonly object[],
  cols: readonly string[],
  o: {
    all?: boolean;
    extra?: (r: Record<string, unknown>) => boolean;
    absent?: readonly string[];
  } = {},
): Promise<boolean> {
  const r = await loose(client).from(table).select('*').eq(fk, id);
  if (r.error) throw withStatus(r);
  const left = [...((r.data as Record<string, unknown>[] | null) ?? [])];
  for (const want of rows) {
    const i = left.findIndex((got) =>
      cols.every((k) => same((want as Record<string, unknown>)[k], got[k])),
    );
    if (i < 0) return false;
    left.splice(i, 1);
  }
  if (o.absent?.some((x) => left.some((got) => got.id === x))) return false;
  return !o.all || left.every((got) => o.extra?.(got) ?? false);
}
