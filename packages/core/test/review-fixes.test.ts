import { describe, expect, it } from 'vitest';
import {
  type Debt,
  buildIcs,
  calendarEvents,
  monthSummary,
  simulatePayoff,
  toLocalISODate,
} from '../src';

const today = new Date(2026, 11, 7); // 7 Dec 2026

describe('review fixes, batch 1', () => {
  it('pays at least the card minimum the user entered', () => {
    const card: Debt = {
      id: 'k',
      type: 'card',
      name: 'Card',
      balance: 10000,
      rate: 36,
      minDue: 3000,
    };
    const plan = simulatePayoff([card], 0, null, today);
    expect(plan.series[1]).toBe(10000 * 1.03 - 3000);
  });

  it('lists money lent that is due this month, apart from what I owe', () => {
    const lent: Debt = {
      id: 'x',
      type: 'lent',
      name: 'Ravi',
      balance: 5000,
      dueDate: '2026-12-01',
    };
    const s = monthSummary([lent], today);
    expect(s.lent.map((r) => r.debt.id)).toEqual(['x']);
    expect(s.rows).toEqual([]);
    expect(s.stillDue).toBe(0);
  });

  const rent = {
    id: 'r',
    name: 'House rent',
    amount: 12000,
    every_months: 1 as const,
    start_date: '2026-11-05',
    paid_count: 1,
  };

  it('puts rent and bills on the calendar, paid ones marked', () => {
    const month = (m: number) =>
      calendarEvents(2026, m, [], [], today, [], [rent]).map((e) => [
        e.kind,
        toLocalISODate(e.date),
        e.kind === 'bill' && e.paid,
      ]);
    expect(month(10)).toEqual([['bill', '2026-11-05', true]]);
    expect(month(11)).toEqual([['bill', '2026-12-05', false]]);
    expect(month(9)).toEqual([]);
  });

  it('exports rent and bills to the calendar file from the next unpaid date', () => {
    const ics = buildIcs([], [], 1, today, '20260101', [{ ...rent, every_months: 3 }]);
    expect(ics).toContain('UID:bill-r');
    expect(ics).toContain('DTSTART;VALUE=DATE:20270205');
    expect(ics).toContain('RRULE:FREQ=MONTHLY;INTERVAL=3;COUNT=24');
    expect(ics).toContain('House rent');
  });
});
