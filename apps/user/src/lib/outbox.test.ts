import { describe, expect, it } from 'vitest';
import { createOutbox } from './outbox';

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
const offline = () => Object.assign(new TypeError('Failed to fetch'));

describe('outbox', () => {
  it('keeps each user’s queue apart', () => {
    const ob = createOutbox(memory());
    ob.add('a', spend('1'));
    ob.add('b', spend('2'));
    expect(ob.list('a').map((x) => x.id)).toEqual(['1']);
    expect(ob.list('b').map((x) => x.id)).toEqual(['2']);
  });

  it('sends in order and removes what was sent', async () => {
    const ob = createOutbox(memory());
    ob.add('a', spend('1'));
    ob.add('a', spend('2'));
    const sent: string[] = [];
    const r = await ob.flush('a', async (x) => void sent.push(x.id));
    expect(sent).toEqual(['1', '2']);
    expect(r).toEqual({ sent: 2, left: 0 });
    expect(ob.list('a')).toEqual([]);
  });

  it('stops at a network error and keeps the rest for later', async () => {
    const ob = createOutbox(memory());
    ob.add('a', spend('1'));
    ob.add('a', spend('2'));
    let n = 0;
    const r = await ob.flush('a', async () => {
      if (n++ === 1) throw offline();
    });
    expect(r).toEqual({ sent: 1, left: 1 });
    expect(ob.list('a').map((x) => x.id)).toEqual(['2']);
    expect(ob.list('a')[0]!.failed).toBeUndefined();
  });

  it('marks one the server refuses, says why, and goes on with the others', async () => {
    const ob = createOutbox(memory());
    ob.add('a', spend('1'));
    ob.add('a', spend('2'));
    const r = await ob.flush('a', async (x) => {
      if (x.id === '1') throw { code: '23503', message: 'violates foreign key' };
    });
    expect(r).toEqual({ sent: 1, left: 1 });
    expect(ob.list('a')).toMatchObject([{ id: '1', failed: 'err_server' }]);
  });

  it('keeps the event on a queued spend', () => {
    const store = memory();
    createOutbox(store).add('a', { ...spend('1'), eventId: 'e1' });
    expect(createOutbox(store).list('a')).toMatchObject([{ id: '1', eventId: 'e1' }]);
  });

  it('tells listeners when the queue changes', () => {
    const ob = createOutbox(memory());
    let calls = 0;
    const off = ob.subscribe(() => calls++);
    ob.add('a', spend('1'));
    ob.remove('a', '1');
    off();
    ob.add('a', spend('2'));
    expect(calls).toBe(2);
  });

  it('stops sending when the signed-in user is no longer the queue’s owner', async () => {
    const ob = createOutbox(memory());
    ob.add('a', spend('1'));
    ob.add('a', spend('2'));
    let current = true;
    const sent: string[] = [];
    await ob.flush(
      'a',
      async (x) => {
        sent.push(x.id);
        current = false; // user a signed out while the first one was sending
      },
      () => current,
    );
    expect(sent).toEqual(['1']);
    expect(ob.list('a').map((x) => x.id)).toEqual(['2']);
  });

  it('a server hiccup or ended session leaves the item waiting, not failed', async () => {
    const ob = createOutbox(memory());
    ob.add('a', spend('1'));
    for (const e of [
      Object.assign(new Error('boom'), { status: 500 }),
      Object.assign(new Error('JWT expired'), { code: 'PGRST301', status: 401 }),
    ]) {
      await ob.flush('a', async () => {
        throw e;
      });
      expect(ob.list('a')[0]?.failed).toBeUndefined();
    }
  });

  it('two tabs share one queue: sending in one keeps what the other added', async () => {
    const store = memory();
    const tab1 = createOutbox(store);
    const tab2 = createOutbox(store);
    tab1.add('a', spend('x'));
    expect(tab2.list('a').map((q) => q.id)).toEqual(['x']);
    tab2.add('a', spend('y'));
    await tab1.flush('a', async () => undefined);
    expect(tab2.list('a')).toEqual([]);
    tab2.add('a', spend('z'));
    tab1.remove('a', 'nothing');
    expect(tab2.list('a').map((q) => q.id)).toEqual(['z']);
  });

  it('the list is the same object until it changes (for React)', () => {
    const ob = createOutbox(memory());
    ob.add('a', spend('1'));
    expect(ob.list('a')).toBe(ob.list('a'));
  });
});
