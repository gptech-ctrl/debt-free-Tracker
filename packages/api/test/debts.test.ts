import { describe, expect, it } from 'vitest';
import { isDebitCard } from '@dft/core';
import {
  CARD_BILL_FIELDS,
  DEBT_FIELDS,
  debtFields,
  debtFormToRow,
  debtRecord,
  debtToForm,
  saveCardBill,
} from '../src/index';

describe('debtFormToRow', () => {
  it('requires the marked fields', () => {
    expect(debtFormToRow({ type: 'loan', name: 'SBI' })).toEqual({
      ok: false,
      error: 'err_req',
      field: 'balance',
    });
  });
  it('checks due day, rate and negatives', () => {
    const base = {
      type: 'card' as const,
      name: 'HDFC',
      limit: '100000',
      balance: '5000',
      statementDay: '20',
    };
    expect(debtFormToRow({ ...base, dueDay: '32' })).toMatchObject({ error: 'err_day' });
    expect(debtFormToRow({ ...base, dueDay: '5', rate: '61' })).toMatchObject({
      error: 'err_rate',
    });
    expect(debtFormToRow({ ...base, dueDay: '5', minDue: '-1' })).toMatchObject({
      error: 'err_neg',
    });
  });
  it('fills a loan EMI from the tenure', () => {
    const r = debtFormToRow({
      type: 'loan',
      name: 'Car',
      balance: '500000',
      rate: '9',
      tenure: '60',
      dueDay: '5',
    });
    expect(r.ok && r.row.emi).toBe(10379);
  });
  it('fills gold monthly interest as balance × rate ÷ 1200', () => {
    const r = debtFormToRow({
      type: 'gold',
      name: 'Muthoot',
      balance: '100000',
      rate: '12',
      renewalDate: '2027-06-01',
    });
    expect(r.ok && r.row.monthly_interest).toBe(1000);
  });
  it('works out a chitty balance from months left', () => {
    const r = debtFormToRow({
      type: 'chitty',
      name: 'KSFE',
      instalment: '5000',
      totalMonths: '40',
      monthsPaid: '10',
      dueDay: '10',
    });
    expect(r.ok && [r.row.balance, r.row.months_paid]).toEqual([150000, 10]);
  });
  it('cards keep the bank and the statement day', () => {
    const card = {
      type: 'card' as const,
      name: 'Regalia',
      lender: 'HDFC Bank',
      limit: '200000',
      balance: '12000',
      dueDay: '5',
    };
    const r = debtFormToRow({ ...card, statementDay: '20' });
    expect(r).toMatchObject({ ok: true, row: { lender: 'HDFC Bank', statement_day: 20 } });
    expect(debtFormToRow({ ...card, statementDay: '0' })).toMatchObject({ error: 'err_day' });
    expect(debtFormToRow({ ...card, statementDay: '32' })).toMatchObject({ error: 'err_day' });
  });
});

describe('saveCardBill', () => {
  it('sets the balance, minimum due and the statement it was for', async () => {
    const calls: unknown[] = [];
    const q = {
      update: (v: unknown) => (calls.push(v), q),
      eq: (k: string, v: unknown) => (
        calls.push([k, v]),
        Promise.resolve({ data: null, error: null })
      ),
    };
    const client = { from: (t: string) => (calls.push(t), q) } as never;
    await saveCardBill(client, 'c1', { balance: 15400, minDue: 770, statementOn: '2026-12-20' });
    expect(calls).toEqual([
      'debts',
      { balance: 15400, min_due: 770, last_bill_on: '2026-12-20' },
      ['id', 'c1'],
    ]);
  });
});

describe('the credit card form (Add = Edit)', () => {
  const card = {
    type: 'card' as const,
    name: 'Millennia',
    limit: '100000',
    statementDay: '18',
    dueDay: '5',
  };
  it('is one list: details, then the optional bill details', () => {
    expect(DEBT_FIELDS.card).toEqual([
      ['name', true],
      ['lender', false],
      ['limit', true],
      ['statementDay', true],
      ['dueDay', true],
      ['rate', false],
      ['notes', false],
      ['balance', false],
      ['minDue', false],
    ]);
    expect(debtFields('card')).toBe(DEBT_FIELDS.card);
    expect([...CARD_BILL_FIELDS]).toEqual(['balance', 'minDue']);
  });
  it('needs the statement day', () => {
    const { statementDay: _, ...old } = card;
    expect(debtFormToRow(old)).toEqual({ ok: false, error: 'err_req', field: 'statementDay' });
  });
  it('a blank current bill is 0', () => {
    const r = debtFormToRow(card);
    expect(r.ok && r.row).toMatchObject({ balance: 0, min_due: null, statement_day: 18 });
  });
  it('the minimum due cannot be more than the current bill', () => {
    expect(debtFormToRow({ ...card, balance: '500', minDue: '600' })).toEqual({
      ok: false,
      error: 'err_min',
      field: 'minDue',
    });
    const r = debtFormToRow({ ...card, balance: '500', minDue: '500' });
    expect(r.ok && r.row).toMatchObject({ balance: 500, min_due: 500 });
  });
});

describe('editing a paid-down card', () => {
  it('prefills a minimum due above the bill as the bill, so Save does not refuse it', () => {
    const row = {
      id: 'c1',
      user_id: 'u1',
      type: 'card',
      name: 'Regalia',
      balance: 300,
      min_due: 600,
      credit_limit: 200000,
      statement_day: 20,
      due_day: 5,
      closed: false,
      is_sample: false,
      created_at: '2026-01-01T00:00:00Z',
    } as never;
    const f = debtToForm(debtRecord(row, []));
    expect([f.balance, f.minDue]).toEqual(['300', '300']);
    expect(debtFormToRow(f)).toMatchObject({ ok: true, row: { balance: 300, min_due: 300 } });
  });
});

describe('credit and debit cards', () => {
  const credit = {
    type: 'card' as const,
    name: 'Salary',
    lender: 'SBI',
    limit: '5',
    balance: '9',
    minDue: '10',
    statementDay: '20',
    dueDay: '40',
  };
  it('a debit card keeps only the name, bank and notes, whatever was typed for credit', () => {
    expect(debtFields('card', 'debit').map(([k]) => k)).toEqual(['name', 'lender', 'notes']);
    expect(debtFormToRow({ ...credit, cardKind: 'debit' })).toMatchObject({
      ok: true,
      row: {
        card_kind: 'debit',
        lender: 'SBI',
        balance: 0,
        credit_limit: null,
        min_due: null,
        statement_day: null,
        due_day: null,
      },
    });
  });
  it('a card is credit unless told; other types have no kind', () => {
    const row = { ...credit, minDue: '', dueDay: '5' };
    expect(debtFormToRow(row)).toMatchObject({ row: { card_kind: 'credit' } });
    const lent = debtFormToRow({ type: 'lent', name: 'Ravi', balance: '5' });
    expect(lent).toMatchObject({ row: { card_kind: null } });
  });
  it('an unchanged edit of a card from before the kind changes nothing', () => {
    const saved = {
      type: 'card',
      name: 'Old',
      balance: 300,
      min_due: 30,
      credit_limit: 5000,
      statement_day: 20,
      due_day: 5,
      card_kind: null,
    };
    const start = debtToForm(debtRecord(saved as never, []));
    // An edit sends what differs from the row the form opened with.
    const opened = debtFormToRow(start);
    expect(opened).toMatchObject({ ok: true, row: { ...saved, card_kind: 'credit' } });
    expect(debtFormToRow({ ...start, cardKind: 'credit' })).toEqual(opened);
  });
  it('a card from before the kind opens as credit; only debit is a debit card', () => {
    const rec = (card_kind: string | null) =>
      debtRecord({ type: 'card', name: 'Old', balance: 0, card_kind } as never, []);
    expect(debtToForm(rec(null)).cardKind).toBe('credit');
    expect(debtToForm(rec('debit')).cardKind).toBe('debit');
    expect([null, 'credit', 'debit'].map((k) => isDebitCard(rec(k)))).toEqual([false, false, true]);
  });
});

describe('Others needs a description', () => {
  it('for loans and Pay Later', () => {
    const loan = { type: 'loan', name: 'A', balance: '5', rate: '1', dueDay: '5' } as const;
    const later = { type: 'paylater', name: 'A', balance: '5', dueDate: '2027-01-05' } as const;
    for (const f of [loan, later]) {
      expect(debtFormToRow({ ...f, sub: 'other', notes: '  ' })).toEqual({
        ok: false,
        error: 'err_other',
        field: 'notes',
      });
      expect(debtFormToRow({ ...f, sub: 'other', notes: 'Shop' })).toMatchObject({ ok: true });
    }
  });
});
