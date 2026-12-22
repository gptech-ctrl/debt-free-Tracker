import { describe, expect, it } from 'vitest';
import { createQueue } from './queue';
import { bySeq, memoryStore, type Op, type OpStore } from './store';

const label = { area: 'spend' as const, title: 'Tea' };
const op = (o: { rows?: string[]; creates?: string[]; needs?: string[] } = {}) => ({
  kind: 'spend.add',
  payload: { amount: 10 },
  rows: o.rows ?? ['r1'],
  creates: o.creates,
  needs: o.needs,
  label,
});

/** Lets a delete from the store finish. */
const tick = () => new Promise((r) => setTimeout(r, 5));

describe('queue', () => {
  it('enqueue survives a reload', async () => {
    const x = memoryStore();
    const added = await createQueue(x).enqueue('a', op());
    const q = createQueue(x);
    await q.load('a');
    expect(q.list('a')).toEqual([expect.objectContaining({ id: added.id, status: 'pending' })]);
  });

  it('a hold is kept with the op as the time it may be sent', async () => {
    const x = memoryStore();
    const now = Date.now();
    await createQueue(x).enqueue('a', { ...op(), holdMs: 5000 });
    const q = createQueue(x);
    await q.load('a');
    expect(q.list('a')[0]!.notBefore).toBeGreaterThanOrEqual(now + 5000);
    expect(q.list('a')[0]!.notBefore).toBeLessThanOrEqual(Date.now() + 5000);
  });

  it('two ops with the same seq stay in bySeq order when one changes', async () => {
    const x = memoryStore();
    const q = createQueue(x);
    const a = await q.enqueue('a', op());
    await x.put({ ...a, id: 'zz' }); // another tab picked the same seq
    await q.load('a');
    const ids = () => q.list('a').map((o) => o.id);
    expect(ids()).toEqual([a.id, 'zz'].sort());
    await q.update(a.id, { status: 'sending' });
    await q.update('zz', { status: 'sending' });
    expect(q.list('a')).toEqual([...q.list('a')].sort(bySeq));
    await q.update([a.id, 'zz'].sort()[0]!, { status: 'pending' });
    expect(q.list('a')).toEqual([...q.list('a')].sort(bySeq));
  });

  it('keeps each user’s queue apart', async () => {
    const x = memoryStore();
    const q = createQueue(x);
    await q.enqueue('a', op());
    await q.enqueue('b', op());
    await q.load('a');
    expect(q.list('a')).toHaveLength(1);
    expect(q.list('a')[0]?.uid).toBe('a');
  });

  it('two queues on one store don’t lose ops', async () => {
    const x = memoryStore();
    const t1 = createQueue(x);
    const t2 = createQueue(x);
    await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 ? t1 : t2).enqueue('a', op())));
    const q = createQueue(x);
    await q.load('a');
    expect(q.list('a')).toHaveLength(20);
    // Two tabs may pick the same seq; the id breaks the tie, so the order is still total.
    expect(q.list('a')).toEqual([...q.list('a')].sort(bySeq));
  });

  it('a sending op found at load is pending again', async () => {
    const x = memoryStore();
    const t1 = createQueue(x);
    const a = await t1.enqueue('a', op());
    await t1.update(a.id, { status: 'sending' });
    const q = createQueue(x);
    await q.load('a');
    expect(q.list('a')[0]?.status).toBe('sending'); // maybe another tab is sending it
    await q.load('a', { recover: true });
    expect(q.list('a')[0]?.status).toBe('pending');
    expect(q.list('a')[0]?.tries).toBe(1); // it may have landed: the next send is a retry
  });

  it('the store keeps two ops with the same seq', async () => {
    const x = memoryStore();
    const a = await createQueue(x).enqueue('a', op());
    await x.put({ ...a, id: 'other' });
    expect(await x.all('a')).toHaveLength(2);
  });

  it('a failed write leaves the list as it was', async () => {
    const x = memoryStore();
    const q = createQueue({
      ...x,
      put: (o: Op) => (o.status === 'sending' ? Promise.reject(new Error('full')) : x.put(o)),
    });
    const a = await q.enqueue('a', op());
    await expect(q.update(a.id, { status: 'sending' })).rejects.toThrow('full');
    expect(q.list('a')[0]?.status).toBe('pending');
  });

  it('a slow refresh from another tab can’t bring back a cancelled op', async () => {
    const x = memoryStore();
    const gate: { held?: Promise<void>; open?: () => void } = {};
    let reads = 0;
    const slow: OpStore = {
      ...x,
      async all(uid) {
        const ops = await x.all(uid);
        reads++;
        await gate.held;
        return ops;
      },
    };
    const q = createQueue(slow);
    const a = await q.enqueue('a', op());
    await q.load('a');
    gate.held = new Promise((r) => (gate.open = r));
    const other = new BroadcastChannel('dft-sync');
    other.postMessage({ uid: 'a' });
    other.close();
    while (reads < 2) await new Promise((r) => setTimeout(r, 1));
    expect(q.cancel(a.id)).toBe(true);
    gate.open?.();
    await new Promise((r) => setTimeout(r, 5));
    expect(q.list('a')).toEqual([]);
  });

  it('cancel refuses a sending op', async () => {
    const q = createQueue(memoryStore());
    const a = await q.enqueue('a', op());
    await q.update(a.id, { status: 'sending' });
    expect(q.cancel(a.id)).toBe(false);
    expect(q.list('a')).toHaveLength(1);
    const b = await q.enqueue('a', op());
    expect(q.cancel(b.id)).toBe(true);
    await tick();
    expect(q.list('a').map((o) => o.id)).toEqual([a.id]);
  });

  it('discard cascades', async () => {
    const x = memoryStore();
    const q = createQueue(x);
    const a = await q.enqueue('a', op({ creates: ['g1'] }));
    const b = await q.enqueue('a', op({ needs: ['g1'] }));
    const c = await q.enqueue('a', op());
    await q.enqueue('a', op({ creates: ['g1'] }));
    expect(q.discard(a.id)).toEqual([a.id, b.id]);
    await tick();
    expect(q.list('a').map((o) => o.id)).toContain(c.id);
    expect(q.list('a')).toHaveLength(2);
  });

  it('discard and cancel take the op off the phone before hiding it', async () => {
    const x = memoryStore();
    const gate: { held?: Promise<void>; open?: () => void } = {};
    gate.held = new Promise((r) => (gate.open = r));
    const q = createQueue({
      ...x,
      del: async (id, uid) => {
        await gate.held;
        return x.del(id, uid);
      },
    });
    const a = await q.enqueue('a', op({ creates: ['g1'] }));
    const b = await q.enqueue('a', op({ needs: ['g1'] }));
    const c = await q.enqueue('a', op());
    expect(q.discard(a.id)).toEqual([a.id, b.id]);
    expect(q.cancel(c.id)).toBe(true);
    // Still kept, so still shown; never written again or sent meanwhile.
    expect(q.list('a')).toHaveLength(3);
    await q.update(c.id, { status: 'sending' });
    expect(q.list('a').find((o) => o.id === c.id)?.status).toBe('pending');
    gate.open?.();
    await tick();
    expect(q.list('a')).toEqual([]);
    const reopened = createQueue(x);
    await reopened.load('a');
    expect(reopened.list('a')).toEqual([]);
  });

  it('a discard the phone could not delete stays shown', async () => {
    const x = memoryStore();
    const q = createQueue({ ...x, del: () => Promise.reject(new Error('io')) });
    const a = await q.enqueue('a', op());
    q.discard(a.id);
    await tick();
    expect(q.list('a').map((o) => o.id)).toEqual([a.id]);
  });

  it('removes an op’s file with it', async () => {
    const x = memoryStore();
    const q = createQueue(x);
    const a = await q.enqueue('a', { ...op(), blob: new Blob(['x']) });
    expect(a.hasBlob).toBe(true);
    expect(await q.blob(a.id)).toBeInstanceOf(Blob);
    await q.remove(a.id);
    expect(await x.getBlob(a.id)).toBeUndefined();
  });

  it('rebase fills {after}', async () => {
    const x = memoryStore();
    const q = createQueue(x);
    const a = await q.enqueue('a', { ...op({ rows: ['x'] }), base: 'T0' });
    const b = await q.enqueue('a', { ...op({ rows: ['x'] }), base: { after: a.id } });
    const c = await q.enqueue('a', { ...op({ rows: ['x'] }), base: 'T0' });
    const d = await q.enqueue('a', { ...op({ rows: ['y'] }), base: 'T0' });
    await q.rebase('x', { opId: a.id, updatedAt: 'T1' });
    const base = (id: string) => q.list('a').find((o) => o.id === id)?.base;
    expect(base(b.id)).toBe('T1');
    expect(base(c.id)).toBe('T1');
    expect(base(d.id)).toBe('T0');
    expect(base(a.id)).toBe('T0');
    const r = createQueue(x);
    await r.load('a');
    expect(r.list('a').find((o) => o.id === b.id)?.base).toBe('T1');
  });

  it("rebase leaves an op whose base is another row's: the base is its first row's", async () => {
    const q = createQueue(memoryStore());
    const bill = await q.enqueue('a', { ...op({ rows: ['bill'] }), base: 'B0' });
    // A payment edit: written row first, its bill listed too (for the bill's waiting tag).
    const pay = await q.enqueue('a', { ...op({ rows: ['pay', 'bill'] }), base: 'P0' });
    await q.rebase('bill', { opId: bill.id, updatedAt: 'B1' });
    expect(q.list('a').find((o) => o.id === pay.id)?.base).toBe('P0');
    await q.rebase('pay', { opId: bill.id, updatedAt: 'P1' });
    expect(q.list('a').find((o) => o.id === pay.id)?.base).toBe('P1');
    // An {after} is filled from the first row's landed version only.
    const later = await q.enqueue('a', {
      ...op({ rows: ['pay2', 'bill'] }),
      base: { after: bill.id },
    });
    expect(later.base).toEqual({ after: bill.id });
  });

  it('an {after} made once its op has landed takes the version it landed with', async () => {
    const q = createQueue(memoryStore());
    const a = await q.enqueue('a', { ...op({ rows: ['x'] }), base: null });
    await q.rebase('x', { opId: a.id, updatedAt: 'T1' }); // landed, still kept for the refetch
    expect(q.landedAt(a.id, 'x')).toBe('T1');
    const b = await q.enqueue('a', { ...op({ rows: ['x'] }), base: { after: a.id } });
    expect(b.base).toBe('T1');
    await q.remove(a.id);
    expect(q.landedAt(a.id, 'x')).toBe('T1');
    const c = await q.enqueue('a', { ...op({ rows: ['x'] }), base: { after: a.id } });
    expect(c.base).toBe('T1');
    expect(q.landedAt(a.id, 'y')).toBeUndefined();
  });

  it('a load that read the store before an enqueue finished still shows the new op', async () => {
    const x = memoryStore();
    const gate: { held?: Promise<void>; open?: () => void } = {};
    let reads = 0;
    const slow: OpStore = {
      ...x,
      async all(uid) {
        const ops = await x.all(uid);
        reads++;
        await gate.held;
        return ops;
      },
    };
    const q = createQueue(slow);
    gate.held = new Promise((r) => (gate.open = r));
    const loading = q.load('a');
    while (reads < 1) await new Promise((r) => setTimeout(r, 1));
    const a = await q.enqueue('a', op());
    gate.open?.();
    await loading;
    expect(q.list('a').map((o) => o.id)).toEqual([a.id]);
  });
});
