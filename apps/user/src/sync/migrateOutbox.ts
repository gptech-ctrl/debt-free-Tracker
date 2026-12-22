import type { SpendInput } from '@dft/api';
import type { Queue } from './queue';

type Kept = SpendInput & { id: string; failed?: string };

/**
 * Moves the spends the old outbox kept in local storage (`dft.outbox.<uid>`) into the queue, in
 * order, once. One the server had refused stays refused, with its message. Returns how many moved.
 */
export async function migrateOutbox(storage: Storage, queue: Queue, uid: string): Promise<number> {
  const key = `dft.outbox.${uid}`;
  const raw = storage.getItem(key);
  if (raw === null) return 0;
  let kept: Kept[] = [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) kept = parsed as Kept[];
  } catch {
    kept = [];
  }
  await queue.load(uid);
  const queued = new Set(queue.list(uid).flatMap((o) => o.rows));
  let moved = 0;
  for (const { failed, ...spend } of kept) {
    if (queued.has(spend.id)) continue; // moved by an earlier run that stopped halfway
    const op = await queue.enqueue(uid, {
      kind: 'spend.add',
      payload: { spend },
      rows: [spend.id],
      label: { area: 'spend', title: spend.note || spend.category, amount: spend.amount },
    });
    if (failed)
      await queue.update(op.id, { status: 'refused', reason: 'refused', errorKey: failed });
    moved++;
  }
  storage.removeItem(key);
  return moved;
}
