import { describe, expect, it } from 'vitest';
import { type Investment, RETIREMENT_DEFAULTS, inflate, retirementPlan } from '../src';

const today = new Date(2026, 11, 7);
const input = { ...RETIREMENT_DEFAULTS, age: 32 };

describe('retirement', () => {
  it('expense at retirement grows with inflation', () => {
    const r = retirementPlan(input, [], today);
    expect(r.yearsToRetire).toBe(28);
    expect(r.expenseAtRetirement).toBeCloseTo(inflate(45000, 6, 28), 6);
  });
  it('corpus is an annuity due with growing expenses', () => {
    const r = retirementPlan(input, [], today);
    const im = 1.06 ** (1 / 12) - 1;
    const qm = 1.07 ** (1 / 12) - 1;
    let c = 0;
    for (let m = 0; m < 25 * 12; m++) c += (r.expenseAtRetirement * (1 + im) ** m) / (1 + qm) ** m;
    expect(r.corpus).toBeCloseTo(c, 4);
    expect(r.shortfall).toBeCloseTo(c, 4);
  });
  it('the flat SIP grows to the shortfall', () => {
    const r = retirementPlan(input, [], today);
    const pm = 1.1 ** (1 / 12) - 1;
    let fv = 0;
    for (let m = 0; m < 28 * 12; m++) fv = fv * (1 + pm) + r.flatSip * (1 + pm);
    expect(fv).toBeCloseTo(r.shortfall, 0);
    expect(r.stepUpSip).toBeLessThan(r.flatSip);
  });
  it('with the new SIP the money lasts; with nothing it runs out at retirement', () => {
    const r = retirementPlan(input, [], today);
    expect(r.runOutAge).toBe(60);
    expect(r.withSipPath.at(-1)!).toBeGreaterThanOrEqual(0);
    expect(r.currentPath).toHaveLength((85 - 32) * 12 + 1);
  });
  it('includes only investments marked for retirement', () => {
    const inv: Investment[] = [
      {
        id: 'a',
        kind: 'ppf',
        name: 'PPF',
        amount: 10000,
        freq: 'monthly',
        startDate: '2020-01-01',
        ret: 7.1,
        forRetirement: true,
      },
      {
        id: 'b',
        kind: 'sip',
        name: 'SIP',
        amount: 10000,
        freq: 'monthly',
        startDate: '2020-01-01',
        ret: 12,
      },
    ];
    const r = retirementPlan(input, inv, today);
    expect(r.includedCount).toBe(1);
    expect(r.investmentsNow).toBeGreaterThan(0);
    expect(r.shortfall).toBeLessThan(retirementPlan(input, [], today).shortfall);
    expect(retirementPlan({ ...input, includeInvestments: false }, inv, today).includedCount).toBe(
      0,
    );
  });
});
