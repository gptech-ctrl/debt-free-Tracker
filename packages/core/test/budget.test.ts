import { describe, expect, it } from 'vitest';
import {
  type Debt,
  PRESETS,
  budgetCheck,
  bucketAmounts,
  emergencyFund,
  freedomNumber,
  splitValid,
} from '../src';

describe('budget', () => {
  it('presets total 100 and amounts follow income', () => {
    for (const p of Object.values(PRESETS)) expect(splitValid(p)).toBe(true);
    expect(splitValid({ ess: 50, fun: 5, debt: 0, goals: 25, inv: 10 })).toBe(false);
    expect(bucketAmounts(85000, PRESETS.india)).toEqual({
      ess: 42500,
      fun: 4250,
      debt: 17000,
      goals: 8500,
      inv: 12750,
    });
  });
  it('debt check: housing, EMIs, essentials and payoff budget', () => {
    const debts: Debt[] = [
      { id: 'h', type: 'loan', sub: 'home', name: 'Home', balance: 2e6, emi: 20000, rate: 8.5 },
      { id: 'c', type: 'loan', sub: 'vehicle', name: 'Car', balance: 3e5, emi: 8000, rate: 9 },
      { id: 'p', type: 'paylater', name: 'p', balance: 3000 },
    ];
    const c = budgetCheck({
      income: 85000,
      split: PRESETS.india,
      housing: null,
      essentialsSpend: 42000,
      debts,
    });
    expect(c.housing.value).toBe(20000);
    expect(c.housing.level).toBe('good'); // 23.5%
    expect(c.emis.value).toBe(28000);
    expect(c.emis.level).toBe('caution'); // 32.9%
    expect(c.essentials.level).toBe('good');
    expect(c.minimumsExHome).toBe(8000);
    expect(c.debtDiff).toBe(9000);
    expect(
      budgetCheck({ income: 85000, split: PRESETS.six, housing: 0, essentialsSpend: 0, debts })
        .hasDebtLine,
    ).toBe(false);
  });
  it('emergency fund target is 3–6 months of essentials', () => {
    const e = emergencyFund(42000, 60000, 8500);
    expect([e.targetLow, e.targetHigh]).toEqual([126000, 252000]);
    expect(e.monthsCovered).toBeCloseTo(1.43, 2);
    expect(e.monthsTo3).toBe(8);
  });
  it('freedom number = spending × 12 ÷ withdrawal rate', () => {
    const f = freedomNumber(85000, 12750, 4, 200000, 5);
    expect(f.multiplier).toBe(300);
    expect(f.target).toBe(72250 * 300);
    expect(Number.isFinite(f.months)).toBe(true);
    expect(Math.round(freedomNumber(85000, 12750, 3.5, 0, 5).multiplier)).toBe(343);
    expect(freedomNumber(85000, 0, 4, 0, 5).months).toBe(Infinity);
  });
});
