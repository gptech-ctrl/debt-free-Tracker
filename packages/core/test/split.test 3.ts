import { describe, expect, it } from 'vitest';
import { expenseShares, groupBalances, simplifyDebts, validateSplit } from '../src';

const ids = ['a', 'b', 'c'];

describe('split shares', () => {
  it('equal: last member takes the remainder', () => {
    const s = expenseShares(
      { amount: 100, split: { mode: 'equal', parts: { a: 1, b: 1, c: 1 } } },
      ids,
    );
    expect(s).toEqual({ a: 33.33, b: 33.33, c: 33.34 });
  });
  it('skips weight 0 and non-members', () => {
    const s = expenseShares(
      { amount: 90, split: { mode: 'equal', parts: { a: 1, b: 0, c: 1, z: 1 } } },
      ids,
    );
    expect(s).toEqual({ a: 45, c: 45 });
  });
  it('percent and exact', () => {
    expect(
      expenseShares({ amount: 200, split: { mode: 'percent', parts: { a: 25, b: 75 } } }, ids),
    ).toEqual({ a: 50, b: 150 });
    expect(
      expenseShares({ amount: 200, split: { mode: 'exact', parts: { a: 120, b: 80 } } }, ids),
    ).toEqual({ a: 120, b: 80 });
  });
  it('validates totals', () => {
    expect(
      validateSplit({ amount: 200, split: { mode: 'percent', parts: { a: 25, b: 70 } } }, ids),
    ).toEqual({ ok: false, reason: 'percent_total' });
    expect(
      validateSplit({ amount: 200, split: { mode: 'exact', parts: { a: 120, b: 79.6 } } }, ids).ok,
    ).toBe(true);
    expect(
      validateSplit({ amount: 200, split: { mode: 'exact', parts: { a: 120, b: 79 } } }, ids),
    ).toEqual({ ok: false, reason: 'exact_total' });
    expect(validateSplit({ amount: 200, split: { mode: 'equal', parts: {} } }, ids)).toEqual({
      ok: false,
      reason: 'no_members',
    });
  });
});

describe('simplify', () => {
  it('Munnar sample needs 3 payments that settle everyone', () => {
    const b = { you: -2000, rahul: -1800, anu: 5800, joseph: -2000 };
    const t = simplifyDebts(b);
    expect(t).toHaveLength(3);
    expect(t.every((x) => x.to === 'anu')).toBe(true);
    expect(t.reduce((s, x) => s + x.amount, 0)).toBe(5800);
  });
  it('applying the transfers settles the group', () => {
    const g = {
      members: ids.map((id) => ({ id })),
      expenses: [
        {
          id: '1',
          amount: 999,
          paidBy: 'a',
          split: { mode: 'equal' as const, parts: { a: 1, b: 1, c: 1 } },
        },
      ],
      settlements: [] as { id: string; from: string; to: string; amount: number }[],
    };
    for (const [i, t] of simplifyDebts(groupBalances(g)).entries())
      g.settlements.push({ id: String(i), ...t });
    expect(Object.values(groupBalances(g)).every((v) => Math.abs(v) < 0.5)).toBe(true);
  });
});
