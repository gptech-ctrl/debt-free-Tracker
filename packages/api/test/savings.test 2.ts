import { describe, expect, it } from 'vitest';
import {
  goalFormToRow,
  investmentFormToRow,
  newInvestmentForm,
  sampleWealth,
} from '../src/savings';

describe('savings forms', () => {
  it('new investment defaults follow the kind', () => {
    expect(newInvestmentForm('ppf', '2026-12-07')).toMatchObject({
      freq: 'yearly',
      ret: '7.1',
      forRet: true,
    });
    expect(newInvestmentForm('fd', '2026-12-07').freq).toBe('once');
    expect(newInvestmentForm('term', '2026-12-07')).toMatchObject({ freq: 'yearly', ret: '' });
  });
  it('validates and maps an investment', () => {
    const f = {
      ...newInvestmentForm('rd', '2026-12-07'),
      name: 'RD',
      amount: '1000',
      tenureY: '5',
    };
    const r = investmentFormToRow(f);
    expect(r.ok && r.row).toMatchObject({
      kind: 'rd',
      amount: 1000,
      tenure_years: 5,
      expected_return: 6.5,
      cover_amount: null,
    });
    expect(investmentFormToRow({ ...f, amount: '' })).toEqual({ ok: false, error: 'err_req' });
    expect(investmentFormToRow({ ...f, ret: '45' })).toEqual({ ok: false, error: 'err_rate' });
  });
  it('maps a goal with months stored as the 1st', () => {
    const r = goalFormToRow({
      name: 'Trip',
      cat: 'travel',
      monthly: '5000',
      target: '60000',
      startMonth: '2026-12',
      saved: '',
      needBy: '2027-08',
      bank: true,
    });
    expect(r.ok && r.row).toMatchObject({
      start_month: '2026-12-01',
      need_by_month: '2027-08-01',
      already_saved: 0,
    });
  });
  it('sample wealth: 9 investments and 5 goals, all sample', () => {
    const s = sampleWealth(new Date(2026, 11, 7));
    expect(s.investments).toHaveLength(9);
    expect(s.goals).toHaveLength(5);
    expect([...s.investments, ...s.goals].every((x) => x.is_sample)).toBe(true);
  });
});
