import { describe, expect, it } from 'vitest';
import {
  cardBillDue,
  cardSpendTotal,
  monthlyReport,
  reminderText,
  remindersDue,
  type Debt,
  type Spend,
} from '../src';

const D = (y: number, m: number, d: number) => new Date(y, m - 1, d);
const card = (over: Partial<Debt> = {}): Debt => ({
  id: 'c1',
  type: 'card',
  name: 'HDFC Regalia',
  balance: 12000,
  limit: 200000,
  dueDay: 5,
  statementDay: 20,
  createdAt: '2026-01-01',
  ...over,
});

describe('card bill due', () => {
  it('asks from the day after the statement date', () => {
    expect(cardBillDue(card(), D(2026, 12, 20))?.statementOn).toBe('2026-11-20');
    expect(cardBillDue(card(), D(2026, 12, 21))).toEqual({
      statementOn: '2026-12-20',
      from: '2026-11-21',
    });
  });
  it('treats day 31 as the last day of a short month', () => {
    const c = card({ statementDay: 31 });
    expect(cardBillDue(c, D(2027, 3, 1))?.statementOn).toBe('2027-02-28');
    expect(cardBillDue(c, D(2027, 3, 1))?.from).toBe('2027-02-01');
  });
  it('stops asking once that bill is entered', () => {
    expect(cardBillDue(card({ lastBillOn: '2026-12-20' }), D(2026, 12, 22))).toBeNull();
    expect(cardBillDue(card({ lastBillOn: '2026-11-20' }), D(2026, 12, 22))?.statementOn).toBe(
      '2026-12-20',
    );
  });
  it('does not ask for a statement from before the card was added', () => {
    expect(cardBillDue(card({ createdAt: '2026-12-21' }), D(2026, 12, 22))).toBeNull();
  });
  it('needs a statement day and an open card', () => {
    expect(cardBillDue(card({ statementDay: null }), D(2026, 12, 22))).toBeNull();
    expect(cardBillDue(card({ closed: true }), D(2026, 12, 22))).toBeNull();
    expect(cardBillDue({ ...card(), type: 'loan' }, D(2026, 12, 22))).toBeNull();
  });
});

let n = 0;
const sp = (
  amount: number,
  jar: Spend['jar'],
  category: string,
  spentOn: string,
  paidWith: string | null = null,
): Spend => ({
  id: String(++n),
  amount,
  jar,
  category,
  spentOn,
  paidWith,
});

describe('card spend total', () => {
  it('adds the spends on that card between the dates, both included', () => {
    const list = [
      sp(100, 'wants', 'tea', '2026-11-20', 'c1'),
      sp(200, 'wants', 'tea', '2026-11-21', 'c1'),
      sp(300, 'needs', 'bills', '2026-12-20', 'c1'),
      sp(400, 'needs', 'bills', '2026-12-21', 'c1'),
      sp(500, 'needs', 'bills', '2026-12-01', 'c2'),
      sp(600, 'needs', 'bills', '2026-12-01'),
    ];
    expect(cardSpendTotal(list, 'c1', '2026-11-21', '2026-12-20')).toBe(500);
  });
});

describe('monthly report', () => {
  it('splits income into spent, saved, debt paid and left over', () => {
    const loan: Debt = {
      id: 'l1',
      type: 'loan',
      name: 'Scooter',
      balance: 36000,
      emi: 4000,
      payments: [
        { date: '2026-12-05', amount: 4000 },
        { date: '2026-11-05', amount: 4000 },
      ],
    };
    const r = monthlyReport({
      month: '2026-12',
      income: 30000,
      spends: [
        sp(5000, 'needs', 'rent', '2026-12-02', 'c1'),
        sp(2000, 'wants', 'eat_out', '2026-12-03'),
        sp(3000, 'savings', 'saved', '2026-12-04'),
        sp(999, 'wants', 'tea', '2026-11-30'),
      ],
      debts: [loan, card({ balance: 12000 })],
      investmentPaid: 1000,
      cards: [{ id: 'c1', name: 'HDFC Regalia' }],
    });
    expect(r.spent).toBe(7000);
    expect(r.byJar).toEqual({ needs: 5000, wants: 2000, savings: 3000 });
    expect(r.byCategory[0]).toEqual({ category: 'rent', amount: 5000 });
    expect(r.saved).toBe(4000);
    expect(r.debtPaid).toBe(4000);
    expect(r.leftOver).toBe(15000);
    expect(r.bySource).toEqual([
      { id: 'c1', name: 'HDFC Regalia', amount: 5000 },
      { id: null, name: '', amount: 5000 },
    ]);
    expect(r.owedNow).toBe(48000);
  });
  it('does not count card bills (their spends are already in Spent) or money lent coming back', () => {
    const lent: Debt = {
      id: 'x1',
      type: 'lent',
      name: 'To Ravi',
      balance: 5000,
      payments: [{ date: '2026-12-10', amount: 2000 }],
    };
    const r = monthlyReport({
      month: '2026-12',
      income: 30000,
      spends: [sp(5000, 'wants', 'eat_out', '2026-12-03', 'c1')],
      debts: [card({ balance: 0, payments: [{ date: '2026-12-15', amount: 5000 }] }), lent],
      investmentPaid: 0,
      cards: [{ id: 'c1', name: 'HDFC Regalia' }],
    });
    expect(r.spent).toBe(5000);
    expect(r.debtPaid).toBe(0);
    expect(r.leftOver).toBe(25000);
  });
});

describe('statement reminder', () => {
  it('goes out once, the day after the statement date', () => {
    const base = { investments: [], daysBefore: 0 };
    const day = (d: Date) =>
      remindersDue({ ...base, debts: [card({ dueDay: 15 })] }, d).filter(
        (r) => r.kind === 'statement',
      );
    expect(day(D(2026, 12, 20))).toEqual([]);
    const [r] = day(D(2026, 12, 21));
    expect(r).toMatchObject({ refId: 'c1', dueDate: '2026-12-20', url: '/debts/cards' });
    expect(day(D(2026, 12, 22))).toEqual([]);
    expect(reminderText(r!, (k, v) => `${k}:${v?.name}`)).toBe('rem_statement:HDFC Regalia');
  });
  it('still asks when the card was fully paid off last month', () => {
    const r = remindersDue(
      { investments: [], daysBefore: 0, debts: [card({ balance: 0 })] },
      D(2026, 12, 21),
    );
    expect(r.map((x) => x.kind)).toContain('statement');
  });
});
