import { describe, expect, it } from 'vitest';
import type { AccountData } from '@dft/api';
import { balances } from '@dft/core';
import type { Op } from '../store';
import { applyAccountOp } from './accounts';

let seq = 0;
const op = (kind: string, payload: unknown) =>
  ({ id: `o${++seq}`, uid: 'u', seq, kind, payload, createdAt: '2026-02-01T00:00:00Z' }) as Op;
const empty: AccountData = {
  accounts: [],
  moves: [],
  links: [],
  movements: [],
  incomes: [],
  assets: [],
};
const draft = (name: string, opening: number) => ({
  name,
  kind: 'savings' as const,
  project_id: null,
  opening,
  opened_on: '2026-01-01',
  is_default: true,
  closed: false,
});

describe('accounts overlay', () => {
  const ops = [
    op('account.save', { id: 'a', draft: draft('A', 100) }),
    op('account.save', { id: 'b', draft: draft('B', 0) }),
    op('move.save', {
      id: 'm',
      draft: {
        from_id: 'a',
        to_id: 'b',
        amount: 30,
        moved_on: '2026-02-01',
        kind: 'transfer',
        note: null,
      },
    }),
  ];
  const apply = (d: AccountData) => ops.reduce(applyAccountOp, d);

  it('shows waiting accounts and both sides of a transfer, applied twice too', () => {
    const d = apply(apply(empty));
    expect(balances(d.accounts, d.movements)).toEqual({ a: 70, b: 30 });
    expect(d.accounts.map((x) => x.is_default)).toEqual([false, true]);
  });
  it('a deleted account takes its links, and leaves the other side of its transfers', () => {
    const linked = applyAccountOp(
      apply(empty),
      op('link.set', { source: 'expenses', sourceId: 'e', accountId: 'a' }),
    );
    expect(linked.links).toHaveLength(1);
    const d = applyAccountOp(linked, op('account.delete', { id: 'a' }));
    expect([d.accounts.length, d.moves.length, d.links.length]).toEqual([1, 1, 0]);
    expect([d.moves[0]!.from_id, d.moves[0]!.to_id]).toContain(null);
  });
});
