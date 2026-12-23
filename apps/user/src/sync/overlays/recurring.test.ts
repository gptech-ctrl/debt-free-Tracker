import { describe, expect, it } from 'vitest';
import type { OpKind, OpPayloads, RecurringBill } from '@dft/api';
import type { Op } from '../store';
import { applyBillOp } from './recurring';
import { applySpendOp } from './spends';

const at = '2026-12-01T00:00:00Z';
const fields = {
  kind: 'rent' as const,
  name: 'Flat rent',
  details: null,
  amount: 15000,
  every_months: 1 as const,
  start_date: '2026-12-05',
};
const rent: RecurringBill = {
  id: 'r1',
  user_id: 'a',
  project_id: null,
  ...fields,
  paid_count: 2,
  last_entry: null,
  event_id: null,
  tab_id: null,
  created_at: at,
  updated_at: at,
};
const op = <K extends OpKind>(kind: K, payload: OpPayloads[K]): Op => ({
  id: 'op1',
  uid: 'a',
  seq: 1,
  kind,
  payload,
  base: null,
  rows: [],
  creates: [],
  needs: [],
  label: { area: 'spend', title: 'Rent' },
  createdAt: at,
  status: 'pending',
  tries: 0,
});
/** Applied twice, as while a landed change is refetched: must show the same. */
const twice = (o: Op, list = [rent]) => {
  const once = applyBillOp(list, o);
  expect(applyBillOp(once, o)).toEqual(once);
  return once;
};
const pay = {
  id: 'r1',
  projectId: null,
  paidCount: 2,
  entry: 'e1',
  amount: 15500,
  paidOn: '2026-12-05',
  kind: 'rent' as const,
  name: 'Flat rent',
};

describe('bills overlay', () => {
  it("a new bill shows at once: mine, or the project's", () => {
    const add = (project_id: string | null) =>
      twice(op('bill.add', { bill: { ...fields, id: 'r2', project_id } }))[1];
    expect(add(null)).toMatchObject({ ...fields, id: 'r2', user_id: 'a', paid_count: 0 });
    expect(add('p1')).toMatchObject({ project_id: 'p1', user_id: null });
  });
  it('an edit keeps the count unless the date or frequency changes', () => {
    const edit = (patch: object) =>
      twice(op('bill.edit', { id: 'r1', projectId: null, patch: { ...fields, ...patch } }))[0];
    expect(edit({ amount: 16000 })).toMatchObject({ amount: 16000, paid_count: 2 });
    expect(edit({ start_date: '2027-01-01' })).toMatchObject({ paid_count: 0 });
    expect(edit({ every_months: 3 })).toMatchObject({ paid_count: 0 });
  });
  it('a deleted bill goes', () => {
    expect(twice(op('bill.delete', { id: 'r1', projectId: null }))).toEqual([]);
  });
  it('paid moves on once and keeps the amount; undo puts both back', () => {
    const paid = twice(op('bill.pay', pay));
    expect(paid[0]).toMatchObject({ paid_count: 3, amount: 15500 });
    expect(twice(op('bill.unpay', { ...pay, amount: 15000 }), paid)).toEqual([rent]);
    // Another phone's payment since: a late undo leaves the bill as it is.
    const other = [{ ...paid[0]!, last_entry: 'e2' }];
    expect(twice(op('bill.unpay', pay), other)).toEqual(other);
  });
  it('paid shows my spend at once: Rent for rent, Bills for the rest; undo takes it off', () => {
    const spend = applySpendOp([], op('bill.pay', pay));
    expect(spend).toEqual([
      {
        id: 'e1',
        amount: 15500,
        jar: 'needs',
        category: 'rent',
        note: 'Flat rent',
        spentOn: '2026-12-05',
        paidWith: null,
        tabId: null,
        eventId: null,
      },
    ]);
    expect(applySpendOp([], op('bill.pay', { ...pay, kind: 'water' }))[0]!.category).toBe('bills');
    expect(applySpendOp(spend, op('bill.unpay', pay))).toEqual([]);
    const project = { ...pay, projectId: 'p1', paidBy: 'me', payId: 'bp1' };
    expect(applySpendOp([], op('bill.pay', project))).toEqual([]);
  });
});
