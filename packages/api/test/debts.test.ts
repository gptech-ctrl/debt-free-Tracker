import { describe, expect, it } from 'vitest';
import { debtFormToRow } from '../src/index';

describe('debtFormToRow', () => {
  it('requires the marked fields', () => {
    expect(debtFormToRow({ type: 'loan', name: 'SBI' })).toEqual({ ok: false, error: 'err_req' });
  });
  it('checks due day, rate and negatives', () => {
    const base = { type: 'card' as const, name: 'HDFC', limit: '100000', balance: '5000' };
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
});
