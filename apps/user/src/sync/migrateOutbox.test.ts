import { describe, expect, it } from 'vitest';
import { createQueue } from './queue';
import { memoryStore } from './store';
import { migrateOutbox } from './migrateOutbox';

function memory(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}
const spend = (id: string, amount = 100) => ({
  id,
  amount,
  jar: 'wants' as const,
  category: 'tea',
  spentOn: '2026-12-17',
});

describe('migrateOutbox', () => {
  it('turns queued spends into spend.add ops, in order, keeping every field', async () => {
    const storage = memory();
    storage.setItem(
      'dft.outbox.a',
      JSON.stringify([{ ...spend('1', 120), eventId: 'e1' }, spend('2', 80)]),
    );
    const queue = createQueue(memoryStore());
    expect(await migrateOutbox(storage, queue, 'a')).toBe(2);
    const ops = queue.list('a');
    expect(ops.map((o) => o.kind)).toEqual(['spend.add', 'spend.add']);
    expect(ops.map((o) => o.payload)).toEqual([
      { spend: { ...spend('1', 120), eventId: 'e1' } },
      { spend: spend('2', 80) },
    ]);
    expect(ops[0]).toMatchObject({
      rows: ['1'],
      status: 'pending',
      label: { area: 'spend', title: 'tea', amount: 120 },
    });
  });

  it('a failed one becomes refused, with its message', async () => {
    const storage = memory();
    storage.setItem('dft.outbox.a', JSON.stringify([{ ...spend('1'), failed: 'err_server' }]));
    const queue = createQueue(memoryStore());
    await migrateOutbox(storage, queue, 'a');
    const [op] = queue.list('a');
    expect(op).toMatchObject({ status: 'refused', reason: 'refused', errorKey: 'err_server' });
    expect(op!.payload).toEqual({ spend: spend('1') });
  });

  it('removes the old key, and a second run does nothing', async () => {
    const storage = memory();
    storage.setItem('dft.outbox.a', JSON.stringify([spend('1')]));
    const store = memoryStore();
    const queue = createQueue(store);
    await migrateOutbox(storage, queue, 'a');
    expect(storage.getItem('dft.outbox.a')).toBeNull();
    expect(await migrateOutbox(storage, queue, 'a')).toBe(0);
    expect(await store.all('a')).toHaveLength(1);
  });

  it('a spend already in the queue (an earlier run stopped halfway) is not queued twice', async () => {
    const storage = memory();
    const store = memoryStore();
    await createQueue(store).enqueue('a', {
      kind: 'spend.add',
      payload: { spend: spend('1') },
      rows: ['1'],
      label: { area: 'spend', title: 'tea' },
    });
    storage.setItem('dft.outbox.a', JSON.stringify([spend('1'), spend('2')]));
    const queue = createQueue(store); // a new start: nothing loaded yet
    expect(await migrateOutbox(storage, queue, 'a')).toBe(1);
    expect(
      queue
        .list('a')
        .flatMap((o) => o.rows)
        .sort(),
    ).toEqual(['1', '2']);
  });

  it('keeps each user’s queue apart', async () => {
    const storage = memory();
    storage.setItem('dft.outbox.a', JSON.stringify([spend('1')]));
    storage.setItem('dft.outbox.b', JSON.stringify([spend('2')]));
    const queue = createQueue(memoryStore());
    await migrateOutbox(storage, queue, 'a');
    expect(queue.list('a').map((o) => o.rows)).toEqual([['1']]);
    expect(queue.list('b')).toEqual([]);
    expect(storage.getItem('dft.outbox.b')).not.toBeNull();
  });

  it('nothing kept, or unreadable: nothing to do', async () => {
    const storage = memory();
    const queue = createQueue(memoryStore());
    expect(await migrateOutbox(storage, queue, 'a')).toBe(0);
    storage.setItem('dft.outbox.a', '{oops');
    expect(await migrateOutbox(storage, queue, 'a')).toBe(0);
    expect(storage.getItem('dft.outbox.a')).toBeNull();
  });
});
