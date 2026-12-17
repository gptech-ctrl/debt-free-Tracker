import { describe, expect, it } from 'vitest';
import { demoUsers } from '../src/demo';

describe('demoUsers', () => {
  const today = new Date(2026, 11, 7);
  const a = demoUsers(today);
  it('makes the same 12 people every time', () => {
    expect(a).toHaveLength(12);
    expect(demoUsers(today)).toEqual(a);
    expect(a[0]!.fullName).toBe('Anjali Menon');
    expect(a[0]!.email).toBe('anjali.menon@example.com');
  });
  it('gives valid Indian mobiles and incomes', () => {
    for (const u of a) {
      expect(u.phone).toMatch(/^[6-9]\d{9}$/);
      expect(u.annualIncome % 12).toBe(0);
    }
  });
  it('keeps loans and cards within sensible bounds', () => {
    const debts = a.flatMap((u) => u.debts);
    expect(debts.length).toBeGreaterThan(10);
    for (const d of debts) expect(Number(d.balance)).toBeGreaterThan(0);
    for (const d of debts.filter((x) => x.type === 'card'))
      expect(Number(d.balance)).toBeLessThanOrEqual(Number(d.credit_limit));
  });
});
