import { describe, expect, it } from 'vitest';
import {
  debtRecord,
  paidPreview,
  type DebtPaymentRow,
  type DebtRecord,
  type DebtRow,
} from '@dft/api';
import type { Op } from '../store';
import { applyDebtOp } from './debts';

const stamp = { created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z' };
const debtRow = (id: string, over: Partial<DebtRow> = {}): DebtRow => ({
  id,
  user_id: 'a',
  type: 'paylater',
  sub_type: null,
  name: 'Simpl',
  lender: null,
  balance: 10000,
  original_amount: 10000,
  interest_rate: 0,
  emi: null,
  tenure_months: null,
  due_day: null,
  monthly_interest: null,
  renewal_date: null,
  credit_limit: null,
  min_due: null,
  instalment: null,
  total_months: null,
  months_paid: null,
  chitty_value: null,
  prize_taken: null,
  due_date: '2027-01-05',
  notes: null,
  closed: false,
  closed_at: null,
  is_sample: false,
  split_group_id: null,
  statement_day: null,
  last_bill_on: null,
  card_kind: null,
  vehicle_id: null,
  ...stamp,
  ...over,
});
const payRow = (id: string, debtId: string, amount: number): DebtPaymentRow => ({
  id,
  debt_id: debtId,
  user_id: 'a',
  paid_on: '2026-12-02',
  amount,
  interest_part: null,
  principal_part: amount,
  months_applied: null,
  interest_due: null,
  ...stamp,
});
let seq = 0;
const op = (kind: string, payload: unknown): Op => ({
  id: `op${++seq}`,
  uid: 'a',
  seq,
  kind,
  payload,
  base: null,
  rows: [],
  creates: [],
  needs: [],
  label: { area: 'debt', title: 'Simpl' },
  createdAt: '2026-12-20T10:00:00Z',
  status: 'pending',
  tries: 0,
});
const server: DebtRecord[] = [debtRecord(debtRow('d1'), [payRow('p1', 'd1', 2000)])];
const twice = (o: Op, list = server) => {
  const once = applyDebtOp(list, o);
  expect(applyDebtOp(once, o)).toEqual(once);
  return once;
};
const record = (id: string, debtId: string, amount: number) =>
  op('debtPayment.record', { id, debtId, amount, date: '2026-12-20' });

describe('debts overlay', () => {
  it('debtPayment.record uses paidPreview and is not applied twice when the server rows already hold the payment id', () => {
    const o = record('p2', 'd1', 3000);
    const shown = twice(o);
    expect(shown[0]!.balance).toBe(7000);
    expect(shown[0]!.paymentRows.map((p) => p.id)).toEqual(['p1', 'p2']);
    const preview = paidPreview(server[0]!, 3000, '2026-12-20', 'p2');
    expect({ ...shown[0]!.row, closed_at: null }).toEqual({ ...preview.row, closed_at: null });
    // Landed: the refetched rows hold p2 and the new balance. The op is not applied again.
    const landed = [
      debtRecord(debtRow('d1', { balance: 7000 }), [
        ...server[0]!.paymentRows,
        payRow('p2', 'd1', 3000),
      ]),
    ];
    expect(applyDebtOp(landed, o)).toEqual(landed);
  });

  it('a chitty payment shows the months the server will count', () => {
    const chitty = [
      debtRecord(
        debtRow('c1', {
          type: 'chitty',
          instalment: 5000,
          total_months: 10,
          months_paid: 6,
          balance: 20000,
        }),
        [],
      ),
    ];
    const shown = twice(record('p9', 'c1', 10000), chitty);
    expect(shown[0]).toMatchObject({ balance: 10000, monthsPaid: 8 });
    expect(shown[0]!.paymentRows[0]).toMatchObject({ months_applied: 2 });
  });

  it('a payment on a debt not in the list is not shown', () => {
    expect(applyDebtOp(server, record('p2', 'dx', 100))).toEqual(server);
  });

  it('debtPayment.delete puts back what the payment took, once', () => {
    const shown = twice(op('debtPayment.delete', { id: 'p1' }));
    expect(shown[0]!.balance).toBe(12000);
    expect(shown[0]!.paymentRows).toEqual([]);
  });

  it('debtPayment.update works the balance out again, as update_debt_payment', () => {
    const shown = twice(op('debtPayment.update', { id: 'p1', amount: 12000, date: '2026-12-03' }));
    expect(shown[0]!.row).toMatchObject({ balance: 0, closed: true });
    expect(shown[0]!.paymentRows[0]).toMatchObject({
      amount: 12000,
      paid_on: '2026-12-03',
      principal_part: 12000,
    });
    const back = twice(
      op('debtPayment.update', { id: 'p1', amount: 500, date: '2026-12-03' }),
      shown,
    );
    expect(back[0]!.row).toMatchObject({ balance: 11500, closed: false, closed_at: null });
  });

  it('pay, pay in full (closes), pay again, take the closing one back: as the server would', () => {
    const base = [debtRecord(debtRow('d1', { balance: 1000, original_amount: 1000 }), [])];
    const shown = [
      record('p1', 'd1', 200), // 1000 → 800
      record('p2', 'd1', 900), // 800 → 0, closes; 800 came off
      record('p3', 'd1', 100), // stays 0; nothing came off
      op('debtPayment.delete', { id: 'p2' }), // 0 + 800, open again
    ].reduce(applyDebtOp, base);
    expect(shown[0]!.row).toMatchObject({ balance: 800, closed: false, closed_at: null });
    expect(shown[0]!.paymentRows.map((p) => [p.id, p.principal_part])).toEqual([
      ['p1', 200],
      ['p3', 0],
    ]);
  });

  it('debt.add shows a new debt last (as the list is ordered by created), once', () => {
    const shown = twice(
      op('debt.add', {
        id: 'd2',
        row: { type: 'loan', name: 'Bike loan', balance: 50000, interest_rate: 10, due_day: 5 },
      }),
    );
    expect(shown.map((d) => d.id)).toEqual(['d1', 'd2']);
    expect(shown[1]).toMatchObject({
      name: 'Bike loan',
      balance: 50000,
      originalAmount: 50000,
      closed: false,
      paymentRows: [],
    });
    expect(shown[1]!.row).toMatchObject({
      user_id: 'a',
      created_at: '2026-12-20T10:00:00Z',
      card_kind: null,
      vehicle_id: null,
    });
  });

  it('a payment on a debt added offline shows on it', () => {
    const add = op('debt.add', { id: 'd2', row: { type: 'lent', name: 'Ravi', balance: 4000 } });
    const shown = [add, record('p2', 'd2', 1500)].reduce(applyDebtOp, server);
    expect(shown[1]!.balance).toBe(2500);
  });

  it('debt.update and cardBill.save change the row, once', () => {
    const edited = twice(
      op('debt.update', { id: 'd1', patch: { name: 'Simpl later', balance: 9000 } }),
    );
    expect(edited[0]).toMatchObject({ name: 'Simpl later', balance: 9000 });
    const card = [debtRecord(debtRow('c1', { type: 'card', credit_limit: 50000, balance: 0 }), [])];
    const bill = twice(
      op('cardBill.save', {
        id: 'c1',
        bill: { balance: 12000, minDue: 600, statementOn: '2026-12-20' },
      }),
      card,
    );
    expect(bill[0]).toMatchObject({ balance: 12000, minDue: 600, lastBillOn: '2026-12-20' });
  });

  it('debt.setClosed closes and reopens, once', () => {
    const closed = twice(op('debt.setClosed', { id: 'd1', closed: true }));
    expect(closed[0]!.row).toMatchObject({ closed: true, closed_at: '2026-12-20T10:00:00Z' });
    const open = twice(op('debt.setClosed', { id: 'd1', closed: false }), closed);
    expect(open[0]!.row).toMatchObject({ closed: false, closed_at: null });
  });

  it('debt.delete removes the debt', () => {
    expect(twice(op('debt.delete', { id: 'd1' }))).toEqual([]);
  });

  it('debt.undoDelete restores the payments', () => {
    const d = server[0]!;
    const back = op('debt.undoDelete', { id: 'd1', row: d.row, payments: d.paymentRows });
    const shown = twice(back, []);
    expect(shown).toEqual(server);
    expect(shown[0]!.paymentRows.map((p) => p.id)).toEqual(['p1']);
    // Already back on the server: nothing changes.
    expect(applyDebtOp(server, back)).toEqual(server);
  });

  it('other kinds change nothing', () => {
    expect(applyDebtOp(server, op('spend.delete', { id: 's1' }))).toBe(server);
  });
});
