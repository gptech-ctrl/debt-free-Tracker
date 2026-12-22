import type { Queue } from './queue';
import { bySeq, type Op, type Reason } from './store';

export type SendResult = { versions?: Record<string, string> };
/** Why an op can't land, with the message key the screens show for it. */
export type Refusal = { reason: Reason; errorKey?: string };

export interface RunnerDeps {
  queue: Queue;
  /** The signed-in user, if any. */
  uid: () => string | undefined;
  /** Whether `uid` is still the signed-in user (checked before every send). */
  isCurrent: (uid: string) => boolean;
  send: (op: Op, blob?: Blob) => Promise<SendResult>;
  classify: (e: unknown, op: Op) => 'retry' | 'session' | Reason | Refusal;
  refreshSession: () => Promise<'ok' | 'network' | 'ended'>;
  onLanded: (op: Op, r: SendResult) => Promise<void>;
  /** `op` couldn't land; its conflict or refused status is stored. */
  onRefused: (op: Op) => void;
  /** Run `f` only if this tab can hold lock `name`; otherwise resolve undefined. */
  lock: <T>(name: string, f: () => Promise<T>) => Promise<T | undefined>;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
}

/** Wait before retry number `tries`: 2, 4, 8 … 60 s. */
const backoff = (tries: number) => Math.min(2000 * 2 ** (tries - 1), 60_000);

/** Sends the signed-in user's ops one at a time, in order. */
export function createRunner(deps: RunnerDeps) {
  const { queue } = deps;
  let stopped = false;
  let running: Promise<{ sent: number }> | undefined;
  let wakeAt: number | undefined; // when a held op's wait ends and the runner kicks itself

  /** Kick again at `t`, after any pass running then: it may have gone past the op. */
  function wakeBy(t: number) {
    if (wakeAt !== undefined && wakeAt <= t) return;
    wakeAt = t;
    void deps.sleep(t - deps.now()).then(async () => {
      if (wakeAt === t) wakeAt = undefined;
      await running?.catch(() => {});
      if (!stopped) void kick();
    });
  }

  /** The server's answer, or why it didn't land: retry later, stop the pass, or a reason. */
  async function attempt(op: Op): Promise<{ landed: SendResult } | 'retry' | 'stop' | Refusal> {
    const blob = op.hasBlob ? await queue.blob(op.id) : undefined;
    for (let refreshed = false; ; refreshed = true) {
      if (!deps.isCurrent(op.uid)) return 'stop'; // another user may have signed in meanwhile
      try {
        return { landed: await deps.send(op, blob) };
      } catch (e) {
        const c = deps.classify(e, op);
        if (c === 'retry') return c;
        if (c !== 'session') return typeof c === 'string' ? { reason: c } : c;
        if (refreshed) return 'stop';
        const s = await deps.refreshSession();
        if (s !== 'ok') return s === 'network' ? 'retry' : 'stop';
      }
    }
  }

  async function pass(uid: string) {
    await queue.load(uid, { recover: true }); // another tab may have sent some; one left `sending` goes again
    let sent = 0;
    let prev: Op | undefined;
    const stuck = new Set<string>(); // ids that stuck ops were to create
    const held = new Set<string>(); // rows that held ops write or make: later ops on them wait too
    const refuse = async (op: Op, r: Refusal) => {
      await queue.update(op.id, {
        status: r.reason === 'refused' ? 'refused' : 'conflict',
        reason: r.reason,
        ...(r.errorKey ? { errorKey: r.errorKey } : {}),
      });
      deps.onRefused(op);
      for (const id of op.creates) stuck.add(id);
    };
    while (!stopped) {
      let op = queue.list(uid).find((o) => !prev || bySeq(o, prev) > 0);
      if (!op) break;
      prev = op;
      const isStuck = op.status === 'conflict' || op.status === 'refused';
      if (isStuck || op.needs.some((id) => stuck.has(id))) {
        for (const id of op.creates) stuck.add(id);
        if (!isStuck && op.status !== 'blocked') await queue.update(op.id, { status: 'blocked' });
        continue;
      }
      // When this op's hold ends, if it is still being held (the clock is read once).
      const holdEnds = op.notBefore && op.notBefore > deps.now() ? op.notBefore : undefined;
      if (
        holdEnds !== undefined ||
        op.needs.some((id) => held.has(id)) ||
        op.rows.some((id) => held.has(id))
      ) {
        for (const id of [...op.rows, ...op.creates]) held.add(id);
        if (holdEnds !== undefined) wakeBy(holdEnds);
        continue;
      }
      // A shared edit never goes out without a real base. `{after}` its maker's version, which a
      // missed rebase (a race, another tab) may not have filled in yet.
      if (op.base && typeof op.base !== 'string') {
        const after = op.base.after;
        const at = queue.landedAt(after, op.rows[0] ?? '');
        const maker = queue.list(uid).find((o) => o.id === after);
        if (at) {
          await queue.update(op.id, { base: at });
          op = { ...op, base: at };
        } else if (!maker) {
          // Landed elsewhere (or gone) with no version known here: a clash the user can Keep mine.
          await refuse(op, { reason: 'changed' });
          continue;
        } else if (['conflict', 'refused', 'blocked'].includes(maker.status)) {
          for (const id of op.creates) stuck.add(id);
          if (op.status !== 'blocked') await queue.update(op.id, { status: 'blocked' });
          continue;
        } else {
          for (const id of [...op.rows, ...op.creates]) held.add(id);
          continue;
        }
      }
      if (!deps.isCurrent(op.uid)) break;
      if (op.nextAt && op.nextAt > deps.now()) break;
      await queue.update(op.id, { status: 'sending' });
      // Cancelled meanwhile (gone, or being deleted and so never marked sending).
      if (queue.list(uid).find((o) => o.id === op.id)?.status !== 'sending') continue;
      const r = await attempt(op);
      if (r === 'retry') {
        const tries = op.tries + 1;
        const wait = backoff(tries);
        await queue.update(op.id, { status: 'pending', tries, nextAt: deps.now() + wait });
        void deps.sleep(wait).then(() => {
          if (!stopped) void kick();
        });
        break;
      }
      if (r === 'stop') {
        await queue.update(op.id, { status: 'pending' });
        break;
      }
      if ('reason' in r) {
        await refuse(op, r);
        continue;
      }
      for (const [row, updatedAt] of Object.entries(r.landed.versions ?? {}))
        await queue.rebase(row, { opId: op.id, updatedAt });
      // Kept until the screens show the server's copy; it has landed either way.
      await deps.onLanded(op, r.landed).catch(() => {});
      await queue.remove(op.id);
      sent++;
    }
    return { sent };
  }

  /** Start a pass for the signed-in user, or join the one running. */
  function kick(): Promise<{ sent: number }> {
    const uid = deps.uid();
    if (stopped || !uid) return Promise.resolve({ sent: 0 });
    running ??= deps
      .lock(`dft-sync-${uid}`, () => pass(uid))
      .then((r) => r ?? { sent: 0 })
      .finally(() => (running = undefined));
    return running;
  }

  return {
    kick,
    stop() {
      stopped = true;
    },
  };
}
