import { describe, expect, it } from 'vitest';
import {
  investmentRecord,
  type InvestmentPaymentRow,
  type InvestmentRecord,
  type InvestmentRow,
} from '@dft/api';
import type { Op } from '../store';
import { applyInvestmentOp } from './investments';

const stamp = { created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z' };
const invRow = (id: string, over: Partial<InvestmentRow> = {}): InvestmentRow => ({
  id,
  user_id: 'a',
  kind: 'rd',
  name: 'Post office RD',
  provider: null,
  amount: 1000,
  freq: 'monthly',
  start_date: '2026-06-10',
  tenure_years: 5,
  tenure_months: null,
  expected_return: 6.5,
  cover_amount: null,
  maturity_benefit: null,
  current_value: null,
  for_retirement: false,
  notes: null,
  track_from: '2026-06-01',
  stopped: false,
  stopped_on: null,
  is_sample: false,
  ...stamp,
  ...over,
});
const payRow = (id: string, invId: string, due: string): InvestmentPaymentRow => ({
  id,
  investment_id: invId,
  user_id: 'a',
  due_date: due,
  paid_on: due,
  amount: 1000,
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
  label: { area: 'savings', title: 'Post office RD' },
  createdAt: '2026-12-20T10:00:00Z',
  status: 'pending',
  tries: 0,
});
const server: InvestmentRecord[] = [
  investmentRecord(invRow('i1'), [payRow('p1', 'i1', '2026-11-10')]),
];
const twice = (o: Op, list = server) => {
  const once = applyInvestmentOp(list, o);
  expect(applyInvestmentOp(once, o)).toEqual(once);
  return once;
};
const mark = (id: string, due: string) =>
  op('investmentPayment.mark', {
    id,
    investmentId: 'i1',
    dueDate: due,
    amount: 1000,
    paidOn: '2026-12-20',
  });

describe('investments overlay', () => {
  it('investment.add shows the new investment with the database defaults, once', () => {
    const row = {
      kind: 'sip' as const,
      name: 'Index SIP',
      amount: 500,
      freq: 'monthly' as const,
      start_date: '2026-12-05',
      track_from: '2026-12-01',
    };
    const out = twice(op('investment.add', { id: 'i2', row }));
    expect(out).toHaveLength(2);
    expect(out[1]).toMatchObject({ id: 'i2', name: 'Index SIP', closed: false, paid: [] });
    expect(out[1]!.row).toMatchObject({ user_id: 'a', track_from: '2026-12-01', notes: null });
  });

  it('investment.update and setStopped change the row', () => {
    const out = twice(op('investment.update', { id: 'i1', patch: { name: 'RD', amount: 2000 } }));
    expect(out[0]).toMatchObject({ name: 'RD', amount: 2000, paid: ['2026-11-10'] });
    const stop = { id: 'i1', stopped: true, today: '2026-12-20' };
    expect(twice(op('investment.setStopped', stop))[0]).toMatchObject({
      closed: true,
      closedOn: '2026-12-20',
    });
    const resume = { id: 'i1', stopped: false, today: '2026-12-21' };
    expect(twice(op('investment.setStopped', resume))[0]).toMatchObject({
      closed: false,
      closedOn: null,
    });
  });

  it('mark and unmark are idempotent', () => {
    const marked = twice(mark('p2', '2026-12-10'));
    expect(marked[0]!.paid).toEqual(['2026-11-10', '2026-12-10']);
    expect(marked[0]!.paymentRows).toHaveLength(2);
    const unmarked = twice(op('investmentPayment.unmark', { id: 'p2' }), marked);
    expect(unmarked).toEqual(server);
  });

  it('investmentPayment.update changes amount and paid_on, keeps the due, and is idempotent', () => {
    const shown = twice(
      op('investmentPayment.update', { id: 'p1', amount: 4500, paidOn: '2026-11-12' }),
    );
    expect(shown[0]!.paymentRows).toEqual([
      { ...payRow('p1', 'i1', '2026-11-10'), amount: 4500, paid_on: '2026-11-12' },
    ]);
    expect(shown[0]!.paid).toEqual(['2026-11-10']);
    // A payment no longer there (deleted on another phone): nothing changes.
    expect(
      applyInvestmentOp(
        server,
        op('investmentPayment.update', { id: 'gone', amount: 1, paidOn: '2026-11-12' }),
      ),
    ).toEqual(server);
  });

  it('mark, Undo, mark again shows one payment for the due', () => {
    let list = applyInvestmentOp(server, mark('p2', '2026-12-10'));
    list = applyInvestmentOp(list, op('investmentPayment.unmark', { id: 'p2' }));
    list = applyInvestmentOp(list, mark('p3', '2026-12-10'));
    expect(list[0]!.paid).toEqual(['2026-11-10', '2026-12-10']);
  });

  it('delete, then undoDelete restores it with its payments', () => {
    const gone = twice(op('investment.delete', { id: 'i1' }));
    expect(gone).toEqual([]);
    const back = twice(
      op('investment.undoDelete', {
        id: 'i1',
        row: server[0]!.row,
        payments: server[0]!.paymentRows,
      }),
      gone,
    );
    expect(back).toEqual(server);
  });

  it('other changes leave the list alone', () => {
    expect(applyInvestmentOp(server, op('goal.delete', { id: 'g1' }))).toBe(server);
  });
});
