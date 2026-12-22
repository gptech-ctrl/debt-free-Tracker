import { describe, expect, it } from 'vitest';
import { memoryStore } from './store';

describe('receipts kept on this phone', () => {
  it('are per user, and are forgotten one by one or all at once for that user only', async () => {
    const s = memoryStore();
    const f = new Blob(['x']);
    await s.putSeen('a', 'p1/r1.png', f);
    await s.putSeen('a', 'p1/r2.png', f);
    await s.putSeen('b', 'p1/r1.png', f);
    expect(await s.getSeen('a', 'p1/r1.png')).toBe(f);
    // Signing user b out leaves user a's copies alone.
    await s.delSeen('b');
    expect(await s.getSeen('b', 'p1/r1.png')).toBeUndefined();
    expect(await s.getSeen('a', 'p1/r1.png')).toBe(f);
    await s.delSeen('a', 'p1/r1.png');
    expect(await s.getSeen('a', 'p1/r1.png')).toBeUndefined();
    expect(await s.getSeen('a', 'p1/r2.png')).toBe(f);
    await s.delSeen('a');
    expect(await s.getSeen('a', 'p1/r2.png')).toBeUndefined();
  });
});
