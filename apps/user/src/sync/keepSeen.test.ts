import { describe, expect, it } from 'vitest';
import { keepSeen } from './keepSeen';
import { memoryStore } from './store';

const b = new Blob(['x']);

describe('keepSeen', () => {
  it('keeps the receipt for the user still signed in', async () => {
    const store = memoryStore();
    expect(await keepSeen(store, () => 'a', 'a', 'p/r.jpg', b)).toBe(true);
    expect(await store.getSeen('a', 'p/r.jpg')).toBe(b);
  });

  it('a sign-out while it is written leaves nothing of that user behind', async () => {
    const x = memoryStore();
    let now: string | undefined = 'a';
    const store = {
      ...x,
      putSeen: async (...a: Parameters<typeof x.putSeen>) => {
        await x.putSeen(...a);
        now = undefined; // signed out (and the user's receipts cleared) during the write
      },
    };
    expect(await keepSeen(store, () => now, 'a', 'p/r.jpg', b)).toBe(false);
    expect(await x.getSeen('a', 'p/r.jpg')).toBeUndefined();
  });

  it('nothing is written for a user no longer signed in', async () => {
    const store = memoryStore();
    expect(await keepSeen(store, () => 'b', 'a', 'p/r.jpg', b)).toBe(false);
    expect(await store.getSeen('a', 'p/r.jpg')).toBeUndefined();
  });
});
