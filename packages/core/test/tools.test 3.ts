import { describe, expect, it } from 'vitest';
import {
  PRESETS,
  hikeSplit,
  jarAmounts,
  jarPercents,
  loanPayoff,
  moneyRules,
  splitValid,
  yearlyCost,
} from '../src';

const ym = (d: Date | null) => (d ? `${d.getFullYear()}-${d.getMonth() + 1}` : null);

describe('salary jars', () => {
  it('₹30,000 on the jars split → 15,000 / 9,000 / 6,000', () => {
    expect(splitValid(PRESETS.jars)).toBe(true);
    expect(jarPercents(PRESETS.jars)).toEqual({ needs: 50, wants: 30, savings: 20 });
    expect(jarAmounts(30000, PRESETS.jars)).toEqual({ needs: 15000, wants: 9000, savings: 6000 });
  });
  it('savings counts debt payoff, goals and investing; jars always add up to income', () => {
    expect(jarAmounts(85000, PRESETS.india)).toEqual({ needs: 42500, wants: 4250, savings: 38250 });
    const j = jarAmounts(33333, PRESETS.jars);
    expect(j.needs + j.wants + j.savings).toBe(33333);
    expect(jarAmounts(0, PRESETS.jars)).toEqual({ needs: 0, wants: 0, savings: 0 });
    expect(jarAmounts(-5, PRESETS.jars)).toEqual({ needs: 0, wants: 0, savings: 0 });
  });
});

describe('six money rules', () => {
  it('match the reel multipliers', () => {
    const r = moneyRules(100000);
    expect(r.essentials).toBe(50000);
    expect(r.fun).toBe(5000);
    expect(r.rentCap).toBe(35000);
    expect(r.invest).toBe(20000);
    expect(r.emergency).toBe(150000); // expenses default to essentials × 3
    expect(r.freedom).toBe(80000 * 300); // spending (income − investing) × 300 at 4%
    expect(Number.isFinite(r.freedomMonths)).toBe(true);
    expect(moneyRules(100000, { expenses: 40000 }).emergency).toBe(120000);
    expect(moneyRules(0).freedomMonths).toBe(Infinity);
  });
});

describe('loan payoff (the bike loan reel)', () => {
  const today = new Date(2026, 11, 16);
  const p = loanPayoff(48600, 11, 1809, 3500, 10000, today);
  it('₹48,600 at 11% with ₹1,809 EMI: 31 EMIs, about ₹7,450 interest', () => {
    expect(p.now.months).toBe(31);
    expect(Math.round(p.now.interest)).toBeGreaterThan(7300);
    expect(Math.round(p.now.interest)).toBeLessThan(7600);
    expect(ym(p.now.freeBy)).toBe('2029-6');
  });
  it('₹3,500 extra a month finishes about 21 months sooner', () => {
    expect(p.extra.months).toBe(10);
    expect(ym(p.extra.freeBy)).toBe('2027-9');
    expect(p.monthsSavedExtra).toBe(21);
    expect(p.interestSavedExtra).toBeGreaterThan(0);
  });
  it('a ₹10,000 prepayment cuts 7 EMIs', () => {
    expect(p.monthsSavedLump).toBe(7);
  });
  it('handles never, zero and paid-off loans', () => {
    const n = loanPayoff(100000, 24, 1000, 0, 0, today);
    expect(n.now.months).toBe(Infinity);
    expect(n.now.freeBy).toBeNull();
    expect(n.monthsSavedExtra).toBe(0);
    expect(loanPayoff(0, 11, 1809, 0, 0, today).now.months).toBe(0);
    expect(loanPayoff(5000, 11, 1809, 0, 99999, today).lump.months).toBe(0);
  });
});

describe('small expenses and salary hike', () => {
  it('₹15 tea twice a day is ₹10,950 a year', () => {
    expect(yearlyCost(15, 2, 'day')).toBe(10950);
    expect(yearlyCost(500, 1, 'week')).toBe(26000);
    expect(yearlyCost(199, 1, 'month')).toBe(2388);
    expect(yearlyCost(-1, 2, 'day')).toBe(0);
  });
  it('raise goes to savings first', () => {
    expect(hikeSplit(30000, 35000, 50, 20)).toEqual({
      raise: 5000,
      toSavings: 2500,
      toLifestyle: 2500,
      savingsBefore: 6000,
      savingsAfter: 8500,
    });
    expect(hikeSplit(30000, 25000, 50, 20).raise).toBe(0);
  });
});
