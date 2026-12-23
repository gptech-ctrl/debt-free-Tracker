import { describe, expect, it } from 'vitest';
import { billDue, billSpends } from '../src/index.ts';

describe('billDue', () => {
  it('31 Jan monthly: the last day of shorter months, then the 31st again', () => {
    expect([0, 1, 2, 3].map((n) => billDue('2027-01-31', 1, n))).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
    ]);
  });
  it('every 2 months and quarterly, over the year end', () => {
    expect(billDue('2026-11-05', 2, 1)).toBe('2027-01-05');
    expect(billDue('2026-11-30', 3, 1)).toBe('2027-02-28');
  });
  it('29 Feb yearly: 28 Feb until the next leap year', () => {
    expect(billDue('2028-02-29', 12, 1)).toBe('2029-02-28');
    expect(billDue('2028-02-29', 12, 4)).toBe('2032-02-29');
  });
});

describe('billSpends', () => {
  const rent = {
    id: 'r',
    kind: 'rent',
    name: 'Flat',
    amount: 8000,
    every_months: 1,
    start_date: '2026-10-31',
    paid_count: 1,
  } as const;
  const span = [new Date(2026, 10, 1), new Date(2027, 0, 1)] as const;
  it('one Needs spend for each unpaid due date in the span', () => {
    expect(billSpends([rent], ...span)).toEqual([
      { id: 'bill:r:1', amount: 8000, jar: 'needs', category: 'rent', spentOn: '2026-11-30' },
      { id: 'bill:r:2', amount: 8000, jar: 'needs', category: 'rent', spentOn: '2026-12-31' },
    ]);
  });
  it('a restarted bill skips months its saved payment already covers', () => {
    const paid = { id: 'e', amount: 8000, jar: 'needs', category: 'rent', note: 'Flat' } as const;
    const saved = [{ ...paid, spentOn: '2026-11-04' }];
    const fresh = { ...rent, paid_count: 0, start_date: '2026-11-05' };
    expect(billSpends([fresh], ...span, saved).map((s) => s.spentOn)).toEqual(['2026-12-05']);
    // A bill that has moved on since is counted as usual: a late payment must not hide a month.
    expect(billSpends([rent], ...span, saved)).toHaveLength(2);
  });
  it('utilities are Bills; a due date outside the span is left out', () => {
    expect(billSpends([{ ...rent, kind: 'water' }], ...span)[0]!.category).toBe('bills');
    expect(billSpends([{ ...rent, every_months: 12 }], ...span)).toEqual([]);
  });
});
