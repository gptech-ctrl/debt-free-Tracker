import { describe, expect, it } from 'vitest';
import { MAX_OPEN_TABS, netWorth, openTabsDue, tabSummary } from '../src/index.ts';

const buys = [
  { id: 'a', spentOn: '2026-11-28', amount: 30000, note: 'Paint' },
  { id: 'b', spentOn: '2026-12-06', amount: 5200, note: 'Putty' },
  { id: 'c', spentOn: '2026-12-14', amount: 3200, note: null },
];
const pays = [{ id: 'p', paidOn: '2026-12-10', amount: 15000, note: null }];

describe('tabSummary', () => {
  it('works out bought, paid and due for the painting tab', () => {
    const s = tabSummary(buys, pays);
    expect(s).toMatchObject({ bought: 38400, paid: 15000, due: 23400 });
    expect(s.history.map((h) => h.date)).toEqual([
      '2026-12-14',
      '2026-12-10',
      '2026-12-06',
      '2026-11-28',
    ]);
    expect(s.history[1]).toMatchObject({ kind: 'payment', id: 'p', amount: 15000 });
  });
  it('adds in paise', () => {
    const s = tabSummary(
      [
        { id: 'a', spentOn: '2026-12-01', amount: 0.1, note: null },
        { id: 'b', spentOn: '2026-12-01', amount: 0.2, note: null },
      ],
      [],
    );
    expect(s.due).toBe(0.3);
  });
  it('goes below zero when you paid too much', () => {
    expect(
      tabSummary(buys, [...pays, { id: 'q', paidOn: '2026-12-20', amount: 23900, note: null }]).due,
    ).toBe(-500);
  });
  it('is empty with nothing', () => {
    expect(tabSummary([], [])).toEqual({ bought: 0, paid: 0, due: 0, history: [] });
  });
});

describe('openTabsDue', () => {
  it('counts only open tabs with money due', () => {
    expect(
      openTabsDue([
        { closed: false, due: 23400 },
        { closed: false, due: 1850 },
        { closed: true, due: 999 },
        { closed: false, due: 0 },
        { closed: false, due: -50 },
      ]),
    ).toEqual({ count: 2, total: 25250 });
    expect(MAX_OPEN_TABS).toBe(30);
  });
});

describe('netWorth with tabs', () => {
  it('subtracts shop tab dues', () => {
    const none = { debts: [], investments: [], goals: [] };
    const n = netWorth({ ...none, tabsDue: 25250 }, new Date(2026, 11, 20));
    expect(n.tabsDue).toBe(25250);
    expect(n.netWorth).toBe(-25250);
    expect(netWorth(none, new Date(2026, 11, 20)).tabsDue).toBe(0);
  });
});
