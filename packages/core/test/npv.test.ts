import { describe, expect, it } from 'vitest';
import { NPV_EXAMPLE, npvCalc } from '../src';

const auto = NPV_EXAMPLE[0]!;
const rambutan = NPV_EXAMPLE[1]!;

describe('NPV extras', () => {
  it('3-digit PV factors at 10%', () => {
    expect(npvCalc(auto, 10, true).rows.map((r) => r.pvf)).toEqual([0.909, 0.826, 0.751]);
  });
  it('IRR makes NPV ≈ 0', () => {
    const r = npvCalc(auto, 10, false);
    expect(r.irr).not.toBeNull();
    expect(Math.abs(npvCalc(auto, r.irr!, false).npv)).toBeLessThan(1);
    expect(npvCalc({ name: 'x', cost: 100, flows: [] }, 10, false).irr).toBeNull();
  });
  it('payback interpolates; discounted payback is later', () => {
    const r = npvCalc(auto, 10, true);
    expect(r.payback).toBeCloseTo(2 + 20000 / 80000);
    expect(r.discountedPayback!).toBeGreaterThan(r.payback!);
    expect(npvCalc(rambutan, 10, true).discountedPayback).toBeNull();
  });
  it('simple profit and verdicts', () => {
    expect(npvCalc(auto, 10, true).profit).toBe(60000);
    expect(npvCalc({ name: 'x', cost: 100, flows: [110] }, 10, false).verdict).toBe('indifferent');
  });
});
