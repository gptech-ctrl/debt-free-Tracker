import { describe, expect, it } from 'vitest';
import { amort, emi, emiSchedule, prepayment } from '../src';

describe('loans', () => {
  it('EMI with zero rate is P ÷ n, and 0 with no tenure', () => {
    expect(emi(12000, 0, 12)).toBe(1000);
    expect(emi(12000, 0.01, 0)).toBe(0);
  });
  it('amortises to the tenure when paying the EMI', () => {
    const E = emi(100000, 0.01, 12);
    const a = amort(100000, 0.01, E);
    expect(a.months).toBe(12);
    expect(Math.round(a.interest)).toBe(Math.round(E * 12 - 100000));
  });
  it('never finishes when the EMI is below the interest', () => {
    expect(amort(100000, 0.02, 1500)).toEqual({ months: Infinity, interest: Infinity });
  });
  it('builds a schedule that ends at zero', () => {
    const rows = emiSchedule(100000, 0.01, 12);
    expect(rows).toHaveLength(12);
    expect(rows.at(-1)!.balance).toBeLessThan(0.01);
  });
  it('prepayment shortens the tenure or lowers the EMI', () => {
    const E = emi(500000, 0.0075, 60);
    const t = prepayment(500000, 0.0075, E, 100000, 'tenure');
    expect(t.monthsSaved).toBeGreaterThan(0);
    expect(t.interestSaved).toBeGreaterThan(0);
    const e = prepayment(500000, 0.0075, E, 100000, 'emi');
    expect(e.newEmi).toBeLessThan(E);
    expect(prepayment(100000, 0.02, 1000, 0, 'tenure').never).toBe(true);
  });
});
