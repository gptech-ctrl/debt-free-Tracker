import { describe, expect, it } from 'vitest';
import {
  type Debt,
  amountDue,
  applyPayment,
  applyPaymentEdit,
  dueInfo,
  markPaid,
  monthSummary,
} from '../src';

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

describe('applyPaymentEdit (agrees with update_debt_payment / delete_debt_payment)', () => {
  const loan90: Debt = { id: 'l', type: 'loan', name: 'Loan', balance: 90000, rate: 9 };
  const loanPay = { amount: 10000, interest: 750, principal: 9250 };
  it('loan: interest kept, the rest comes off the balance as it was before the payment', () => {
    expect(applyPaymentEdit(loan90, loanPay, 12000)).toEqual({
      balance: 88000,
      monthsPaid: null,
      closed: false,
      interest: 750,
      principal: 11250,
      monthsApplied: null,
    });
  });
  it('loan: a delete (next = 0) puts the principal back', () => {
    expect(applyPaymentEdit(loan90, loanPay, 0)).toMatchObject({
      balance: 99250,
      closed: false,
      interest: null,
      principal: null,
    });
  });
  it('loan: an edit below the interest is all interest', () => {
    expect(applyPaymentEdit(loan90, loanPay, 500)).toMatchObject({
      balance: 99250,
      interest: 500,
      principal: 0,
    });
  });
  it('loan: an edit just below the interest never puts money back on (100.6 vs 1000)', () => {
    expect(
      applyPaymentEdit(loan90, { amount: 10000, interest: 1000, principal: 9000 }, 100.6),
    ).toMatchObject({ balance: 99000, interest: 101, principal: 0 });
  });
  const chit: Debt = {
    id: 'c',
    type: 'chitty',
    name: 'Chit',
    balance: 75000,
    instalment: 5000,
    totalMonths: 20,
    monthsPaid: 5,
  };
  it('chitty: a 2-month payment edited to one instalment', () => {
    expect(
      applyPaymentEdit(chit, { amount: 10000, interest: null, principal: null }, 5000),
    ).toEqual({
      balance: 80000,
      monthsPaid: 4,
      closed: false,
      interest: null,
      principal: null,
      monthsApplied: 1,
    });
  });
  it('chitty: a delete takes its months off', () => {
    expect(
      applyPaymentEdit(chit, { amount: 10000, interest: null, principal: null }, 0),
    ).toMatchObject({ balance: 85000, monthsPaid: 3, monthsApplied: null });
  });
  it('chitty: the months the payment really added (months_applied) are what come off', () => {
    const full = { ...chit, balance: 0, monthsPaid: 20, closed: true };
    expect(
      applyPaymentEdit(full, { amount: 5000, interest: null, principal: null, months: 0 }, 0),
    ).toMatchObject({ balance: 0, monthsPaid: 20, closed: true });
  });
  it('card paid more than it owed: a delete puts the whole old principal back and reopens', () => {
    const card: Debt = { id: 'k', type: 'card', name: 'Card', balance: 0, closed: true };
    expect(applyPaymentEdit(card, { amount: 12000, interest: null, principal: null }, 0)).toEqual({
      balance: 12000,
      monthsPaid: null,
      closed: false,
      interest: null,
      principal: null,
      monthsApplied: null,
    });
  });
  it('pay later: an edit that covers the rest closes it', () => {
    const pl: Debt = { id: 'p', type: 'paylater', name: 'Later', balance: 600 };
    expect(applyPaymentEdit(pl, { amount: 400, interest: null, principal: 400 }, 1000)).toEqual({
      balance: 0,
      monthsPaid: null,
      closed: true,
      interest: null,
      principal: 1000,
      monthsApplied: null,
    });
  });
  it('a debt closed by hand with money left stays closed', () => {
    const d: Debt = { id: 'h', type: 'card', name: 'Hand', balance: 5000, closed: true };
    expect(applyPaymentEdit(d, { amount: 100, interest: null, principal: 100 }, 200)).toMatchObject(
      { balance: 4900, closed: true, principal: 200 },
    );
  });
  describe('recounts interest from the interest that was due (interest_due)', () => {
    // ₹1,000 interest due on 100000 at 12%; ₹100 recorded by mistake took nothing off.
    const due = { amount: 100, interest: 100, principal: 0, interestDue: 1000 };
    const big: Debt = { id: 'l', type: 'loan', name: 'Loan', balance: 100000, rate: 12 };
    it('₹100 edited to ₹10,000: interest 1,000 and principal 9,000, as if typed right', () => {
      expect(applyPaymentEdit(big, due, 10000)).toMatchObject({
        balance: 91000,
        interest: 1000,
        principal: 9000,
      });
      expect(applyPayment(big, 10000, '2026-12-07').debt.balance).toBe(91000);
    });
    it('edited down below the interest due: all of it is interest', () => {
      const paid = { amount: 10000, interest: 1000, principal: 9000, interestDue: 1000 };
      expect(applyPaymentEdit({ ...big, balance: 91000 }, paid, 500)).toMatchObject({
        balance: 100000,
        interest: 500,
        principal: 0,
      });
    });
    it('down and back up again: the balance comes back to where it was', () => {
      const paid = { amount: 1000, interest: 600, principal: 400, interestDue: 600 };
      const d0: Debt = {
        id: 'g',
        type: 'gold',
        name: 'Gold',
        balance: 50000,
        monthlyInterest: 600,
      };
      const down = applyPaymentEdit(d0, paid, 500);
      expect(down).toMatchObject({ balance: 50400, interest: 500, principal: 0 });
      const up = applyPaymentEdit(
        { ...d0, balance: down.balance },
        { amount: 500, interest: down.interest, principal: down.principal, interestDue: 600 },
        1000,
      );
      expect(up).toMatchObject({ balance: 50000, interest: 600, principal: 400 });
    });
    it('a payment recorded now keeps the interest that was due', () => {
      expect(applyPayment(big, 100, '2026-12-07').payment).toMatchObject({
        interest: 100,
        interestDue: 1000,
      });
    });
  });
  it('under 50 paise left counts as paid off', () => {
    const d: Debt = { id: 'x', type: 'card', name: 'Cents', balance: 400.4 };
    expect(
      applyPaymentEdit(d, { amount: 600, interest: null, principal: 600 }, 1000),
    ).toMatchObject({ balance: 0, closed: true, principal: 1000.4 });
  });
});
