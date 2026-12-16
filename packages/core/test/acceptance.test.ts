/** §21 core reference values. These must pass. */
import { describe, expect, it } from 'vitest';
import {
  annualToMonthly,
  cardUsageLevel,
  checkNewPassword,
  emi,
  formatMoney,
  goalSchedule,
  groupBalances,
  inflate,
  normalizePhone,
  npvCalc,
  NPV_EXAMPLE,
  passwordScore,
  plainPayments,
  type SplitGroup,
} from '../src';

const [auto, rambutan] = NPV_EXAMPLE as [(typeof NPV_EXAMPLE)[0], (typeof NPV_EXAMPLE)[0]];

describe('§21 acceptance values', () => {
  it('EMI ₹1,00,000 at 12% for 12 months = ₹8,885', () => {
    expect(Math.round(emi(100000, 12 / 1200, 12))).toBe(8885);
    expect(formatMoney(emi(100000, 12 / 1200, 12))).toBe('₹8,885');
  });

  it('NPV at 10%, 3-digit PVF', () => {
    const a = npvCalc(auto, 10, true);
    const r = npvCalc(rambutan, 10, true);
    expect(Math.round(a.npv)).toBe(4640);
    expect(a.verdict).toBe('accept');
    expect(Math.round(r.npv)).toBe(-8000);
    expect(r.verdict).toBe('reject');
    expect(formatMoney(r.npv)).toBe('−₹8,000');
  });

  it('NPV at 10%, exact PVF', () => {
    expect(Math.round(npvCalc(auto, 10, false).npv)).toBe(4733);
    expect(Math.round(npvCalc(rambutan, 10, false).npv)).toBe(-7889);
  });

  it('NPV at 0% = +₹60,000 for both', () => {
    expect(Math.round(npvCalc(auto, 0, true).npv)).toBe(60000);
    expect(Math.round(npvCalc(rambutan, 0, true).npv)).toBe(60000);
  });

  it('Inflation: ₹45,000/month at 6% for 28 years ≈ ₹2,30,026', () => {
    expect(formatMoney(inflate(45000, 6, 28))).toBe('₹2,30,026');
  });

  it('Goal ₹3,00,000 from Dec 2025, need by Jun 2030, no savings account → ₹5,460/month', () => {
    const s = goalSchedule(
      {
        id: 'g',
        name: 'House',
        target: 300000,
        monthly: 3000,
        startMonth: '2025-12',
        needBy: '2030-06',
      },
      new Date(2026, 11, 7),
    );
    expect(s.late).toBe(true);
    expect(s.required).toBe(5460);
  });

  it('Goal ₹25,000 at ₹3,000/month = 9 payments', () => {
    expect(plainPayments(25000, 0, 3000)).toBe(9);
    const s = goalSchedule(
      { id: 'g', name: 'Trip', target: 25000, monthly: 3000 },
      new Date(2026, 11, 7),
    );
    expect(s.payments).toBe(9);
  });

  it('Split Munnar sample balances', () => {
    const eq = (ids: string[]) => ({
      mode: 'equal' as const,
      parts: Object.fromEntries(ids.map((i) => [i, 1])),
    });
    const all = ['you', 'rahul', 'anu', 'joseph'];
    const g: SplitGroup = {
      members: all.map((id) => ({ id })),
      expenses: [
        { id: '1', amount: 12000, paidBy: 'anu', split: eq(all) },
        { id: '2', amount: 3200, paidBy: 'you', split: eq(all) },
        { id: '3', amount: 2400, paidBy: 'rahul', split: eq(['you', 'rahul', 'anu']) },
        {
          id: '4',
          amount: 3000,
          paidBy: 'joseph',
          split: { mode: 'shares', parts: { you: 1, rahul: 1, anu: 1, joseph: 2 } },
        },
      ],
      settlements: [{ id: 's', from: 'rahul', to: 'anu', amount: 1000 }],
    };
    expect(groupBalances(g)).toEqual({ you: -2000, rahul: -1800, anu: 5800, joseph: -2000 });
  });

  it('Annual income ₹10,20,000 → monthly ₹85,000', () => {
    expect(annualToMonthly(1020000)).toBe(85000);
  });

  it('Card usage 48,200 / 1,50,000 = 32% → Caution', () => {
    const p = 48200 / 150000;
    expect(Math.round(p * 100)).toBe(32);
    expect(cardUsageLevel(p)).toBe('caution');
  });

  it('Mobile normalisation', () => {
    expect(normalizePhone('+91 98765 43210')).toBe('9876543210');
    expect(normalizePhone('098765 43210')).toBe('9876543210');
  });

  it('Password strength', () => {
    expect(passwordScore('password').score).toBe(1); // Weak
    expect(checkNewPassword('password', 'password')).toBe('err_pw_weak');
    expect(passwordScore('Kochi@2026!').score).toBe(4); // Strong
    expect(checkNewPassword('Kochi@2026!', 'Kochi@2026!')).toBeNull();
  });
});
