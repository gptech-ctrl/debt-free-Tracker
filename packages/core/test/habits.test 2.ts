import { describe, expect, it } from 'vitest';
import {
  MONEY_DATE_STEPS,
  cleanMoneyDateDay,
  cleanMoneyDates,
  debtProgress,
  moneyDateDue,
  reminderText,
  remindersDue,
  salaryStreak,
  toggleMoneyDateStep,
  type Debt,
} from '../src';

const D = (y: number, m: number, d: number) => new Date(y, m - 1, d);
const loan = (dates: string[]): Debt => ({
  id: 'b',
  type: 'loan',
  name: 'Bike',
  balance: 40000,
  emi: 1809,
  rate: 11,
  dueDay: 20,
  payments: dates.map((date) => ({ date, amount: 1809 })),
});

describe('salary-day streak', () => {
  it('counts months with a payment within 3 days of salary day', () => {
    const d = loan(['2026-10-01', '2026-11-03', '2026-12-01']);
    expect(salaryStreak([d], 1, D(2026, 12, 16))).toBe(3);
    // A late payment (20th) breaks it.
    expect(
      salaryStreak([loan(['2026-10-01', '2026-11-20', '2026-12-01'])], 1, D(2026, 12, 16)),
    ).toBe(1);
  });
  it("this month doesn't break the streak until its window has passed", () => {
    const d = loan(['2026-10-25', '2026-11-26']);
    expect(salaryStreak([d], 25, D(2026, 12, 26))).toBe(2);
    expect(salaryStreak([d], 25, D(2026, 12, 29))).toBe(0);
    expect(salaryStreak([], 1, D(2026, 12, 16))).toBe(0);
  });
});

describe('progress', () => {
  it('sums payments on debts owed', () => {
    const lent: Debt = {
      id: 'l',
      type: 'lent',
      name: 'x',
      balance: 100,
      payments: [{ date: '2026-12-01', amount: 50 }],
    };
    const closed: Debt = {
      id: 'c',
      type: 'loan',
      name: 'Old',
      balance: 0,
      closed: true,
      payments: [{ date: '2026-01-01', amount: 500 }],
    };
    expect(debtProgress([loan(['2026-11-01', '2026-12-01']), lent, closed])).toEqual({
      payments: 3,
      paid: 1809 * 2 + 500,
      closed: 1,
      open: 1,
      owed: 40000,
    });
  });
});

describe('money date', () => {
  it('toggles steps, keeps 12 months, cleans junk', () => {
    let m = toggleMoneyDateStep({}, '2026-12', 'paid');
    m = toggleMoneyDateStep(m, '2026-12', 'jars');
    expect(m).toEqual({ '2026-12': ['paid', 'jars'] });
    m = toggleMoneyDateStep(m, '2026-12', 'paid');
    expect(m).toEqual({ '2026-12': ['jars'] });
    const many = Object.fromEntries(
      Array.from({ length: 15 }, (_, i) => [
        `2025-${String((i % 12) + 1).padStart(2, '0')}`,
        ['paid'],
      ]),
    );
    expect(
      Object.keys(cleanMoneyDates({ ...many, '2026-01': ['x', 'paid'], bad: [] })),
    ).toHaveLength(12);
    expect(cleanMoneyDates({ '2026-01': ['x', 'paid'] })).toEqual({ '2026-01': ['paid'] });
    expect(cleanMoneyDates(null)).toEqual({});
    expect(cleanMoneyDateDay(31)).toBe(28);
  });
  it('is due from its day until every step is done', () => {
    expect(moneyDateDue({}, 28, D(2026, 12, 27))).toBe(false);
    expect(moneyDateDue({}, 28, D(2026, 12, 28))).toBe(true);
    expect(moneyDateDue({ '2026-12': [...MONEY_DATE_STEPS] }, 28, D(2026, 12, 30))).toBe(false);
  });
});

describe('habit reminders', () => {
  const t = (k: string, v?: Record<string, string | number>) => `${k}${v?.x ? ` ${v.x}` : ''}`;
  const base = { debts: [], investments: [], daysBefore: 1 };
  const habits = {
    userId: 'u1',
    salaryDay: 1,
    payday: true,
    moneyDate: true,
    moneyDateDay: 28,
    morning: 420,
  };
  it('salary day, Money Date and the morning number', () => {
    const r1 = remindersDue({ ...base, habits }, D(2026, 12, 1));
    expect(r1.map((r) => r.kind)).toEqual(['payday', 'morning']);
    expect(r1[0]).toMatchObject({
      refType: 'user',
      refId: 'u1',
      dueDate: '2026-12-01',
      url: '/spend',
    });
    expect(reminderText(r1[1]!, t)).toBe('rem_morning ₹420');
    expect(remindersDue({ ...base, habits }, D(2026, 12, 28)).map((r) => r.kind)).toEqual([
      'money_date',
      'morning',
    ]);
    expect(
      remindersDue(
        { ...base, habits: { ...habits, payday: false, moneyDate: false, morning: null } },
        D(2026, 12, 1),
      ),
    ).toEqual([]);
    // Salary day 31 lands on 28 Feb.
    expect(
      remindersDue(
        { ...base, habits: { ...habits, salaryDay: 31, morning: null } },
        D(2027, 2, 28),
      ).map((r) => r.kind),
    ).toEqual(['payday', 'money_date']);
  });
});
