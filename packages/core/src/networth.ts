/** Net worth on Home (§11.13). Property isn't counted yet. */
import { type Debt, lentDebts, owedDebts } from './debts.ts';
import { type Goal, goalSchedule } from './goals.ts';
import { type Investment, investmentTotals } from './investments.ts';

export interface NetWorth {
  totalOwed: number;
  toCollect: number;
  /** Value of growing investments + goals saved now. */
  savedInvested: number;
  /** Money due on open shop tabs (a liability). */
  tabsDue: number;
  netWorth: number;
}

export function netWorth(
  debts: readonly Debt[],
  investments: readonly Investment[],
  goals: readonly Goal[],
  today: Date,
  tabsDue = 0,
): NetWorth {
  const totalOwed = owedDebts(debts).reduce((s, d) => s + d.balance, 0);
  const toCollect = lentDebts(debts).reduce((s, d) => s + d.balance, 0);
  const savedInvested =
    investmentTotals(investments, today).value +
    goals.reduce((s, g) => s + goalSchedule(g, today).savedNow, 0);
  return {
    totalOwed,
    toCollect,
    savedInvested,
    tabsDue,
    netWorth: savedInvested + toCollect - totalOwed - tabsDue,
  };
}
