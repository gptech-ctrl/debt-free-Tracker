/** Budget rules, debt check, emergency fund and freedom number (§7.10, §11.8). */
import { type Level } from './cards.ts';
import { type Debt, isActive, isLump } from './debts.ts';
import { baseMinimum } from './payoff.ts';

export type Bucket = 'ess' | 'fun' | 'debt' | 'goals' | 'inv';
export const BUCKETS: readonly Bucket[] = ['ess', 'fun', 'debt', 'goals', 'inv'];
export type Preset = 'jars' | 'six' | 'five' | 'india' | 'custom';
export type Split = Record<Bucket, number>;

export const PRESETS: Record<Exclude<Preset, 'custom'>, Split> = {
  /** Salary jars: 50% needs, 30% wants, 20% savings (half to goals, half to investing). */
  jars: { ess: 50, fun: 30, debt: 0, goals: 10, inv: 10 },
  six: { ess: 50, fun: 5, debt: 0, goals: 25, inv: 20 },
  five: { ess: 55, fun: 5, debt: 10, goals: 15, inv: 15 },
  india: { ess: 50, fun: 5, debt: 20, goals: 10, inv: 15 },
};

/** Monthly income from annual income (profile → budget default). */
export const annualToMonthly = (annual: number): number => (+annual || 0) / 12;

export function presetSplit(preset: Preset, custom: Split): Split {
  return preset === 'custom' ? custom : PRESETS[preset];
}

/** Sum of the split %; custom must total 100. */
export const splitTotal = (s: Split): number => BUCKETS.reduce((t, k) => t + (+s[k] || 0), 0);
export const splitValid = (s: Split): boolean => Math.abs(splitTotal(s) - 100) <= 0.01;

/** ₹ per month for each bucket. */
export function bucketAmounts(income: number, s: Split): Split {
  const o = {} as Split;
  for (const k of BUCKETS) o[k] = ((+income || 0) * (+s[k] || 0)) / 100;
  return o;
}

/** v ≤ good → good, v ≤ caution → caution, else high. */
export const levelOf = (v: number, good: number, caution: number): Level =>
  v <= good ? 'good' : v <= caution ? 'caution' : 'high';

/** EMIs of active home loans (pre-fills housing). */
export const homeLoanEmi = (debts: readonly Debt[]): number =>
  debts
    .filter((d) => isActive(d) && d.type === 'loan' && d.sub === 'home')
    .reduce((s, d) => s + (+(d.emi ?? 0) || 0), 0);

/** All monthly EMIs and minimums of recurring debts. */
export const allMinimums = (debts: readonly Debt[]): number =>
  debts
    .filter((d) => isActive(d) && d.type !== 'lent' && !isLump(d.type))
    .reduce((s, d) => s + baseMinimum(d), 0);

export interface BudgetCheckInput {
  income: number;
  split: Split;
  /** Rent or home-loan EMI; null pre-fills from home loans. */
  housing: number | null;
  essentialsSpend: number;
  debts: readonly Debt[];
}

export interface CheckRow {
  value: number;
  pct: number;
  level: Level;
}

export interface BudgetCheck {
  housing: CheckRow;
  emis: CheckRow;
  essentials: CheckRow & { budget: number };
  debtBudget: number;
  minimumsExHome: number;
  /** Debt budget − minimums excluding home loan, rounded. >0 can be used as Payoff extra. */
  debtDiff: number;
  /** False for presets with no debt line (Six money rules). */
  hasDebtLine: boolean;
}

export function budgetCheck(i: BudgetCheckInput): BudgetCheck {
  const amt = bucketAmounts(i.income, i.split);
  const homeEmi = homeLoanEmi(i.debts);
  const housing = i.housing ?? homeEmi;
  const mins = allMinimums(i.debts);
  const nonHome = Math.max(0, mins - homeEmi);
  const pc = (v: number): number => (i.income ? v / i.income : 0);
  return {
    housing: { value: housing, pct: pc(housing), level: levelOf(pc(housing), 0.3, 0.35) },
    emis: { value: mins, pct: pc(mins), level: levelOf(pc(mins), 0.3, 0.4) },
    essentials: {
      value: i.essentialsSpend,
      pct: pc(i.essentialsSpend),
      level: levelOf(i.essentialsSpend / (amt.ess || 1), 1, 1.1),
      budget: amt.ess,
    },
    debtBudget: amt.debt,
    minimumsExHome: nonHome,
    debtDiff: Math.round(amt.debt - nonHome),
    hasDebtLine: i.split.debt > 0,
  };
}

export interface EmergencyFund {
  targetLow: number;
  targetHigh: number;
  monthsCovered: number;
  gapTo3: number;
  /** Months to reach 3 months of cover using the goals bucket; null if no gap or no money. */
  monthsTo3: number | null;
}

export function emergencyFund(
  essentials: number,
  have: number,
  goalsAmount: number,
): EmergencyFund {
  const gap = Math.max(0, essentials * 3 - have);
  return {
    targetLow: essentials * 3,
    targetHigh: essentials * 6,
    monthsCovered: essentials ? have / essentials : 0,
    gapTo3: gap,
    monthsTo3: gap > 0 && goalsAmount > 0 ? Math.ceil(gap / goalsAmount) : null,
  };
}

export interface FreedomNumber {
  spending: number;
  multiplier: number;
  target: number;
  /** Months to reach it; Infinity if not within 100 years. */
  months: number;
}

/**
 * Freedom number = (income − investing) × 12 ÷ withdrawal rate.
 * Months come from a monthly loop at real return ÷ 1200 from investments now.
 */
export function freedomNumber(
  income: number,
  investing: number,
  withdrawalPct: number,
  investedNow: number,
  realReturnPct: number,
): FreedomNumber {
  const spending = Math.max(0, income - investing);
  const multiplier = 1200 / withdrawalPct;
  const target = spending * multiplier;
  const r = (+realReturnPct || 0) / 1200;
  let n = 0;
  let v = +investedNow || 0;
  while (v < target && n < 1200) {
    v = v * (1 + r) + investing;
    n++;
  }
  return { spending, multiplier, target, months: n < 1200 ? n : Infinity };
}
