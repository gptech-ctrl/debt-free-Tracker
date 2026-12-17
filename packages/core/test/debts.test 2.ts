import { describe, expect, it } from 'vitest';
import { type Debt, amountDue, applyPayment, dueInfo, markPaid, monthSummary } from '../src';

const today = new Date(2026, 11, 7); // 7 Dec 2026
const loan: Debt = {
  id: 'l',
  type: 'loan',
  name: 'Car',
  balance: 100000,
  rate: 12,
  emi: 8885,
  dueDay: 5,
};

describe('due status', () => {
  it('overdue when past this cycle and unpaid', () => {
    expect(dueInfo(loan, today)).toMatchObject({ status: 'overdue', daysLate: 2, amount: 8885 });
  });
  it('upcoming with days left', () => {
    expect(dueInfo({ ...loan, dueDay: 10 }, today)).toMatchObject({
      status: 'upcoming',
      daysLeft: 3,
    });
    expect(dueInfo({ ...loan, dueDay: 7 }, today)).toMatchObject({
      status: 'upcoming',
      daysLeft: 0,
    });
  });
  it('paid when a payment is in the cycle month; next due is next month', () => {
    const i = dueInfo({ ...loan, payments: [{ date: '2026-12-01', amount: 8885 }] }, today);
    expect(i.status).toBe('paid');
    if (i.status === 'paid') {
      expect(i.due).toEqual(new Date(2027, 0, 5));
      expect(i.paidAmount).toBe(8885);
    }
  });
  it('lump-sum debts use the due date', () => {
    const p: Debt = {
      id: 'p',
      type: 'paylater',
      name: 'Amazon',
      balance: 4000,
      dueDate: '2026-12-01',
    };
    expect(dueInfo(p, today)).toMatchObject({ status: 'overdue', daysLate: 6, amount: 4000 });
    expect(dueInfo({ ...p, dueDate: '2026-12-20' }, today)).toMatchObject({
      status: 'upcoming',
      daysLeft: 13,
    });
  });
  it('closed debts have no status', () => {
    expect(dueInfo({ ...loan, closed: true }, today).status).toBe('none');
    expect(dueInfo({ ...loan, balance: 0.4 }, today).status).toBe('none');
  });
  it('amount due by type', () => {
    expect(amountDue({ ...loan, balance: 5000 })).toBe(5000);
    expect(
      amountDue({ id: 'g', type: 'gold', name: 'g', balance: 1e5, monthlyInterest: 750 }),
    ).toBe(750);
    expect(amountDue({ id: 'c', type: 'chitty', name: 'c', balance: 1e5, instalment: 5000 })).toBe(
      5000,
    );
    expect(amountDue({ id: 'k', type: 'card', name: 'k', balance: 48200 })).toBe(48200);
  });
});

describe('payments', () => {
  it('loan: splits interest and principal, without mutating the input', () => {
    const r = applyPayment(loan, 8885, '2026-12-07');
    expect(r.payment.interest).toBe(1000);
    expect(r.debt.balance).toBeCloseTo(100000 - 7885);
    expect(loan.balance).toBe(100000);
    expect(loan.payments).toBeUndefined();
  });
  it('gold: only the amount above interest reduces the balance', () => {
    const g: Debt = { id: 'g', type: 'gold', name: 'g', balance: 100000, monthlyInterest: 750 };
    expect(applyPayment(g, 500, '2026-12-07').debt.balance).toBe(100000);
    expect(applyPayment(g, 10750, '2026-12-07').debt.balance).toBe(90000);
  });
  it('chitty: counts months and recomputes the balance', () => {
    const c: Debt = {
      id: 'c',
      type: 'chitty',
      name: 'KSFE',
      balance: 50000,
      instalment: 5000,
      totalMonths: 20,
      monthsPaid: 10,
    };
    const r = applyPayment(c, 10000, '2026-12-07');
    expect(r.debt.monthsPaid).toBe(12);
    expect(r.debt.balance).toBe(40000);
    expect(
      applyPayment({ ...c, monthsPaid: 19, balance: 5000 }, 20000, '2026-12-07').debt.monthsPaid,
    ).toBe(20);
  });
  it('closes the debt at ≤ ₹0.5', () => {
    const r = applyPayment(
      { id: 'k', type: 'card', name: 'k', balance: 1000 },
      999.6,
      '2026-12-07',
    );
    expect(r.closed).toBe(true);
    expect(r.debt).toMatchObject({ balance: 0, closed: true });
  });
  it('Mark paid records the amount due today', () => {
    const r = markPaid(loan, today);
    expect(r.payment).toMatchObject({ date: '2026-12-07', amount: 8885 });
  });
});

describe('month summary', () => {
  it('includes overdue, paid this month and upcoming this month', () => {
    const debts: Debt[] = [
      loan, // overdue
      { ...loan, id: 'b', dueDay: 20 }, // upcoming this month
      { ...loan, id: 'c', dueDay: 1, payments: [{ date: '2026-12-01', amount: 5000 }] }, // paid
      { id: 'p', type: 'paylater', name: 'p', balance: 900, dueDate: '2027-02-01' }, // next year: excluded
      { id: 'x', type: 'lent', name: 'Ravi', balance: 5000, dueDate: '2026-12-01' }, // lent: excluded
    ];
    const s = monthSummary(debts, today);
    expect(s.rows.map((r) => r.debt.id)).toEqual(['l', 'b', 'c']);
    expect(s.paidThisMonth).toBe(5000);
    expect(s.stillDue).toBe(8885 * 2);
    expect(s.totalOwed).toBe(300900);
  });
});
