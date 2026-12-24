import { describe, expect, it } from 'vitest';
import { dueInfo, groupBalances, investmentSchedule, goalSchedule, expenseShares } from '@dft/core';
import {
  debtFromRow,
  debtRecord,
  editedPreview,
  paidPreview,
  unpaidPreview,
  goalFromRow,
  goalMonthsToRow,
  investmentFromRow,
  shareRows,
  spendFromRow,
  splitGroupFromRows,
  type Tables,
} from '../src';

const stamp = { created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z' };
const debtRow: Tables<'debts'> = {
  id: 'd1',
  user_id: 'u1',
  type: 'loan',
  sub_type: 'vehicle',
  name: 'Activa',
  lender: 'HDFC',
  balance: 100000,
  original_amount: 120000,
  interest_rate: 12,
  emi: 8885,
  tenure_months: 12,
  due_day: 5,
  monthly_interest: null,
  renewal_date: null,
  credit_limit: null,
  min_due: null,
  instalment: null,
  total_months: null,
  months_paid: null,
  chitty_value: null,
  prize_taken: null,
  due_date: null,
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
};

describe('debts', () => {
  it('maps a row and its payments to a core Debt', () => {
    const d = debtFromRow(debtRow, [
      {
        id: 'p2',
        debt_id: 'd1',
        user_id: 'u1',
        paid_on: '2026-12-05',
        amount: 8885,
        interest_part: 1000,
        principal_part: 7885,
        months_applied: null,
        interest_due: null,
        ...stamp,
      },
      {
        id: 'p1',
        debt_id: 'd1',
        user_id: 'u1',
        paid_on: '2026-11-05',
        amount: 8885,
        interest_part: null,
        principal_part: null,
        months_applied: null,
        interest_due: null,
        ...stamp,
      },
      {
        id: 'px',
        debt_id: 'other',
        user_id: 'u1',
        paid_on: '2026-12-01',
        amount: 1,
        interest_part: null,
        principal_part: null,
        months_applied: null,
        interest_due: null,
        ...stamp,
      },
    ]);
    expect(d).toMatchObject({
      id: 'd1',
      type: 'loan',
      sub: 'vehicle',
      balance: 100000,
      rate: 12,
      emi: 8885,
      dueDay: 5,
    });
    expect(d.payments!.map((p) => p.date)).toEqual(['2026-11-05', '2026-12-05']);
    expect(d.payments![1]).toEqual({ date: '2026-12-05', amount: 8885, interest: 1000 });
    expect(dueInfo(d, new Date(2026, 11, 7)).status).toBe('paid');
  });
});

describe('investments and goals', () => {
  it('maps stopped / track_from / paid dues', () => {
    const row: Tables<'investments'> = {
      id: 'i1',
      user_id: 'u1',
      kind: 'rd',
      name: 'RD',
      provider: 'SBI',
      amount: 5000,
      freq: 'monthly',
      start_date: '2026-12-10',
      tenure_years: 1,
      tenure_months: 0,
      expected_return: 6.5,
      cover_amount: null,
      maturity_benefit: null,
      current_value: null,
      for_retirement: false,
      notes: null,
      track_from: '2026-12-01',
      stopped: false,
      stopped_on: null,
      is_sample: false,
      ...stamp,
    };
    const x = investmentFromRow(row, [
      { investment_id: 'i1', due_date: '2026-12-10' },
      { investment_id: 'zz', due_date: '2026-12-10' },
    ]);
    expect(x).toMatchObject({
      closed: false,
      trackFrom: '2026-12-01',
      paid: ['2026-12-10'],
      tenureY: 1,
      ret: 6.5,
    });
    expect(investmentSchedule(x, new Date(2026, 11, 7))!.count).toBe(12);
  });
  it('maps goal months (stored as the 1st) to YYYY-MM and back', () => {
    const row: Tables<'goals'> = {
      id: 'g1',
      user_id: 'u1',
      name: 'House',
      category: 'house',
      monthly_amount: 3000,
      target_amount: 300000,
      start_month: '2025-12-01',
      already_saved: 0,
      need_by_month: '2030-06-01',
      savings_account: false,
      achieved: false,
      is_sample: false,
      note: null,
      ...stamp,
    };
    const g = goalFromRow(row);
    expect(g).toMatchObject({
      startMonth: '2025-12',
      needBy: '2030-06',
      bank: false,
      target: 300000,
    });
    expect(goalSchedule(g, new Date(2026, 11, 7)).required).toBe(5460);
    expect(goalMonthsToRow('2025-12', null)).toEqual({
      start_month: '2025-12-01',
      need_by_month: null,
    });
  });
});

describe('split', () => {
  it('assembles a core group from rows (Munnar sample balances)', () => {
    const m = ['you', 'rahul', 'anu', 'joseph'];
    const eq = (eid: string, ids: string[]) =>
      ids.map((id) => ({ expense_id: eid, member_id: id, value: 1 }));
    const g = splitGroupFromRows({
      members: m.map((id) => ({ id })),
      expenses: [
        { id: 'e1', amount: 12000, paid_by: 'anu', mode: 'equal' },
        { id: 'e2', amount: 3200, paid_by: 'you', mode: 'equal' },
        { id: 'e3', amount: 2400, paid_by: 'rahul', mode: 'equal' },
        { id: 'e4', amount: 3000, paid_by: 'joseph', mode: 'shares' },
      ],
      shares: [
        ...eq('e1', m),
        ...eq('e2', m),
        ...eq('e3', ['you', 'rahul', 'anu']),
        { expense_id: 'e4', member_id: 'you', value: 1 },
        { expense_id: 'e4', member_id: 'rahul', value: 1 },
        { expense_id: 'e4', member_id: 'anu', value: 1 },
        { expense_id: 'e4', member_id: 'joseph', value: 2 },
      ],
      settlements: [{ id: 's1', from_member: 'rahul', to_member: 'anu', amount: 1000 }],
    });
    expect(groupBalances(g)).toEqual({ you: -2000, rahul: -1800, anu: 5800, joseph: -2000 });
  });
  it('builds share rows with core amounts', () => {
    const parts = { a: 1, b: 1, c: 1 };
    const rows = shareRows(
      'e1',
      parts,
      expenseShares({ amount: 100, split: { mode: 'equal', parts } }, ['a', 'b', 'c']),
    );
    expect(rows.map((r) => r.share_amount)).toEqual([33.33, 33.33, 33.34]);
    expect(rows[0]).toMatchObject({ expense_id: 'e1', member_id: 'a', value: 1 });
  });
});

describe('paidPreview / unpaidPreview (as record_debt_payment / delete_debt_payment)', () => {
  const rec = (over: Partial<Tables<'debts'>> = {}) => debtRecord({ ...debtRow, ...over }, []);
  it('shows the payment and the new balance before the server answers', () => {
    const d = rec();
    const p = paidPreview(d, 8885, '2026-12-05', 'p1');
    expect(p.balance).toBe(92115);
    expect(p.paymentRows).toEqual([
      expect.objectContaining({
        id: 'p1',
        debt_id: 'd1',
        user_id: 'u1',
        paid_on: '2026-12-05',
        amount: 8885,
        interest_part: 1000,
        principal_part: 7885,
        months_applied: null,
        interest_due: 1000,
      }),
    ]);
    expect(p.row.closed).toBe(false);
    expect(d.paymentRows).toHaveLength(0); // the original is untouched
  });
  it('principal part is what came off the balance, so an overpay that closes reverses exactly', () => {
    const p = paidPreview(rec({ type: 'paylater', balance: 1000.4 }), 1500, '2026-12-05', 'p1');
    expect(p.balance).toBe(0);
    expect(p.row.closed).toBe(true);
    expect(p.row.closed_at).not.toBeNull();
    expect(p.paymentRows[0]).toMatchObject({ principal_part: 1000.4, interest_part: null });
    const back = unpaidPreview(p, 'p1');
    expect(back.balance).toBe(1000.4);
    expect(back.row.closed).toBe(false);
    expect(back.row.closed_at).toBeNull();
    expect(back.paymentRows).toHaveLength(0);
  });
  it('rounds first, then a balance of 0.5 or less is zero', () => {
    const p = paidPreview(rec({ type: 'card', balance: 1000.503 }), 1000, '2026-12-05', 'p1');
    expect(p.balance).toBe(0);
    expect(p.paymentRows[0]!.principal_part).toBe(1000.5);
  });
  it('chitty: counts the months it paid and takes back exactly those', () => {
    const chitty = rec({
      type: 'chitty',
      balance: 20000,
      instalment: 5000,
      total_months: 10,
      months_paid: 6,
      interest_rate: 0,
    });
    const p = paidPreview(chitty, 15000, '2026-12-05', 'p1');
    expect(p.row.months_paid).toBe(9);
    expect(p.balance).toBe(5000);
    expect(p.paymentRows[0]).toMatchObject({ months_applied: 3, principal_part: null });
    const full = paidPreview(p, 15000, '2026-12-06', 'p2'); // clamped at 10
    expect(full.paymentRows[1]).toMatchObject({ months_applied: 1 });
    expect(full.row.closed).toBe(true);
    const back = unpaidPreview(full, 'p1');
    expect(back.row.months_paid).toBe(7);
    expect(back.balance).toBe(15000);
    expect(back.row.closed).toBe(false); // the balance is above 0.5 again: open again
  });
  it('a payment that is not there changes nothing', () => {
    const d = rec();
    expect(unpaidPreview(d, 'nope')).toBe(d);
  });
  it('editedPreview: the payment and debt as update_debt_payment leaves them', () => {
    const d = paidPreview(rec({ type: 'paylater', balance: 1000 }), 400, '2026-12-05', 'p1');
    const e = editedPreview(d, 'p1', 1500, '2026-12-06');
    expect(e.balance).toBe(0);
    expect(e.row.closed).toBe(true);
    expect(e.row.closed_at).not.toBeNull();
    expect(e.paymentRows).toEqual([
      expect.objectContaining({
        id: 'p1',
        amount: 1500,
        paid_on: '2026-12-06',
        principal_part: 1000,
        interest_part: null,
      }),
    ]);
    const back = editedPreview(e, 'p1', 300, '2026-12-06');
    expect(back.balance).toBe(700);
    expect(back.row.closed).toBe(false);
    expect(back.row.closed_at).toBeNull();
    expect(back.paymentRows[0]).toMatchObject({ amount: 300, principal_part: 300 });
  });
  it('editedPreview: a loan counts the interest that was due again (₹100 typo → ₹10,000)', () => {
    const typo = paidPreview(rec(), 100, '2026-12-05', 'p1'); // 1000 due, all 100 interest
    expect(typo.paymentRows[0]).toMatchObject({ interest_part: 100, interest_due: 1000 });
    const e = editedPreview(typo, 'p1', 10000, '2026-12-05');
    expect(e.balance).toBe(91000);
    expect(e.paymentRows[0]).toMatchObject({
      interest_part: 1000,
      principal_part: 9000,
      interest_due: 1000,
    });
  });
  it('editedPreview: a loan keeps its interest; a chitty counts months again', () => {
    const loan = paidPreview(rec(), 8885, '2026-12-05', 'p1'); // 1000 interest, 7885 principal
    const e = editedPreview(loan, 'p1', 10000, '2026-12-05');
    expect(e.balance).toBe(91000);
    expect(e.paymentRows[0]).toMatchObject({ interest_part: 1000, principal_part: 9000 });
    const chitty = rec({
      type: 'chitty',
      balance: 20000,
      instalment: 5000,
      total_months: 10,
      months_paid: 6,
      interest_rate: 0,
    });
    const c = editedPreview(
      paidPreview(chitty, 15000, '2026-12-05', 'p1'),
      'p1',
      5000,
      '2026-12-05',
    );
    expect(c.row.months_paid).toBe(7);
    expect(c.balance).toBe(15000);
    expect(c.paymentRows[0]).toMatchObject({ months_applied: 1, principal_part: null });
  });
  it('editedPreview: a payment that is not there changes nothing', () => {
    const d = rec();
    expect(editedPreview(d, 'nope', 10, '2026-12-05')).toBe(d);
  });
});

describe('cards and paid-from', () => {
  it('maps the statement day, last bill and the date the card was added', () => {
    const d = debtFromRow({
      ...debtRow,
      type: 'card',
      statement_day: 20,
      last_bill_on: '2026-11-20',
    });
    expect(d).toMatchObject({
      statementDay: 20,
      lastBillOn: '2026-11-20',
      createdAt: '2026-12-01',
    });
  });
  it('dates a card by the day it was added in India, not in UTC', () => {
    // 02:00 IST on the 17th is 20:30 UTC on the 16th.
    const d = debtFromRow({ ...debtRow, created_at: '2026-12-16T20:30:00+00:00' });
    expect(d.createdAt).toBe('2026-12-17');
  });
  it('does not throw on a row without created_at (old backups, partial selects)', () => {
    const row = { ...debtRow } as Partial<typeof debtRow>;
    delete row.created_at;
    expect(debtFromRow(row as typeof debtRow).createdAt).toBeUndefined();
  });
  it('maps what paid for a spend', () => {
    const row = {
      id: 'e1',
      user_id: 'u1',
      amount: 500,
      jar: 'wants',
      category: 'tea',
      note: null,
      spent_on: '2026-12-10',
      paid_with: 'c1',
      tab_id: null,
      event_id: null,
      split_expense_id: null,
      ...stamp,
    };
    expect(spendFromRow(row).paidWith).toBe('c1');
    expect(spendFromRow({ ...row, paid_with: null }).paidWith).toBeNull();
  });
});
