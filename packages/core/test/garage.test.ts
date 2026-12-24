import { describe, expect, it } from 'vitest';
import { costPerKm, netEquity, remindersDue, renewalReminder, tco } from '../src';

const today = new Date(2026, 11, 23);
const at = (days: number) => {
  const d = new Date(2026, 11, 23 + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

describe('garage', () => {
  it('reminds at 30 and 7 days, on the day, then every day', () => {
    const got = [30, 29, 8, 7, 1, 0, -1, -40].map((n) => renewalReminder(at(n), today));
    expect(got).toEqual(['d30', null, null, 'd7', null, 'due', 'overdue', 'overdue']);
  });

  it('logs an overdue renewal by the day it is sent, so one a day and no backlog', () => {
    const out = remindersDue(
      {
        debts: [],
        investments: [],
        daysBefore: 1,
        renewals: [{ id: 'r', name: 'Activa · PUCC', expires: at(-40), url: '/garage' }],
      },
      today,
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ logKind: 'renewal_over', dueDate: at(0), days: -40 });
  });

  it('adds up cost, equity and cost per km', () => {
    expect(tco({ emiPaid: 3000.1, tagged: 5000.2 })).toBe(8000.3);
    expect(netEquity(60000, 45000)).toBe(15000);
    expect(netEquity(null, 45000)).toBeNull();
    const readings = [
      { read_on: '2026-01-01', km: 500 },
      { read_on: '2026-06-01', km: 1500 },
    ];
    const tagged = [
      { date: '2025-12-01', amount: 999 },
      { date: '2026-03-01', amount: 5000 },
    ];
    expect(costPerKm(readings, tagged)).toBe(5);
    expect(costPerKm(readings.slice(0, 1), tagged)).toBeNull();
    expect(costPerKm([readings[0]!, { read_on: '2026-06-01', km: 500 }], tagged)).toBeNull();
  });
});
