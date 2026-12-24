import { describe, expect, it } from 'vitest';
import { type Debt, netWorth, shortMoney } from '../src';

const today = new Date(2026, 11, 23);
const debt = (type: Debt['type'], balance: number): Debt => ({
  id: type,
  type,
  name: type,
  balance,
});
const base = {
  debts: [debt('lent', 10000), debt('card', 20000), debt('loan', 100000)],
  investments: [],
  goals: [
    { id: 'g', name: 'G', target: 9000, saved: 9000, monthly: 0, category: 'other' as const },
  ],
  assets: [{ category: 'gold' as const, current_value: 200000 }],
  accounts: [{ kind: 'savings' as const, balance: 50000 }],
  tabsDue: 5000,
};

describe('netWorth', () => {
  it('adds accounts, assets and money lent, less debts and tabs', () => {
    const n = netWorth(base, today);
    expect(n.netWorth).toBe(135000);
    expect(n.assets.reduce((a, x) => a + x.amount, 0)).toBe(n.totalAssets);
    expect(n.totalAssets - n.totalLiabilities).toBe(n.netWorth);
    expect(n.assets.map((x) => x.key)).toEqual(['accounts', 'asset:gold', 'lent']);
  });

  it('counts goals only while there are no accounts', () => {
    const g = [{ ...base.goals[0]!, startMonth: '2026-01' }];
    const without = netWorth({ ...base, goals: g, accounts: [] }, today);
    expect(without.assets.some((x) => x.key === 'goals')).toBe(true);
    expect(netWorth({ ...base, goals: g }, today).assets.some((x) => x.key === 'goals')).toBe(
      false,
    );
  });

  it('business accounts only when included; an overdrawn one lowers the total', () => {
    const accounts = [
      { kind: 'savings' as const, balance: -1000 },
      { kind: 'current' as const, balance: 7000 },
    ];
    expect(netWorth({ ...base, accounts }, today).netWorth).toBe(84000);
    expect(netWorth({ ...base, accounts, includeBusiness: true }, today).netWorth).toBe(91000);
  });

  it('short form', () => {
    expect([shortMoney(135000), shortMoney(-12000000), shortMoney(99999)]).toEqual([
      '₹1.35L',
      '−₹1.20Cr',
      '₹99,999',
    ]);
  });
});
