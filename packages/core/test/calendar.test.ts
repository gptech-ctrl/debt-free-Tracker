import { describe, expect, it } from 'vitest';
import { calendarEvents, toLocalISODate } from '../src';

describe('calendar', () => {
  it('lists debt dues, gold renewals and investment payments in the month', () => {
    const today = new Date(2026, 11, 7);
    const ev = calendarEvents(
      2027,
      1,
      [
        { id: 'l', type: 'loan', name: 'L', balance: 1e5, emi: 5000, dueDay: 31 },
        {
          id: 'g',
          type: 'gold',
          name: 'G',
          balance: 1e5,
          monthlyInterest: 700,
          dueDay: 10,
          renewalDate: '2027-02-15',
        },
        { id: 'p', type: 'paylater', name: 'P', balance: 900, dueDate: '2027-03-01' },
      ],
      [
        {
          id: 'r',
          kind: 'rd',
          name: 'RD',
          amount: 5000,
          freq: 'monthly',
          startDate: '2026-12-10',
          tenureY: 1,
        },
      ],
      today,
    );
    expect(ev.map((e) => `${e.kind}:${toLocalISODate(e.date)}`).sort()).toEqual([
      'debt:2027-02-10',
      'debt:2027-02-28',
      'investment:2027-02-10',
      'renewal:2027-02-15',
    ]);
  });
});
