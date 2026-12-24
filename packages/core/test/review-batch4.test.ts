import { describe, expect, it } from 'vitest';
import { buildIcs, type Debt } from '../src';

const today = new Date(2026, 11, 7);

describe('calendar export', () => {
  it('days 29 to 31 fall on the last day in shorter months', () => {
    const card: Debt = { id: 'c', type: 'card', name: 'Card', balance: 100, dueDay: 31 };
    const bill = {
      id: 'b',
      name: 'Rent',
      amount: 5,
      start_date: '2026-11-30',
      every_months: 1 as const,
      paid_count: 0,
    };
    const ics = buildIcs([card], [], 0, today, '20260101', [bill]);
    expect(ics).toContain('FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=28,29,30;BYSETPOS=-1;COUNT=24');
    expect(ics).toContain('FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1;COUNT=');
  });
});
