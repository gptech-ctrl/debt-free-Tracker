import { describe, expect, it } from 'vitest';
import { budgetLevel, eventSummary, type SpendEvent, type Spend } from '../src/index.ts';

const goa: SpendEvent = {
  id: 'goa',
  name: 'Goa trip',
  kind: 'travel',
  startDate: '2026-12-12',
  endDate: '2026-12-16',
  budget: null,
  notes: null,
  closed: false,
};

const s = (
  id: string,
  spentOn: string,
  amount: number,
  jar: Spend['jar'],
  category: string,
  paidWith: string | null,
  eventId: string | null = 'goa',
  tabId: string | null = null,
): Spend => ({ id, amount, jar, category, spentOn, paidWith, tabId, eventId });

const goaSpends: Spend[] = [
  s('1', '2026-12-12', 14200, 'needs', 'petrol', 'hdfc'),
  s('2', '2026-12-12', 850, 'needs', 'petrol', null),
  s('3', '2026-12-13', 9600, 'wants', 'fun', 'hdfc'),
  s('4', '2026-12-13', 2300, 'wants', 'eat_out', 'hdfc'),
  s('5', '2026-12-14', 1200, 'needs', 'petrol', null),
  s('6', '2026-12-14', 400, 'needs', 'petrol', null),
  s('7', '2026-12-15', 1850, 'wants', 'shopping', null),
  s('8', '2026-12-15', 1050, 'wants', 'eat_out', 'hdfc'),
  s('9', '2026-12-16', 1000, 'wants', 'eat_out', null),
];

describe('eventSummary', () => {
  it('totals the Goa set and ignores spends for other events', () => {
    const other = s('x', '2026-12-13', 5000, 'wants', 'fun', 'hdfc', 'wedding');
    const unlinked = s('y', '2026-12-13', 700, 'wants', 'fun', null, null);
    const r = eventSummary(goa, [...goaSpends, other, unlinked]);
    expect(r.spent).toBe(32450);
    expect(r.count).toBe(9);
    expect(r.first).toBe('2026-12-12');
    expect(r.last).toBe('2026-12-16');
  });

  it('breaks spending down by category, largest first', () => {
    const r = eventSummary(goa, goaSpends);
    expect(r.byCategory).toEqual([
      { jar: 'needs', category: 'petrol', amount: 16650 },
      { jar: 'wants', category: 'fun', amount: 9600 },
      { jar: 'wants', category: 'eat_out', amount: 4350 },
      { jar: 'wants', category: 'shopping', amount: 1850 },
    ]);
  });

  it('breaks spending down by paid-from: card, savings and tab', () => {
    const tabSpend = s('t', '2026-12-14', 500, 'wants', 'shopping', 'x', 'goa', 't1');
    const r = eventSummary(goa, [...goaSpends, tabSpend]);
    expect(r.byPaidFrom).toEqual([
      { key: 'card:hdfc', amount: 27150 },
      { key: '', amount: 5300 },
      { key: 'tab:t1', amount: 500 },
    ]);
  });

  it('works out left, level and ratio against a budget', () => {
    const r = eventSummary({ ...goa, budget: 40000 }, goaSpends);
    expect(r.left).toBe(7550);
    expect(r.level).toBe('good');
    expect(r.ratio).toBeCloseTo(0.81, 2);
  });

  it('gives null budget figures when there is no budget or it is 0, and never throws', () => {
    for (const budget of [null, 0]) {
      const r = eventSummary({ ...goa, budget }, goaSpends);
      expect(r.left).toBeNull();
      expect(r.level).toBeNull();
      expect(r.ratio).toBeNull();
      expect(r.spent).toBe(32450);
    }
  });

  it('rounds amounts to paise', () => {
    const r = eventSummary(goa, [
      s('a', '2026-12-12', 0.1, 'wants', 'other', null),
      s('b', '2026-12-12', 0.2, 'wants', 'other', null),
    ]);
    expect(r.spent).toBe(0.3);
  });

  it('gives null dates and zero totals for no spends', () => {
    const r = eventSummary(goa, []);
    expect(r).toMatchObject({ spent: 0, count: 0, first: null, last: null, byCategory: [] });
  });
});

describe('budgetLevel', () => {
  it('moves from good to caution to high at 85% and over 100%', () => {
    expect(budgetLevel(0.849)).toBe('good');
    expect(budgetLevel(0.85)).toBe('caution');
    expect(budgetLevel(1)).toBe('caution');
    expect(budgetLevel(1.001)).toBe('high');
  });
});
