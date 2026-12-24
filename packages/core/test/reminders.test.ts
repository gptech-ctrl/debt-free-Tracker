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

describe('v2 reminders: evening, month-end, business bills', () => {
  const base = { debts: [], investments: [], daysBefore: 1 };
  const ev = (loggedToday: boolean, noSpendOn: string | null = null) => ({
    ...base,
    evening: { userId: 'u', loggedToday, noSpendOn },
  });
  it('evening only in the evening phase, skipped when logged or "Nothing today"', () => {
    const d = new Date(2026, 11, 20);
    expect(remindersDue(ev(false), d, 'evening')).toEqual([
      expect.objectContaining({
        kind: 'evening',
        refType: 'user',
        refId: 'u',
        dueDate: '2026-12-20',
        url: '/spend?add=today',
      }),
    ]);
    expect(remindersDue(ev(false), d)).toEqual([]);
    expect(remindersDue(ev(true), d, 'evening')).toEqual([]);
    expect(remindersDue(ev(false, '2026-12-20'), d, 'evening')).toEqual([]);
    expect(remindersDue(ev(false, '2026-12-19'), d, 'evening')).toHaveLength(1);
  });
  const me = (tabsDue = 25250) => ({
    ...base,
    monthEnd: {
      userId: 'u',
      tabsDue,
      tabsCount: tabsDue ? 2 : 0,
      billsDue: 0,
      billsCount: 0,
      duesUnpaid: 12400,
      duesCount: 1,
    },
  });
  it('month-end two days before and on the last day, with the total', () => {
    const on = (y: number, m: number, day: number) => remindersDue(me(), new Date(y, m, day));
    expect(on(2026, 11, 29)).toEqual([
      expect.objectContaining({
        kind: 'month_end',
        amount: 37650,
        days: 3,
        url: '/spend?show=tabs',
        dueDate: '2026-12-29',
      }),
    ]);
    expect(on(2026, 11, 31)).toHaveLength(1);
    expect(on(2026, 11, 30)).toEqual([]);
    expect(on(2027, 1, 26)).toHaveLength(1);
    expect(on(2028, 1, 27)).toHaveLength(1);
    expect(on(2028, 1, 26)).toEqual([]);
    expect(
      remindersDue(
        {
          ...base,
          monthEnd: { ...me().monthEnd, tabsDue: 0, tabsCount: 0, duesUnpaid: 0, duesCount: 0 },
        },
        new Date(2026, 11, 31),
      ),
    ).toEqual([]);
    expect(remindersDue(me(0), new Date(2026, 11, 31))[0]!.url).toBe('/debts');
  });
  it('business bills a day before and on the day', () => {
    const bizBills = [
      {
        id: 'b1',
        name: 'Dry fruits',
        project: 'Plum cake',
        projectId: 'p1',
        due: '2026-12-26',
        left: 8400,
      },
    ];
    const on = (day: number) => remindersDue({ ...base, bizBills }, new Date(2026, 11, day));
    expect(on(25)).toEqual([
      expect.objectContaining({
        kind: 'biz_bill',
        refType: 'bill',
        refId: 'b1',
        days: 1,
        amount: 8400,
        name: 'Dry fruits · Plum cake',
        url: '/business/p1/expenses?show=topay',
      }),
    ]);
    expect(on(26)[0]!.days).toBe(0);
    expect(on(24)).toEqual([]);
    expect(on(27)).toEqual([]);
    expect(
      remindersDue({ ...base, bizBills: [{ ...bizBills[0]!, left: 0 }] }, new Date(2026, 11, 26)),
    ).toEqual([]);
  });
  it('text in English and Malayalam keys', () => {
    const t = (k: string, v?: Record<string, string | number>) => `${k}:${JSON.stringify(v ?? {})}`;
    const r = remindersDue(me(), new Date(2026, 11, 31))[0]!;
    expect(reminderText(r, t)).toBe('rem_month_end:{"name":"","x":"₹37,650","n":3}');
    expect(reminderText({ ...r, kind: 'evening' }, t)).toBe('rem_evening:{}');
    expect(reminderText({ ...r, kind: 'biz_bill', days: 0, name: 'X' }, t)).toMatch(
      /^rem_due_today/,
    );
  });
});

describe('rent and utility bills', () => {
  const kseb = { id: 'r1', name: 'KSEB', amount: 1850, due: '2026-12-26' };
  const on = (day: number, bill = kseb) =>
    remindersDue(
      { debts: [], investments: [], daysBefore: 1, recurring: [bill] },
      new Date(2026, 11, day),
    );
  it('"days before", on the day and daily for 7 days after', () => {
    const days = [22, 23, 24, 25, 26, 27, 28, 31].filter((d) => on(d).length);
    expect(days).toEqual([25, 26, 27, 28, 31]);
    expect(
      remindersDue(
        { debts: [], investments: [], daysBefore: 1, recurring: [kseb] },
        new Date(2027, 0, 3),
      ),
    ).toEqual([]);
    // Logged by the day it is sent, so each day's goes out once.
    expect(on(25)).toEqual([
      {
        kind: 'due',
        logKind: 'due',
        refType: 'bill',
        refId: 'r1',
        dueDate: '2026-12-25',
        name: 'KSEB',
        amount: 1850,
        days: 1,
        url: '/bills',
      },
    ]);
    expect(on(28)[0]).toMatchObject({ kind: 'overdue', dueDate: '2026-12-28' });
  });
  it('stops once paid: the due date has moved on', () => {
    expect(on(28, { ...kseb, due: '2027-01-26' })).toEqual([]);
  });
  it("a project's bill names the project and opens its Expenses tab", () => {
    const bill = { ...kseb, project: { id: 'p1', name: 'Plum cake' } };
    expect(on(26, bill)[0]).toMatchObject({
      name: 'KSEB · Plum cake',
      url: '/business/p1/expenses',
    });
  });
});
