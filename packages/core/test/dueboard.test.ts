import { describe, expect, it } from 'vitest';
import { type Debt, type Investment, dueBoard } from '../src';

const today = new Date(2026, 11, 23);
const lump: Debt = {
  id: 'd',
  type: 'paylater',
  name: 'Simpl',
  balance: 990,
  dueDate: '2026-12-12',
};
const sip: Investment = {
  id: 'i',
  kind: 'sip',
  name: 'Index SIP',
  amount: 2000,
  freq: 'monthly',
  startDate: '2026-01-15',
  trackFrom: '2026-12-01',
};
const bill = (id: string, due: string, name = id, amount = 5000) => ({ id, name, amount, due });
const board = (p: Partial<Parameters<typeof dueBoard>[0]>) =>
  dueBoard({ debts: [], bills: [], investments: [], today, ...p });

describe('dueBoard', () => {
  it('totals overdue across kinds', () => {
    const b = board({
      debts: [lump],
      bills: [bill('b', '2026-12-10', 'Rent')],
      investments: [sip],
    });
    expect(b.overdue.map((x) => x.name)).toEqual(['Rent', 'Simpl', 'Index SIP']);
    expect(b.overdueTotal).toBe(7990);
    expect(b.invest).toEqual({ count: 1, total: 2000 });
  });

  it('today is coming, not overdue', () => {
    const b = board({ bills: [bill('b', '2026-12-23')] });
    expect(b.coming.map((x) => x.id)).toEqual(['b']);
    expect(b.overdue).toEqual([]);
  });

  it('window is 15 days', () => {
    const b = board({ bills: [bill('a', '2027-01-07'), bill('b', '2027-01-08')] });
    expect(b.coming.map((x) => x.id)).toEqual(['a']);
  });

  it('same lateness sorts by name', () => {
    const b = board({ bills: [bill('2', '2026-12-10', 'Water'), bill('1', '2026-12-10', 'Gas')] });
    expect(b.overdue.map((x) => x.name)).toEqual(['Gas', 'Water']);
  });

  it('a paid monthly debt shows its next date when that is within the window', () => {
    const emi: Debt = {
      id: 'l',
      type: 'loan',
      name: 'Bike loan',
      balance: 40000,
      emi: 3000,
      rate: 10,
      dueDay: 5,
      payments: [{ date: '2026-12-05', amount: 3000 }],
    };
    const b = board({ debts: [emi] });
    expect(b.coming.map((x) => [x.name, x.date.getMonth(), x.amount])).toEqual([
      ['Bike loan', 0, 3000],
    ]);
    expect(b.overdue).toEqual([]);
  });

  it('empty input', () => {
    expect(board({})).toEqual({
      overdue: [],
      overdueTotal: 0,
      invest: { count: 0, total: 0 },
      coming: [],
    });
  });
});
