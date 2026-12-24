import { describe, expect, it } from 'vitest';
import { balances, isBusinessKind } from '../src';

const a = (id: string, opening: number) => ({ id, opening, opened_on: '2026-01-10' });
const m = (account_id: string, amount: number, moved_on = '2026-01-10') => ({
  account_id,
  amount,
  moved_on,
});

describe('balances', () => {
  it('adds movements to the opening balance, in paise', () => {
    expect(balances([a('s', 0.1), a('c', 5)], [m('s', 0.2), m('c', -7)])).toEqual({
      s: 0.3,
      c: -2,
    });
  });
  it('leaves out what moved before the account opened, and unknown accounts', () => {
    expect(balances([a('s', 10)], [m('s', 5, '2026-01-09'), m('x', 1)])).toEqual({ s: 10 });
  });
  it('knows business kinds', () => {
    expect(['savings', 'current', 'partner'].map(isBusinessKind)).toEqual([false, true, true]);
  });
});
