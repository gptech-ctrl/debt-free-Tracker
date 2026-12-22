import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueue, type Queue } from './queue';
import { createRunner, type RunnerDeps } from './runner';
import { memoryStore, type Op, type OpStore } from './store';

const label = { area: 'spend' as const, title: 'Tea' };
const n = (op: Op) => (op.payload as { n: number }).n;

/** Queue `count` ops for user `a` (payload n = 1..count) and fake every runner dependency. */
async function setup(count: number, o: Partial<RunnerDeps> = {}, store: OpStore = memoryStore()) {
  const queue = createQueue(store);
  for (let i = 1; i <= count; i++)
    await queue.enqueue('a', { kind: 'k', payload: { n: i }, rows: [`r${i}`], label });
  await queue.load('a');
  const clock = { t: 1_000_000 };
  const sent: number[] = [];
  const sleeps: number[] = [];
  const deps: RunnerDeps = {
    queue,
    uid: () => 'a',
    isCurrent: () => true,
    send: async (op) => {
      sent.push(n(op));
      return {};
    },
    classify: () => 'retry',
    refreshSession: async () => 'ok',
    onLanded: async () => {},
    onRefused: () => {},
    lock: async (_name, f) => f(),
    now: () => clock.t,
    sleep: (ms) => {
      sleeps.push(ms);
      return new Promise(() => {}); // the test moves the clock and kicks by hand
    },
    ...o,
  };
  return { queue, deps, sent, sleeps, clock, runner: createRunner(deps) };
}
const ns = (q: Queue) => q.list('a').map(n);

describe('runner', () => {
  it('sends in order, one at a time', async () => {
    let now = 0;
    let max = 0;
    const s = await setup(3, {
      send: async (op) => {
        max = Math.max(max, ++now);
        await Promise.resolve();
        s.sent.push(n(op));
        now--;
        return {};
      },
    });
    expect(await s.runner.kick()).toEqual({ sent: 3 });
    expect(s.sent).toEqual([1, 2, 3]);
    expect(max).toBe(1);
    expect(s.queue.list('a')).toEqual([]);
  });

  it('stops the pass on a network error and backs off 2,4,8…60 s', async () => {
    const s = await setup(2, {
      send: async (op) => {
        s.sent.push(n(op));
        throw new TypeError('Failed to fetch');
      },
    });
    const nextAts: number[] = [];
    for (let i = 0; i < 7; i++) {
      await s.runner.kick();
      const head = s.queue.list('a')[0]!;
      expect(head.status).toBe('pending');
      nextAts.push(head.nextAt! - s.clock.t);
      // Kicking before the wait is over sends nothing.
      await s.runner.kick();
      s.clock.t = head.nextAt!;
    }
    expect(nextAts).toEqual([2000, 4000, 8000, 16000, 32000, 60000, 60000]);
    expect(s.sleeps).toEqual(nextAts);
    expect(s.sent).toEqual([1, 1, 1, 1, 1, 1, 1]);
  });

  it('never sends another user’s op', async () => {
    let current = true;
    const s = await setup(2, {
      isCurrent: (uid) => uid === 'a' && current,
      onLanded: async () => void (current = false),
    });
    expect(await s.runner.kick()).toEqual({ sent: 1 });
    expect(s.sent).toEqual([1]);
    expect(s.queue.list('a')).toEqual([expect.objectContaining({ status: 'pending' })]);
  });

  it('session: refresh once then retry', async () => {
    let calls = 0;
    const s = await setup(1, {
      send: async (op) => {
        if (calls++ === 0) throw new Error('jwt expired');
        s.sent.push(n(op));
        return {};
      },
      classify: () => 'session',
    });
    expect(await s.runner.kick()).toEqual({ sent: 1 });
    expect(s.sent).toEqual([1]);
  });

  it('session: no resend if another user signed in during the refresh', async () => {
    let current = true;
    const s = await setup(1, {
      isCurrent: () => current,
      send: async () => {
        throw new Error('jwt expired');
      },
      classify: () => 'session',
      refreshSession: async () => ((current = false), 'ok'),
    });
    const send = s.deps.send;
    let sends = 0;
    s.deps.send = (...a) => (sends++, send(...a));
    await s.runner.kick();
    expect(sends).toBe(1);
    expect(s.queue.list('a')).toEqual([expect.objectContaining({ status: 'pending' })]);
  });

  it('an op cancelled while it is being marked sending is not sent', async () => {
    const x = memoryStore();
    let release = () => {};
    const store: OpStore = {
      ...x,
      put: (op) =>
        op.status === 'sending'
          ? new Promise<void>((r) => (release = () => void x.put(op).then(r)))
          : x.put(op),
    };
    const s = await setup(1, {}, store);
    const pass = s.runner.kick();
    await new Promise((r) => setTimeout(r, 0));
    expect(s.queue.cancel(s.queue.list('a')[0]!.id)).toBe(true);
    release();
    expect(await pass).toEqual({ sent: 0 });
    expect(s.sent).toEqual([]);
    expect(await x.all('a')).toEqual([]);
  });

  it('sends both ops that share a seq', async () => {
    const store = memoryStore();
    const s = await setup(1, {}, store);
    const [a] = s.queue.list('a');
    await store.put({ ...a!, id: 'zz', payload: { n: 2 } });
    expect(await s.runner.kick()).toEqual({ sent: 2 });
    expect(s.sent).toEqual([1, 2]);
  });

  it('session: a refused refresh stops the loop and keeps the op', async () => {
    let refreshes = 0;
    const s = await setup(2, {
      send: async () => {
        throw new Error('jwt expired');
      },
      classify: () => 'session',
      refreshSession: async () => (refreshes++, 'ended'),
    });
    expect(await s.runner.kick()).toEqual({ sent: 0 });
    expect(refreshes).toBe(1);
    expect(s.queue.list('a').map((o) => o.status)).toEqual(['pending', 'pending']);
  });

  it('conflict marks the op and moves on', async () => {
    const s = await setup(2, {
      send: async (op) => {
        if (n(op) === 1) throw new Error('PT409');
        s.sent.push(n(op));
        return {};
      },
      classify: () => 'changed',
    });
    expect(await s.runner.kick()).toEqual({ sent: 1 });
    expect(s.sent).toEqual([2]);
    expect(s.queue.list('a')).toEqual([
      expect.objectContaining({ status: 'conflict', reason: 'changed' }),
    ]);
    // A later pass skips it.
    expect(await s.runner.kick()).toEqual({ sent: 0 });
  });

  it('a refusal marks the op refused', async () => {
    const s = await setup(1, {
      send: async () => {
        throw new Error('23514');
      },
      classify: () => 'refused',
    });
    await s.runner.kick();
    expect(s.queue.list('a')).toEqual([
      expect.objectContaining({ status: 'refused', reason: 'refused' }),
    ]);
  });

  it('a refusal keeps the message key the screen shows', async () => {
    const s = await setup(1, {
      send: async () => {
        throw new Error('tab_closed');
      },
      classify: () => ({ reason: 'refused', errorKey: 'tab_closed_err' }),
    });
    await s.runner.kick();
    expect(s.queue.list('a')).toEqual([
      expect.objectContaining({ status: 'refused', reason: 'refused', errorKey: 'tab_closed_err' }),
    ]);
  });

  it('a refused or clashing op is reported once its status is stored', async () => {
    const seen: string[] = [];
    const s = await setup(2, {
      send: async () => {
        throw new Error('nope');
      },
      classify: (_e, op) => (n(op) === 1 ? 'refused' : 'changed'),
    });
    s.deps.onRefused = (op) =>
      void seen.push(`${n(op)}:${s.queue.list('a').find((o) => o.id === op.id)?.status}`);
    await createRunner(s.deps).kick();
    expect(seen).toEqual(['1:refused', '2:conflict']);
  });

  it('back online: a waiting op goes at once, not after its backoff', async () => {
    let fail = true;
    const s = await setup(1, {
      send: async () => {
        if (fail) throw new Error('offline');
        return {};
      },
    });
    await s.runner.kick();
    expect(s.queue.list('a')[0]!.nextAt).toBeGreaterThan(s.clock.t);
    fail = false;
    expect(await s.runner.kick()).toEqual({ sent: 0 }); // still backing off
    await s.queue.wake('a');
    expect(s.queue.list('a')[0]!.nextAt).toBeUndefined();
    expect(await s.runner.kick()).toEqual({ sent: 1 });
  });

  it('blocked when a needed create is stuck', async () => {
    const s = await setup(0, {
      send: async (op) => {
        if (n(op) === 1) throw new Error('PT409');
        s.sent.push(n(op));
        return {};
      },
      classify: () => 'changed',
    });
    const a = await s.queue.enqueue('a', {
      kind: 'k',
      payload: { n: 1 },
      rows: ['g1'],
      creates: ['g1'],
      label,
    });
    await s.queue.enqueue('a', {
      kind: 'k',
      payload: { n: 2 },
      rows: ['e1'],
      needs: ['g1'],
      label,
    });
    await s.queue.enqueue('a', { kind: 'k', payload: { n: 3 }, rows: ['x'], label });
    await s.runner.kick();
    expect(s.sent).toEqual([3]);
    expect(s.queue.list('a').map((o) => o.status)).toEqual(['conflict', 'blocked']);
    expect(s.queue.discard(a.id)).toHaveLength(2);
    await new Promise((r) => setTimeout(r, 5)); // off the phone, then off the list
    expect(s.queue.list('a')).toEqual([]);
  });

  it('a blocked op is sent once its create lands', async () => {
    const s = await setup(0);
    const a = await s.queue.enqueue('a', {
      kind: 'k',
      payload: { n: 1 },
      rows: ['g1'],
      creates: ['g1'],
      label,
    });
    await s.queue.enqueue('a', {
      kind: 'k',
      payload: { n: 2 },
      rows: ['e1'],
      needs: ['g1'],
      label,
    });
    await s.queue.update(a.id, { status: 'conflict', reason: 'changed' });
    await s.runner.kick();
    expect(s.queue.list('a').map((o) => o.status)).toEqual(['conflict', 'blocked']);
    await s.queue.update(a.id, { status: 'pending', base: null }); // Keep mine
    expect(await s.runner.kick()).toEqual({ sent: 2 });
    expect(s.sent).toEqual([1, 2]);
  });

  it('only one runner sends when the lock is held', async () => {
    const store = memoryStore();
    const held = new Set<string>();
    const lock: RunnerDeps['lock'] = async (name, f) => {
      if (held.has(name)) return undefined; // like navigator.locks ifAvailable
      held.add(name);
      try {
        return await f();
      } finally {
        held.delete(name);
      }
    };
    const sent: number[] = [];
    const send: RunnerDeps['send'] = async (op) => {
      await new Promise((r) => setTimeout(r, 1));
      sent.push(n(op));
      return {};
    };
    const t1 = await setup(3, { lock, send }, store);
    const t2 = await setup(0, { lock, send }, store);
    await t2.queue.load('a');
    await Promise.all([t1.runner.kick(), t2.runner.kick()]);
    await t2.runner.kick(); // a later pass in the other tab re-reads the store first
    expect(sent).toEqual([1, 2, 3]);
  });

  it('a sending op left by a closed app is sent again', async () => {
    const s = await setup(1);
    await s.queue.update(s.queue.list('a')[0]!.id, { status: 'sending' });
    expect(await s.runner.kick()).toEqual({ sent: 1 });
  });

  it('landed op is removed only after onLanded resolves, and rebase gets versions', async () => {
    let release = () => {};
    let seen: Op[] = [];
    const s = await setup(0, {
      send: async () => ({ versions: { x: 'T1' } }),
      onLanded: () =>
        new Promise<void>((r) => {
          seen = s.queue.list('a');
          release = r;
        }),
    });
    const a = await s.queue.enqueue('a', { kind: 'k', payload: { n: 1 }, rows: ['x'], label });
    const b = await s.queue.enqueue('a', {
      kind: 'k',
      payload: { n: 2 },
      rows: ['x'],
      base: { after: a.id },
      label,
    });
    const pass = s.runner.kick();
    await new Promise((r) => setTimeout(r, 0));
    expect(seen.map((o) => o.id)).toEqual([a.id, b.id]);
    expect(seen[1]?.base).toBe('T1');
    expect(ns(s.queue)).toEqual([1, 2]);
    s.runner.stop();
    release();
    await pass;
    expect(s.queue.list('a').map((o) => o.id)).toEqual([b.id]);
  });
});

describe('runner: a held op (notBefore)', () => {
  beforeEach(() => void vi.useFakeTimers({ now: 1_000_000 }));
  afterEach(() => void vi.useRealTimers());
  /** Real clock and timers (faked by vitest), so the runner wakes itself when a hold ends. */
  const timed = (store?: OpStore) =>
    setup(
      0,
      {
        now: () => Date.now(),
        sleep: (ms) => new Promise<void>((ok) => setTimeout(ok, ms)),
      },
      store,
    );

  it('is not sent before its time, and is sent when the hold ends without another kick', async () => {
    const s = await timed();
    await s.queue.enqueue('a', { kind: 'k', payload: { n: 1 }, rows: ['p1'], label, holdMs: 5000 });
    expect(await s.runner.kick()).toEqual({ sent: 0 });
    expect(s.sent).toEqual([]);
    expect(vi.getTimerCount()).toBe(1); // one wake-up, no polling
    await vi.advanceTimersByTimeAsync(4999);
    expect(s.sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(s.sent).toEqual([1]);
    expect(s.queue.list('a')).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('holds back what depends on it, but not an independent op', async () => {
    const s = await timed();
    await s.queue.enqueue('a', {
      kind: 'k',
      payload: { n: 1 },
      rows: ['p1', 'd1'],
      creates: ['g1'],
      holdMs: 5000,
      label,
    });
    await s.queue.enqueue('a', {
      kind: 'k',
      payload: { n: 2 },
      rows: ['e1'],
      needs: ['g1'],
      label,
    });
    await s.queue.enqueue('a', { kind: 'k', payload: { n: 3 }, rows: ['d1'], label }); // same row
    await s.queue.enqueue('a', { kind: 'k', payload: { n: 4 }, rows: ['x'], label });
    expect(await s.runner.kick()).toEqual({ sent: 1 });
    expect(s.sent).toEqual([4]);
    expect(s.queue.list('a').map((o) => [n(o), o.status])).toEqual([
      [1, 'pending'],
      [2, 'pending'],
      [3, 'pending'],
    ]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(s.sent).toEqual([4, 1, 2, 3]);
  });

  it('cancelled during the hold, it is never sent', async () => {
    const s = await timed();
    const op = await s.queue.enqueue('a', {
      kind: 'k',
      payload: { n: 1 },
      rows: ['p1'],
      holdMs: 5000,
      label,
    });
    await s.runner.kick();
    await vi.advanceTimersByTimeAsync(2000);
    expect(s.queue.cancel(op.id)).toBe(true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(s.sent).toEqual([]);
    expect(s.queue.list('a')).toEqual([]);
  });

  it('two holds: each is sent when its own hold ends, with one wake-up at a time', async () => {
    const s = await timed();
    await s.queue.enqueue('a', { kind: 'k', payload: { n: 1 }, rows: ['p1'], label, holdMs: 5000 });
    await vi.advanceTimersByTimeAsync(2000);
    await s.queue.enqueue('a', { kind: 'k', payload: { n: 2 }, rows: ['p2'], label, holdMs: 5000 });
    expect(await s.runner.kick()).toEqual({ sent: 0 });
    expect(vi.getTimerCount()).toBe(1); // only the earlier wake-up
    await vi.advanceTimersByTimeAsync(3000);
    expect(s.sent).toEqual([1]);
    await vi.advanceTimersByTimeAsync(1999);
    expect(s.sent).toEqual([1]);
    await vi.advanceTimersByTimeAsync(1);
    expect(s.sent).toEqual([1, 2]);
    expect(s.queue.list('a')).toEqual([]);
  });

  it('stopped before the hold ends, it is not sent when the wake-up comes', async () => {
    const s = await timed();
    await s.queue.enqueue('a', { kind: 'k', payload: { n: 1 }, rows: ['p1'], label, holdMs: 5000 });
    await s.runner.kick();
    s.runner.stop();
    await vi.advanceTimersByTimeAsync(6000);
    expect(s.sent).toEqual([]);
    expect(s.queue.list('a').map((o) => o.status)).toEqual(['pending']);
  });

  it('kept when the app closes during the hold, and sent at the next start once it is over', async () => {
    const store = memoryStore();
    await createQueue(store).enqueue('a', {
      kind: 'k',
      payload: { n: 1 },
      rows: ['p1'],
      holdMs: 5000,
      label,
    });
    vi.setSystemTime(1_000_000 + 6000); // the app was closed meanwhile
    const s = await timed(store);
    expect(await s.runner.kick()).toEqual({ sent: 1 });
    expect(s.sent).toEqual([1]);
  });
});

describe('runner: an {after} base still unresolved at send time', () => {
  /** An op on row x whose base waits on op `after`, written as a missed rebase would leave it. */
  async function withAfter(after: string, o: Partial<RunnerDeps> = {}) {
    const store = memoryStore();
    const s = await setup(0, o, store);
    const b = await s.queue.enqueue('a', { kind: 'k', payload: { n: 2 }, rows: ['x'], label });
    await store.put({ ...b, base: { after } });
    await s.queue.load('a');
    return { ...s, store, b };
  }

  it('takes the version the earlier op landed at', async () => {
    const bases: unknown[] = [];
    const s = await withAfter('A0', {
      send: async (op) => (bases.push(op.base), {}),
    });
    await s.queue.rebase('x', { opId: 'A0', updatedAt: 'T1' }); // landed, but b was missed
    expect(await s.runner.kick()).toEqual({ sent: 1 });
    expect(bases).toEqual(['T1']);
  });

  it('never goes out with no base: a gone, unlanded maker makes it a clash', async () => {
    const refused: string[] = [];
    let sends = 0;
    const s = await withAfter('A0', {
      send: async () => (sends++, {}),
      onRefused: (op) => refused.push(op.id),
    });
    expect(await s.runner.kick()).toEqual({ sent: 0 });
    expect(sends).toBe(0);
    expect(s.queue.list('a')).toEqual([
      expect.objectContaining({ status: 'conflict', reason: 'changed' }),
    ]);
    expect(refused).toEqual([s.b.id]);
  });

  it('waits on a maker still in the queue: blocked behind a stuck one, held behind a held one', async () => {
    let sends = 0;
    const store = memoryStore();
    const s = await setup(0, { send: async () => (sends++, {}) }, store);
    const a = await s.queue.enqueue('a', { kind: 'k', payload: { n: 1 }, rows: ['y'], label });
    const b = await s.queue.enqueue('a', { kind: 'k', payload: { n: 2 }, rows: ['x'], label });
    await store.put({ ...b, base: { after: a.id } });
    await store.put({ ...a, status: 'conflict', reason: 'changed' });
    await s.queue.load('a');
    await s.runner.kick();
    expect(sends).toBe(0);
    expect(s.queue.list('a').map((o) => o.status)).toEqual(['conflict', 'blocked']);
    await store.put({ ...a, status: 'pending', notBefore: s.clock.t + 5000 });
    await s.queue.load('a');
    await s.runner.kick();
    expect(sends).toBe(0);
    expect(s.queue.list('a').map((o) => o.status)).toEqual(['pending', 'blocked']);
  });
});
