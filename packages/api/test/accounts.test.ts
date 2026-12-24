import { describe, expect, it } from 'vitest';
import { fetchAccounts } from '../src/accounts';
import type { DftClient } from '../src/client';

/** A server that holds `rows` of everything but answers at most 1,000 at a time. */
function server(rows: number): DftClient {
  const query = (n: number) => {
    let range: [number, number] = [0, 999];
    const q = {
      select: () => q,
      order: () => q,
      is: () => q,
      range: (a: number, b: number) => ((range = [a, b]), q),
      then: (done: (r: unknown) => unknown) => {
        const [a, b] = range;
        const size = Math.max(0, Math.min(n, b + 1, a + 1000) - a);
        return done({ data: Array.from({ length: size }, (_, i) => ({ i: a + i })), error: null });
      },
    };
    return q;
  };
  return {
    from: (t: string) => query(t === 'accounts' ? 1 : rows),
    rpc: () => query(rows),
  } as unknown as DftClient;
}

describe('fetchAccounts', () => {
  it('reads past the 1,000-row limit', async () => {
    const d = await fetchAccounts(server(2500));
    expect([d.moves, d.links, d.movements, d.incomes].map((x) => x.length)).toEqual([
      2500, 2500, 2500, 2500,
    ]);
  });
});
