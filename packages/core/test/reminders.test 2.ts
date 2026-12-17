import { describe, expect, it } from 'vitest';
import {
  alarmTrigger,
  buildIcs,
  icsEvents,
  reminderText,
  remindersDue,
  type Debt,
  type Investment,
} from '../src';

const today = new Date(2026, 11, 7); // 7 Dec 2026
const loan: Debt = {
  id: 'l1',
  type: 'loan',
  name: 'Activa scooter loan',
  balance: 40000,
  rate: 11,
  emi: 3450,
  dueDay: 8,
};
const card: Debt = {
  id: 'c1',
  type: 'card',
  name: 'HDFC card',
  balance: 20000,
  rate: 42,
  minDue: 1000,
  limit: 100000,
  dueDay: 7,
};
const late: Debt = {
  id: 'p1',
  type: 'paylater',
  name: 'Simpl',
  balance: 1500,
  dueDate: '2026-12-06',
};
const gold: Debt = {
  id: 'g1',
  type: 'gold',
  name: 'Gold loan',
  balance: 100000,
  rate: 9.9,
  monthlyInterest: 825,
  dueDay: 20,
  renewalDate: '2027-01-06',
};
const lent: Debt = { id: 'x1', type: 'lent', name: 'Anil', balance: 5000, dueDate: '2026-12-08' };
const sip: Investment = {
  id: 'i1',
  kind: 'sip',
  name: 'Index SIP',
  amount: 5000,
  freq: 'monthly',
  startDate: '2026-01-09',
  trackFrom: '2026-12-01',
  paid: [],
};

const T = (k: string, v: Record<string, string | number> = {}) =>
  ({
    rem_due_tomorrow: `${v.name} · ${v.x} due tomorrow`,
    rem_due_today: `${v.name} · ${v.x} due today`,
    rem_overdue: `${v.name} · ${v.x} is overdue`,
    rem_renew_in: `${v.name} · renewal in ${v.n} days`,
  })[k] ?? k;

describe('remindersDue', () => {
  const r = remindersDue(
    { debts: [loan, card, late, gold, lent], investments: [sip], daysBefore: 1 },
    today,
  );
  const by = (id: string) => r.filter((x) => x.refId === id);
  it('reminds days-before and on the day', () => {
    expect(by('l1')).toMatchObject([{ kind: 'due', days: 1, dueDate: '2026-12-08', amount: 3450 }]);
    expect(by('c1')).toMatchObject([{ kind: 'due', days: 0 }]);
  });
  it('reminds only on the first overdue day', () => {
    expect(by('p1')).toMatchObject([{ kind: 'overdue', logKind: 'overdue' }]);
    const later = remindersDue(
      { debts: [late], investments: [], daysBefore: 1 },
      new Date(2026, 11, 9),
    );
    expect(later).toEqual([]);
  });
  it('gold renewals at 30 days, logged separately', () => {
    expect(by('g1')).toMatchObject([
      { kind: 'renewal', days: 30, logKind: 'renewal_30', dueDate: '2027-01-06' },
    ]);
  });
  it('skips money lent and includes tracked investment dues', () => {
    expect(by('x1')).toEqual([]);
    expect(remindersDue({ debts: [], investments: [sip], daysBefore: 2 }, today)).toMatchObject([
      { kind: 'invest', dueDate: '2026-12-09', days: 2, url: '/savings/investments' },
    ]);
  });
  it('writes the spec example copy', () => {
    expect(reminderText(by('l1')[0]!, T)).toBe('Activa scooter loan · ₹3,450 due tomorrow');
  });
});

describe('ics', () => {
  it('alarms "days before" at 09:00', () => {
    expect(alarmTrigger(0)).toBe('PT9H');
    expect(alarmTrigger(1)).toBe('-P0DT15H');
    expect(alarmTrigger(3)).toBe('-P2DT15H');
  });
  it('builds monthly debts, one-off dates and investments with stable UIDs', () => {
    const ev = icsEvents([loan, late, gold, lent], [sip], today);
    expect(ev.map((e) => e.uid)).toEqual([
      'debt-l1',
      'debt-p1',
      'debt-g1',
      'renewal-g1',
      'investment-i1',
    ]);
    expect(ev[0]!.rrule).toMatch(/^FREQ=MONTHLY;BYMONTHDAY=8;COUNT=\d+$/);
    expect(ev[2]!.rrule).toBe('FREQ=MONTHLY;BYMONTHDAY=20;COUNT=24');
    expect(ev[1]!.rrule).toBeUndefined();
    expect(ev[4]!.rrule).toBe('FREQ=MONTHLY;INTERVAL=1;COUNT=24');
    const ics = buildIcs([loan], [], 1, today);
    expect(ics).toContain('UID:debt-l1@debt-free-tracker\r\n');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261208');
    expect(ics).toContain('TRIGGER;RELATED=START:-P0DT15H');
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
  });
  it('uses FREQ=YEARLY for yearly investments', () => {
    const ppf: Investment = {
      ...sip,
      id: 'i2',
      freq: 'yearly',
      tenureY: 15,
      startDate: '2020-04-05',
    };
    expect(icsEvents([], [ppf], today)[0]!.rrule).toMatch(/^FREQ=YEARLY;COUNT=\d+$/);
  });
});
