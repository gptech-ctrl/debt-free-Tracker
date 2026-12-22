import { describe, expect, it } from 'vitest';
import { billEditPlan } from './billEdit';

const bill = (amount: number, pays: number[]) => ({
  amount,
  paid: pays.reduce((s, x) => s + x, 0),
  pays: pays.map((x, i) => ({ id: `p${i + 1}`, amount: x })),
});

describe('billEditPlan', () => {
  it('Not paid yet: refused while something is paid, else no payment', () => {
    expect(billEditPlan(bill(1000, [500]), 'none', 1000, NaN)).toEqual({
      error: { field: 'paid', key: 'bl_err_none_paid', x: 500 },
      pay: null,
    });
    expect(billEditPlan(bill(1000, []), 'none', 1000, NaN)).toEqual({ pay: null });
  });

  it('Part paid with one payment or none: that payment becomes the amount paid', () => {
    expect(billEditPlan(bill(1000, [500]), 'part', 1000, 300)).toEqual({
      pay: { id: 'p1', amount: 300 },
    });
    expect(billEditPlan(bill(1000, []), 'part', 1000, 300)).toEqual({ pay: { amount: 300 } });
  });

  it('Part paid needs 0 < amount paid < bill', () => {
    expect(billEditPlan(bill(1000, [500]), 'part', 1000, 1000).error).toEqual({
      field: 'part',
      key: 'bl_err_part',
    });
    expect(billEditPlan(bill(1000, [500]), 'part', 1000, NaN).error).toEqual({
      field: 'part',
      key: 'bz_err_amount',
    });
    expect(billEditPlan(bill(1000, []), 'part', 1000, 0).error?.key).toBe('bz_err_amount');
  });

  it('Part paid with several payments keeps them; refused once they cover the bill', () => {
    expect(billEditPlan(bill(1000, [300, 300]), 'part', 1000, NaN)).toEqual({ pay: null });
    expect(billEditPlan(bill(1000, [600, 400]), 'part', 1000, NaN)).toEqual({
      error: { field: 'paid', key: 'bl_err_part_full', x: 1000 },
      pay: null,
    });
  });

  it('Paid in full: none → one payment of the bill; one → that payment becomes the bill', () => {
    expect(billEditPlan(bill(1000, []), 'full', 1000, NaN)).toEqual({ pay: { amount: 1000 } });
    expect(billEditPlan(bill(1000, [1000]), 'full', 800, NaN)).toEqual({
      pay: { id: 'p1', amount: 800 },
    });
    expect(billEditPlan(bill(1000, [400]), 'full', 1200, NaN)).toEqual({
      pay: { id: 'p1', amount: 1200 },
    });
  });

  it('Paid in full with several payments saves the rest as a new payment (Q3)', () => {
    expect(billEditPlan(bill(1000, [300, 300]), 'full', 1000, NaN)).toEqual({
      pay: { amount: 400 },
    });
    expect(billEditPlan(bill(1000, [0.1, 0.2]), 'full', 1000, NaN)).toEqual({
      pay: { amount: 999.7 },
    });
    // Already fully paid: nothing to add.
    expect(billEditPlan(bill(1000, [600, 400]), 'full', 1000, NaN)).toEqual({ pay: null });
  });

  it('a bill amount below what its payments add up to (they do not move) is refused', () => {
    for (const pick of ['full', 'part', 'none'] as const)
      expect(billEditPlan(bill(1000, [300, 300]), pick, 500, NaN)).toEqual({
        error: { field: 'amount', key: 'bl_below_paid_x', x: 600 },
        pay: null,
      });
  });
});
