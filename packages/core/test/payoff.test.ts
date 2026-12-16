import { describe, expect, it } from 'vitest';
import {
  type Debt,
  baseMinimum,
  comparePlan,
  debtFreeMonth,
  lumpMonth,
  simulatePayoff,
} from '../src';

const today = new Date(2026, 11, 7);
const debts: Debt[] = [
  { id: 'l', type: 'loan', name: 'Car', balance: 300000, rate: 9, emi: 10000, dueDay: 5 },
  {
    id: 'k',
    type: 'card',
    name: 'Card',
    balance: 40000,
    rate: 42,
    minDue: 2000,
    limit: 100000,
    dueDay: 12,
  },
  { id: 'p', type: 'paylater', name: 'Amazon', balance: 3000, dueDate: '2027-02-10' },
  { id: 'x', type: 'lent', name: 'Ravi', balance: 10000 },
];

describe('payoff simulation', () => {
  it('lump-sum months and base minimums', () => {
    expect(lumpMonth(debts[2]!, today)).toBe(2);
    expect(lumpMonth({ id: 'g', type: 'gold', name: 'g', balance: 1 }, today)).toBe(12);
    expect(lumpMonth({ id: 'b', type: 'borrowed', name: 'b', balance: 1 }, today)).toBe(12);
    expect(lumpMonth({ id: 'p', type: 'paylater', name: 'p', balance: 1 }, today)).toBe(0);
    expect(lumpMonth(debts[0]!, today)).toBeNull();
    expect(baseMinimum(debts[1]!)).toBe(2000);
    expect(baseMinimum({ ...debts[1]!, minDue: 0, balance: 100000 })).toBe(5000);
  });
  it('excludes money lent and finishes', () => {
    const r = simulatePayoff(debts, 0, null, today);
    expect(r.items.map((x) => x.debt.id)).toEqual(['l', 'k', 'p']);
    expect(r.months).toBeLessThan(600);
    expect(r.series[0]).toBe(343000);
    expect(r.series.at(-1)).toBe(0);
    expect(r.items.find((x) => x.debt.id === 'p')!.doneMonth).toBe(2);
  });
  it('extra payments finish sooner and save interest; avalanche beats snowball on interest', () => {
    const c = comparePlan(debts, 5000, 'avalanche', today);
    expect(c.monthsSooner).toBeGreaterThan(0);
    expect(c.interestSaved).toBeGreaterThan(0);
    const snow = simulatePayoff(debts, 5000, 'snowball', today);
    expect(c.plan.interest).toBeLessThanOrEqual(snow.interest);
  });
  it('is stuck (∞) when payments never cover interest', () => {
    const r = simulatePayoff(
      [{ id: 'l', type: 'loan', name: 'x', balance: 1e6, rate: 24, emi: 1000 }],
      0,
      null,
      today,
    );
    expect(r.months).toBe(Infinity);
    expect(debtFreeMonth(r, today)).toBeNull();
  });
  it('debt-free month = current month + (months − 1)', () => {
    expect(debtFreeMonth({ months: 1 }, today)).toEqual(new Date(2026, 11, 1));
    expect(debtFreeMonth({ months: 14 }, today)).toEqual(new Date(2028, 0, 1));
  });
});
