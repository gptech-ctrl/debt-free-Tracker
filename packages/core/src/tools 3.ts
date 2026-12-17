/** Free money tools: salary jars, the six money rules, loan payoff, small expenses, salary hike. */
import { type Split, freedomNumber } from './budget.ts';
import { addMonthsStart } from './dates.ts';
import { amort, monthlyRate } from './loans.ts';

export interface Jars {
  needs: number;
  wants: number;
  savings: number;
}

/** Jar % of a split: Needs = essentials, Wants = fun, Savings = debt payoff + goals + investing. */
export function jarPercents(s: Split): Jars {
  return {
    needs: +s.ess || 0,
    wants: +s.fun || 0,
    savings: (+s.debt || 0) + (+s.goals || 0) + (+s.inv || 0),
  };
}

/** ₹ per month in each jar, whole rupees. Savings takes the rounding so the jars add up to income. */
export function jarAmounts(income: number, s: Split): Jars {
  const inc = Math.max(0, Math.round(+income || 0));
  const p = jarPercents(s);
  const needs = Math.round((inc * p.needs) / 100);
  const wants = Math.round((inc * p.wants) / 100);
  const total = p.needs + p.wants + p.savings;
  const savings =
    Math.abs(total - 100) <= 0.01 ? inc - needs - wants : Math.round((inc * p.savings) / 100);
  return { needs, wants, savings };
}

export interface MoneyRules {
  /** Monthly spending (income − investing) × 300: invested amount that replaces the paycheck at 4%. */
  freedom: number;
  /** Months to the freedom number investing 20% a month; Infinity if over 100 years. */
  freedomMonths: number;
  essentials: number;
  fun: number;
  /** Monthly expenses × 3, kept in savings for emergencies. */
  emergency: number;
  rentCap: number;
  invest: number;
}

/**
 * The six rules of thumb from the money reels, from one monthly income.
 * `expenses` defaults to the essentials amount (half of income).
 */
export function moneyRules(
  income: number,
  opts: { expenses?: number | null; investedNow?: number; realReturn?: number } = {},
): MoneyRules {
  const inc = Math.max(0, +income || 0);
  const invest = inc * 0.2;
  const essentials = inc * 0.5;
  const expenses = opts.expenses != null && opts.expenses > 0 ? opts.expenses : essentials;
  const fr = freedomNumber(inc, invest, 4, opts.investedNow ?? 0, opts.realReturn ?? 5);
  return {
    freedom: fr.target,
    freedomMonths: inc > 0 ? fr.months : Infinity,
    essentials,
    fun: inc * 0.05,
    emergency: expenses * 3,
    rentCap: inc * 0.35,
    invest,
  };
}

export interface PayoffLine {
  /** Payments left; Infinity if the payment never covers the interest. */
  months: number;
  interest: number;
  /** Month of the last payment (this month counts as the first); null when never. */
  freeBy: Date | null;
}

export interface LoanPayoff {
  now: PayoffLine;
  /** Paying `extra` more every month. */
  extra: PayoffLine;
  /** After a one-time prepayment of `lump`, same EMI. */
  lump: PayoffLine;
  monthsSavedExtra: number;
  interestSavedExtra: number;
  monthsSavedLump: number;
  interestSavedLump: number;
}

function line(balance: number, r: number, payment: number, today: Date): PayoffLine {
  if (balance <= 0.5) return { months: 0, interest: 0, freeBy: null };
  if (payment <= 0) return { months: Infinity, interest: Infinity, freeBy: null };
  const a = amort(balance, r, payment);
  return {
    months: a.months,
    interest: a.interest,
    freeBy: a.months === Infinity ? null : addMonthsStart(today, Math.max(0, a.months - 1)),
  };
}

const saved = (a: number, b: number): number =>
  a === Infinity || b === Infinity ? 0 : Math.max(0, a - b);

/** One loan: as now, with extra every month, and with a one-time prepayment. */
export function loanPayoff(
  balance: number,
  ratePct: number,
  emi: number,
  extra: number,
  lump: number,
  today: Date,
): LoanPayoff {
  const B = Math.max(0, +balance || 0);
  const r = monthlyRate(Math.max(0, +ratePct || 0));
  const E = Math.max(0, +emi || 0);
  const now = line(B, r, E, today);
  const ex = line(B, r, E + Math.max(0, +extra || 0), today);
  const lp = line(Math.max(0, B - Math.max(0, +lump || 0)), r, E, today);
  return {
    now,
    extra: ex,
    lump: lp,
    monthsSavedExtra: saved(now.months, ex.months),
    interestSavedExtra: saved(now.interest, ex.interest),
    monthsSavedLump: saved(now.months, lp.months),
    interestSavedLump: saved(now.interest, lp.interest),
  };
}

export type Every = 'day' | 'week' | 'month';
const PER_YEAR: Record<Every, number> = { day: 365, week: 52, month: 12 };

/** Yearly cost of a small, repeated expense: amount × times × (365 | 52 | 12). */
export function yearlyCost(amount: number, times: number, every: Every): number {
  return Math.max(0, +amount || 0) * Math.max(0, +times || 0) * PER_YEAR[every];
}

export interface HikeSplit {
  raise: number;
  /** Part of the raise that goes to savings first. */
  toSavings: number;
  toLifestyle: number;
  /** Savings a month before and after, at `savingPct` of the old income plus the raise share. */
  savingsBefore: number;
  savingsAfter: number;
}

/** Salary hike: put `raisePct` % of the raise into savings first, the rest to lifestyle. */
export function hikeSplit(
  oldIncome: number,
  newIncome: number,
  raisePct: number,
  savingPct: number,
): HikeSplit {
  const o = Math.max(0, +oldIncome || 0);
  const raise = Math.max(0, (+newIncome || 0) - o);
  const share = Math.min(100, Math.max(0, +raisePct || 0)) / 100;
  const toSavings = Math.round(raise * share);
  const before = Math.round((o * Math.min(100, Math.max(0, +savingPct || 0))) / 100);
  return {
    raise,
    toSavings,
    toLifestyle: raise - toSavings,
    savingsBefore: before,
    savingsAfter: before + toSavings,
  };
}
