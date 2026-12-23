import { describe, expect, it } from 'vitest';
import {
  PRESETS,
  breakdown,
  cleanSalaryDay,
  cycleBack,
  fundUse,
  jarBudget,
  monthlySpend,
  safeToSpend,
  salaryCycle,
  type Debt,
  type Spend,
} from '../src';

const D = (y: number, m: number, d: number) => new Date(y, m - 1, d);
const ymd = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
let n = 0;
const ex = (amount: number, jar: Spend['jar'], category: string, spentOn: string): Spend => ({
  id: String(++n),
  amount,
  jar,
  category,
  spentOn,
});

describe('salary cycle', () => {
  it('runs from salary day to the day before the next one', () => {
    const c = salaryCycle(D(2026, 12, 16), 1);
    expect(ymd(c.start)).toBe('2026-12-1');
    expect(ymd(c.end)).toBe('2027-1-1');
    expect(c.daysLeft).toBe(16);
    expect(c.length).toBe(31);
    const c2 = salaryCycle(D(2026, 12, 16), 25);
    expect(ymd(c2.start)).toBe('2026-11-25');
    expect(ymd(c2.end)).toBe('2026-12-25');
    expect(c2.daysLeft).toBe(9);
    expect(salaryCycle(D(2026, 12, 25), 25).daysLeft).toBe(31);
  });
  it('clamps day 31 to short months and cleans bad days', () => {
    const c = salaryCycle(D(2027, 2, 28), 31);
    expect(ymd(c.start)).toBe('2027-2-28');
    expect(ymd(c.end)).toBe('2027-3-31');
    expect(cleanSalaryDay(0)).toBe(1);
    expect(cleanSalaryDay('x')).toBe(1);
    expect(cleanSalaryDay(32)).toBe(1);
    expect(cleanSalaryDay(15)).toBe(15);
    expect(ymd(cycleBack(D(2026, 12, 16), 1, 1).start)).toBe('2026-11-1');
    expect(ymd(cycleBack(D(2027, 1, 5), 1, 1).start)).toBe('2026-12-1');
  });
});

describe('monthly spend', () => {
  it('gives the last six salary months, oldest first, without savings', () => {
    const spends = [
      ex(100, 'needs', 'rent', '2026-11-25'),
      ex(40, 'wants', 'tea', '2026-12-22'),
      ex(500, 'savings', 'saved', '2026-12-01'),
      ex(7, 'wants', 'tea', '2026-11-24'),
    ];
    const r = monthlySpend(spends, D(2026, 12, 22), 25);
    expect(r.map((x) => ymd(x.month))).toEqual([
      '2026-7-1',
      '2026-8-1',
      '2026-9-1',
      '2026-10-1',
      '2026-11-1',
      '2026-12-1',
    ]);
    expect(r.map((x) => x.total)).toEqual([0, 0, 0, 0, 7, 140]);
    expect([ymd(r[5]!.start), ymd(r[5]!.end)]).toEqual(['2026-11-25', '2026-12-25']);
  });
  it('never repeats a month name, whatever the salary day', () => {
    const names = (day: number) =>
      monthlySpend([], D(2027, 3, 31), day, 6).map((x) => x.month.getMonth() + 1);
    expect(names(15)).toEqual([10, 11, 12, 1, 2, 3]);
    for (const day of [16, 31]) expect(names(day)).toEqual([11, 12, 1, 2, 3, 4]);
  });
  it('uses calendar months without a salary day', () => {
    const r = monthlySpend([ex(9, 'needs', 'rent', '2026-11-30')], D(2026, 12, 22), null, 2);
    expect(r).toEqual([
      { month: D(2026, 11, 1), start: D(2026, 11, 1), end: D(2026, 12, 1), total: 9 },
      { month: D(2026, 12, 1), start: D(2026, 12, 1), end: D(2027, 1, 1), total: 0 },
    ]);
  });
});

describe('safe to spend', () => {
  const today = D(2026, 12, 1);
  it('₹30,000 on jars, nothing spent: (15,000 + 9,000) ÷ 31 days', () => {
    expect(jarBudget(30000, PRESETS.jars)).toEqual({ needs: 15000, wants: 9000, savings: 6000 });
    const s = safeToSpend({
      income: 30000,
      split: PRESETS.jars,
      salaryDay: 1,
      expenses: [],
      debts: [],
      today,
    });
    expect(s.left).toBe(24000);
    expect(s.today).toBe(Math.floor(24000 / 31));
  });
  it('sets unpaid bills aside, never below 0', () => {
    const base = {
      income: 30000,
      split: PRESETS.jars,
      salaryDay: 1,
      expenses: [],
      debts: [],
      today,
    };
    expect(safeToSpend({ ...base, billsDue: 8000 })).toMatchObject({ left: 16000, billsDue: 8000 });
    expect(safeToSpend({ ...base, billsDue: 90000 }).left).toBe(0);
  });
  it('takes off spending this cycle, EMIs, and fund money kept aside', () => {
    const debts: Debt[] = [
      { id: 'b', type: 'loan', name: 'Bike', balance: 48600, emi: 1809, rate: 11, dueDay: 20 },
    ];
    const s = safeToSpend({
      income: 30000,
      split: PRESETS.jars,
      salaryDay: 1,
      expenses: [
        ex(9000, 'needs', 'rent', '2026-12-01'),
        ex(15, 'wants', 'tea', '2026-12-01'),
        ex(227, 'needs', 'fund:p', '2026-12-01'),
        ex(5000, 'savings', 'saved', '2026-12-01'),
        ex(999, 'wants', 'tea', '2026-11-30'), // last cycle
      ],
      debts,
      funds: [{ id: 'p', name: 'Petrol', jar: 'needs', monthly: 500 }],
      today,
    });
    expect(s.commitments).toBe(1809);
    expect(s.fundsKept).toBe(273);
    expect(s.spent).toEqual({ needs: 9227, wants: 15, savings: 5000 });
    expect(s.left).toBe(24000 - 1809 - 9227 - 15 - 273);
    expect(s.today).toBe(Math.floor(s.left / 31));
  });
  it('a debt line in the split pays EMIs first; never below zero', () => {
    const debts: Debt[] = [
      { id: 'c', type: 'loan', name: 'Car', balance: 3e5, emi: 8000, rate: 9, dueDay: 5 },
    ];
    const s = safeToSpend({
      income: 50000,
      split: PRESETS.india,
      salaryDay: 1,
      expenses: [],
      debts,
      today,
    });
    expect(s.commitments).toBe(0); // debt line is ₹10,000
    const broke = safeToSpend({
      income: 10000,
      split: PRESETS.jars,
      salaryDay: 1,
      expenses: [ex(20000, 'needs', 'rent', '2026-12-01')],
      debts: [],
      today,
    });
    expect(broke.today).toBe(0);
    expect(broke.left).toBe(0);
  });
});

describe('breakdown and funds', () => {
  it('totals per jar and category for one cycle, biggest first', () => {
    const c = salaryCycle(D(2026, 12, 20), 1);
    const list = [
      ex(9000, 'needs', 'rent', '2026-12-01'),
      ex(6200, 'needs', 'groceries', '2026-12-05'),
      ex(15, 'wants', 'tea', '2026-12-02'),
      ex(15, 'wants', 'tea', '2026-12-03'),
      ex(100, 'wants', 'tea', '2027-01-01'),
    ];
    const b = breakdown(list, c);
    expect(b.total).toBe(15230);
    expect(b.byJar).toEqual({ needs: 15200, wants: 30, savings: 0 });
    expect(b.byCategory.map((x) => x.category)).toEqual(['rent', 'groceries', 'tea']);
    expect(b.byCategory[2]).toMatchObject({ amount: 30, count: 2 });
    const f = fundUse(
      [{ id: 'p', name: 'Petrol', jar: 'needs', monthly: 500 }],
      [ex(227, 'needs', 'fund:p', '2026-12-10')],
      c,
    );
    expect(f[0]).toMatchObject({ spent: 227, left: 273 });
  });
});

describe('funds from settings', () => {
  it('keeps the known shape only', async () => {
    const { cleanFunds } = await import('../src');
    expect(cleanFunds(null)).toEqual([]);
    expect(
      cleanFunds([
        { id: 'a1', name: ' Petrol ', jar: 'needs', monthly: '500' },
        { id: 'a1', name: 'dup', jar: 'needs', monthly: 1 },
        { id: 'bad id!', name: 'x', jar: 'needs', monthly: 1 },
        { id: 'b2', name: '', jar: 'wants', monthly: 1 },
        { id: 'c3', name: 'Movies', jar: 'other', monthly: -5 },
        'junk',
      ]),
    ).toEqual([
      { id: 'a1', name: 'Petrol', jar: 'needs', monthly: 500 },
      { id: 'c3', name: 'Movies', jar: 'needs', monthly: 0 },
    ]);
    expect(
      cleanFunds(Array.from({ length: 20 }, (_, i) => ({ id: `f${i}`, name: 'x', monthly: 1 }))),
    ).toHaveLength(12);
  });
});
