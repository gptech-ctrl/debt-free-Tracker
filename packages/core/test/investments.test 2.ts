import { describe, expect, it } from 'vitest';
import {
  type Investment,
  investmentDueRows,
  investmentDues,
  investmentSchedule,
  investmentTotals,
  investmentValue,
  maturityValue,
  monthlyOutflow,
  toLocalISODate,
} from '../src';

const today = new Date(2026, 11, 7);
const rd: Investment = {
  id: 'rd',
  kind: 'rd',
  name: 'RD',
  amount: 5000,
  freq: 'monthly',
  startDate: '2026-12-10',
  tenureY: 1,
  ret: 6.5,
};

describe('schedule', () => {
  it('RD with a 1-year tenure: 12 payments, end date a year on', () => {
    const s = investmentSchedule(rd, today)!;
    expect(s.count).toBe(12);
    expect(toLocalISODate(s.end!)).toBe('2027-12-10');
    expect(s.paidCount).toBe(0);
    expect(toLocalISODate(s.next!)).toBe('2026-12-10');
  });
  it('counts by frequency; ongoing is ∞; one-time is 1', () => {
    expect(investmentSchedule({ ...rd, freq: 'quarterly', tenureY: 2 }, today)!.count).toBe(8);
    expect(investmentSchedule({ ...rd, tenureY: 0 }, today)!.count).toBe(Infinity);
    expect(investmentSchedule({ ...rd, freq: 'once' }, today)!.count).toBe(1);
  });
  it('clamps pay dates to the month length', () => {
    const s = investmentSchedule({ ...rd, startDate: '2026-01-31' }, today)!;
    expect(toLocalISODate(s.payDate(1))).toBe('2026-02-28');
    expect(toLocalISODate(s.payDate(2))).toBe('2026-03-31');
  });
  it('matured when today ≥ end; stops counting at the stop date', () => {
    const old = { ...rd, startDate: '2024-01-05' };
    expect(investmentSchedule(old, today)!.matured).toBe(true);
    const stopped = {
      ...rd,
      tenureY: 0,
      startDate: '2026-01-05',
      closed: true,
      closedOn: '2026-03-20',
    };
    expect(investmentSchedule(stopped, today)!.paidCount).toBe(3);
    expect(investmentSchedule(stopped, today)!.next).toBeNull();
  });
});

describe('value', () => {
  it('one-time growth over a year', () => {
    const fd: Investment = {
      id: 'fd',
      kind: 'fd',
      name: 'FD',
      amount: 100000,
      freq: 'once',
      startDate: '2025-12-07',
      ret: 7,
    };
    const v = investmentValue(fd, today, today);
    expect(v).toBeGreaterThan(106990);
    expect(v).toBeLessThan(107010);
  });
  it('non-ULIP insurance does not grow; ULIP does', () => {
    const lic: Investment = {
      id: 'l',
      kind: 'lic',
      name: 'LIC',
      amount: 10000,
      freq: 'yearly',
      startDate: '2020-01-01',
      ret: 5,
      cover: 500000,
    };
    expect(investmentValue(lic, today, today)).toBe(0);
    expect(investmentValue({ ...lic, kind: 'ulip' }, today, today)).toBeGreaterThan(0);
  });
  it('current value overrides past payments', () => {
    const sip: Investment = {
      id: 's',
      kind: 'sip',
      name: 'SIP',
      amount: 1000,
      freq: 'monthly',
      startDate: '2020-01-01',
      ret: 12,
      currentValue: 200000,
    };
    expect(investmentValue(sip, today, today)).toBeCloseTo(200000, 0);
  });
  it('maturity value is the value at the end date', () => {
    expect(maturityValue(rd, today)!).toBeGreaterThan(60000);
    expect(maturityValue({ ...rd, tenureY: 0 }, today)).toBeNull();
  });
  it('normalised monthly outflow', () => {
    expect(monthlyOutflow({ ...rd, freq: 'quarterly', amount: 3000 }, today)).toBe(1000);
    expect(monthlyOutflow({ ...rd, freq: 'once' }, today)).toBe(0);
  });
  it('totals separate premiums and cover', () => {
    const t = investmentTotals(
      [
        {
          id: 't',
          kind: 'term',
          name: 'Term',
          amount: 12000,
          freq: 'yearly',
          startDate: '2025-01-01',
          tenureY: 30,
          cover: 10000000,
        },
        { ...rd, startDate: '2026-06-10' },
      ],
      today,
    );
    expect(t.premiums).toBe(24000);
    expect(t.cover).toBe(10000000);
    expect(t.paid).toBe(30000); // Jun–Nov: 6 × 5,000
  });
});

describe('tracked dues', () => {
  it('only from track_from, paid by key, overdue in the past', () => {
    const x: Investment = {
      ...rd,
      startDate: '2026-09-03',
      trackFrom: '2026-11-01',
      paid: ['2026-11-03'],
    };
    const d = investmentDues(x, new Date(2027, 0, 31), today);
    expect(d.map((o) => o.key)).toEqual(['2026-11-03', '2026-12-03', '2027-01-03']);
    expect(d.map((o) => [o.paid, o.overdue])).toEqual([
      [true, false],
      [false, true],
      [false, false],
    ]);
  });
  it('defaults track_from to this month', () => {
    const d = investmentDues(
      { ...rd, startDate: '2026-01-03', tenureY: 0 },
      new Date(2026, 11, 31),
      today,
    );
    expect(d.map((o) => o.key)).toEqual(['2026-12-03']);
  });
  it('Home rows: next 15 days, overdue, and paid this month; unpaid first', () => {
    const a: Investment = {
      ...rd,
      id: 'a',
      startDate: '2026-10-05',
      tenureY: 0,
      trackFrom: '2026-11-01',
      paid: ['2026-12-05'],
    };
    const b: Investment = {
      ...rd,
      id: 'b',
      startDate: '2026-10-20',
      tenureY: 0,
      trackFrom: '2026-12-01',
    };
    const rows = investmentDueRows([a, b], today, 15);
    expect(rows.map((o) => `${o.investment.id}:${o.key}`)).toEqual([
      'a:2026-11-05',
      'b:2026-12-20',
      'a:2026-12-05',
    ]);
  });
});
