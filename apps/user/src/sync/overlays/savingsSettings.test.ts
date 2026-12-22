import { describe, expect, it } from 'vitest';
import {
  BUDGET_DEFAULTS,
  NPV_DEFAULTS,
  RETIREMENT_SETTINGS_DEFAULTS,
  type SavingsSettings,
} from '@dft/api';
import type { Op } from '../store';
import { applySavingsSettingsOp, takeOverSettingsSave } from './savingsSettings';

const op = (kind: string, payload: unknown): Op => ({
  id: 'op1',
  uid: 'a',
  seq: 1,
  kind,
  payload,
  base: null,
  rows: [],
  creates: [],
  needs: [],
  label: { area: 'savings', title: 'Budget' },
  createdAt: '2026-12-20T10:00:00Z',
  status: 'pending',
  tries: 0,
});
const server: SavingsSettings = {
  budget: BUDGET_DEFAULTS,
  retirement: RETIREMENT_SETTINGS_DEFAULTS,
  npv: NPV_DEFAULTS,
  lastTab: null,
};

describe('savings settings overlay', () => {
  it('savingsSettings.save shows the saved parts and the last tab, once', () => {
    const budget = { ...BUDGET_DEFAULTS, income: 45000 };
    const o = op('savingsSettings.save', {
      userId: 'a',
      patch: { budget, last_savings_tab: 'budget' },
    });
    const once = applySavingsSettingsOp(server, o);
    expect(once).toEqual({ ...server, budget, lastTab: 'budget' });
    expect(applySavingsSettingsOp(once, o)).toEqual(once);
  });

  it('budget.save changes one fund by id and the plain fields, once', () => {
    const gym = { id: 'g', name: 'Gym', jar: 'wants' as const, monthly: 1500 };
    const milk = { id: 'm', name: 'Milk', jar: 'needs' as const, monthly: 900 };
    const s = { ...server, budget: { ...BUDGET_DEFAULTS, funds: [gym] } };
    const twice = (d: SavingsSettings, o: Op) => {
      const once = applySavingsSettingsOp(d, o);
      expect(applySavingsSettingsOp(once, o)).toEqual(once);
      return once;
    };
    const added = twice(s, op('budget.save', { userId: 'a', fund: { id: 'm', value: milk } }));
    expect(added.budget.funds).toEqual([gym, milk]);
    const gone = twice(added, op('budget.save', { userId: 'a', fund: { id: 'g', value: null } }));
    expect(gone.budget.funds).toEqual([milk]);
    const day = twice(gone, op('budget.save', { userId: 'a', set: { salary_day: 7 } }));
    expect(day.budget).toEqual({ ...BUDGET_DEFAULTS, funds: [milk], salary_day: 7 });
    expect(day.retirement).toBe(server.retirement);
  });

  it('savingsSettings.save of a whole budget leaves the funds shown as they are', () => {
    const gym = { id: 'g', name: 'Gym', jar: 'wants' as const, monthly: 1500 };
    const s = { ...server, budget: { ...BUDGET_DEFAULTS, funds: [gym] } };
    const old = { ...BUDGET_DEFAULTS, income: 45000, funds: [] };
    const o = op('savingsSettings.save', { userId: 'a', patch: { budget: old } });
    const once = applySavingsSettingsOp(s, o);
    expect(once.budget).toEqual({ ...BUDGET_DEFAULTS, income: 45000, funds: [gym] });
    expect(applySavingsSettingsOp(once, o)).toEqual(once);
  });

  it('other changes leave the settings alone', () => {
    expect(applySavingsSettingsOp(server, op('plan.save', {}))).toBe(server);
  });
});

describe('takeOverSettingsSave', () => {
  const save = (id: string, patch: object, o: Partial<Op> = {}): Op => ({
    ...op('savingsSettings.save', { userId: 'a', patch }),
    id,
    ...o,
  });

  it('a new save takes over a pending one, keeping the parts it does not change', () => {
    const ops = [save('old', { budget: BUDGET_DEFAULTS, last_savings_tab: 'budget' })];
    expect(takeOverSettingsSave(ops, 'a', { last_savings_tab: 'retire' })).toEqual({
      replaces: 'old',
      patch: { budget: BUDGET_DEFAULTS, last_savings_tab: 'retire' },
    });
  });

  it('leaves a save being sent, a refused one, another user and other kinds alone', () => {
    const ops = [
      save('s', { npv: NPV_DEFAULTS }, { status: 'sending' }),
      save('r', { npv: NPV_DEFAULTS }, { status: 'refused' }),
      save('b', { npv: NPV_DEFAULTS }, { uid: 'b' }),
      { ...op('plan.save', {}), id: 'p' },
    ];
    expect(takeOverSettingsSave(ops, 'a', { last_savings_tab: 'npv' })).toEqual({
      patch: { last_savings_tab: 'npv' },
    });
  });
});
