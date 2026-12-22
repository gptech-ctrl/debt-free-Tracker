import { describe, expect, it } from 'vitest';
import type { DftClient } from '../src/client';
import {
  applyBudgetChange,
  goalFormToRow,
  investmentFormToRow,
  newGoalForm,
  newInvestmentForm,
  patchBudget,
  sampleWealth,
  withTrackFrom,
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
    expect(investmentFormToRow({ ...f, amount: '' })).toMatchObject({ error: 'err_req' });
    expect(investmentFormToRow({ ...f, ret: '45' })).toMatchObject({ error: 'err_rate' });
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
      note: '',
    });
    expect(r.ok && r.row).toMatchObject({
      start_month: '2026-12-01',
      need_by_month: '2027-08-01',
      already_saved: 0,
    });
  });
  it('a goal under Others needs a description; other categories keep none', () => {
    const f = {
      ...newGoalForm('2026-12'),
      name: 'Gift',
      monthly: '100',
      target: '1000',
      cat: 'other' as const,
    };
    expect(goalFormToRow({ ...f, note: '  ' })).toEqual({
      ok: false,
      error: 'err_other',
      field: 'note',
    });
    expect(goalFormToRow({ ...f, note: ' For Amma ' })).toMatchObject({
      row: { note: 'For Amma' },
    });
    expect(goalFormToRow({ ...f, cat: 'travel', note: 'Old' })).toMatchObject({
      row: { note: null },
    });
  });
  it('rounds amounts to paise, as the database stores them', () => {
    const inv = investmentFormToRow({
      ...newInvestmentForm('lic', '2026-12-07'),
      name: 'LIC',
      amount: '1000.556',
      cover: '500000.004',
      maturity: '950000.126',
    });
    expect(inv.ok && inv.row).toMatchObject({
      amount: 1000.56,
      cover_amount: 500000,
      maturity_benefit: 950000.13,
    });
    const sip = investmentFormToRow({
      ...newInvestmentForm('sip', '2026-12-07'),
      name: 'SIP',
      amount: '500',
      ret: '12.345',
      currentValue: '1234.567',
    });
    expect(sip.ok && sip.row).toMatchObject({ expected_return: 12.35, current_value: 1234.57 });
    const g = goalFormToRow({
      name: 'Trip',
      cat: 'travel',
      monthly: '5000.006',
      target: '60000.994',
      startMonth: '2026-12',
      saved: '10.111',
      needBy: '',
      bank: true,
      note: '',
    });
    expect(g.ok && g.row).toMatchObject({
      monthly_amount: 5000.01,
      target_amount: 60000.99,
      already_saved: 10.11,
    });
  });
  it('sample wealth: 9 investments and 5 goals, all sample', () => {
    const s = sampleWealth(new Date(2026, 11, 7));
    expect(s.investments).toHaveLength(9);
    expect(s.goals).toHaveLength(5);
    expect([...s.investments, ...s.goals].every((x) => x.is_sample)).toBe(true);
  });
});

describe('withTrackFrom', () => {
  it('tracks dues from the month it was added, as the server default would (UTC month)', () => {
    const row = {
      kind: 'rd' as const,
      name: 'RD',
      amount: 1000,
      freq: 'monthly' as const,
      start_date: '2026-06-05',
    };
    // Added 31 Dec, sent 2 Jan: December's dues must stay.
    expect(withTrackFrom(row, new Date('2026-12-31T18:00:00Z'))).toEqual({
      ...row,
      track_from: '2026-12-01',
    });
  });
});

describe('spend budget changes', () => {
  const gym = { id: 'g', name: 'Gym', jar: 'wants' as const, monthly: 1500 };
  const milk = { id: 'm', name: 'Milk', jar: 'needs' as const, monthly: 900 };

  it('adds, changes and removes one fund by id, keeping the others', () => {
    const b = { income: 30000, funds: [gym] };
    const added = applyBudgetChange(b, { fund: { id: 'm', value: milk } });
    expect(added).toEqual({ income: 30000, funds: [gym, milk] });
    expect(applyBudgetChange(added, { fund: { id: 'm', value: milk } })).toEqual(added);
    const more = { ...milk, monthly: 1200 };
    expect(applyBudgetChange(added, { fund: { id: 'm', value: more } }).funds).toEqual([gym, more]);
    expect(applyBudgetChange(added, { fund: { id: 'g', value: null } }).funds).toEqual([milk]);
    expect(applyBudgetChange({}, { fund: { id: 'g', value: null } })).toEqual({ funds: [] });
  });

  it('sets plain fields without touching the funds', () => {
    const b = { income: 30000, salary_day: 1, funds: [gym] };
    expect(applyBudgetChange(b, { set: { salary_day: 7 } })).toEqual({ ...b, salary_day: 7 });
    expect(applyBudgetChange(b, {})).toEqual(b);
  });

  it('patchBudget reads the budget as it is now and writes it back with the one change', async () => {
    const writes: unknown[] = [];
    const chain = (data: unknown) => {
      const q: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'maybeSingle']) q[m] = () => q;
      q.update = (v: unknown) => (writes.push(v), q);
      q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(ok);
      return q;
    };
    const client = {
      from: () => chain({ budget: { income: 30000, funds: [gym] } }),
    } as unknown as DftClient;
    await patchBudget(client, 'u1', { fund: { id: 'm', value: milk } });
    expect(writes).toEqual([{ budget: { income: 30000, funds: [gym, milk] } }]);
  });
});
