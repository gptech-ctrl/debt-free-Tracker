/** Daily spending: salary cycle, jars, safe to spend today, month-end breakdown. Pure. */
import { PRESETS, type Split, bucketAmounts } from './budget.ts';
import { daysBetween, dueOn, parseLocalISODate, type ISODate } from './dates.ts';
import { type Debt, isActive, isLump } from './debts.ts';
import { baseMinimum } from './payoff.ts';

export type Jar = 'needs' | 'wants' | 'savings';
export const JAR_KEYS: readonly Jar[] = ['needs', 'wants', 'savings'];

/** Built-in categories, each in one jar. Funds add their own (`fund:<id>`). */
export const SPEND_CATEGORIES = [
  { key: 'rent', jar: 'needs' },
  { key: 'groceries', jar: 'needs' },
  { key: 'petrol', jar: 'needs' },
  { key: 'bills', jar: 'needs' },
  { key: 'health', jar: 'needs' },
  { key: 'tea', jar: 'wants' },
  { key: 'eat_out', jar: 'wants' },
  { key: 'shopping', jar: 'wants' },
  { key: 'fun', jar: 'wants' },
  { key: 'saved', jar: 'savings' },
  { key: 'other', jar: 'wants' },
] as const satisfies readonly { key: string; jar: Jar }[];
export type SpendCategory = (typeof SPEND_CATEGORIES)[number]['key'];

export interface Spend {
  id: string;
  amount: number;
  jar: Jar;
  /** A built-in category key or `fund:<fund id>`. */
  category: string;
  note?: string | null;
  spentOn: ISODate;
  /** The credit card it was paid with; null or missing = savings / bank. */
  paidWith?: string | null;
  /** The shop tab it was bought on (paid later); null or missing = paid now. */
  tabId?: string | null;
  /** The event this spend belongs to (a label for a report); null or missing = none. */
  eventId?: string | null;
}

/** A small monthly fund inside a jar, e.g. Petrol ₹500. */
export interface Fund {
  id: string;
  name: string;
  jar: 'needs' | 'wants';
  monthly: number;
}
export const MAX_FUNDS = 12;
export const fundCategory = (id: string): string => `fund:${id}`;

export interface Cycle {
  /** Salary day this cycle started (inclusive). */
  start: Date;
  /** Next salary day (exclusive). */
  end: Date;
  /** Days from today to the day before next salary, today included (≥ 1). */
  daysLeft: number;
  /** Days in the whole cycle. */
  length: number;
}

/** Salary day 1–31 (clamped to short months); anything else means the 1st. */
export const cleanSalaryDay = (d: unknown): number => {
  const n = Math.round(Number(d));
  return Number.isFinite(n) && n >= 1 && n <= 31 ? n : 1;
};

/** The salary cycle that contains `today`. */
export function salaryCycle(today: Date, salaryDay: number | null | undefined): Cycle {
  const day = cleanSalaryDay(salaryDay);
  const y = today.getFullYear();
  const m = today.getMonth();
  const thisMonth = dueOn(y, m, day);
  const start = today >= thisMonth ? thisMonth : dueOn(y, m - 1, day);
  const end = dueOn(start.getFullYear(), start.getMonth() + 1, day);
  return {
    start,
    end,
    daysLeft: Math.max(1, daysBetween(today, end)),
    length: daysBetween(start, end),
  };
}

/** The cycle `n` cycles before the one containing `today` (0 = current). */
export function cycleBack(today: Date, salaryDay: number | null | undefined, n: number): Cycle {
  const day = cleanSalaryDay(salaryDay);
  const cur = salaryCycle(today, day);
  const start = dueOn(cur.start.getFullYear(), cur.start.getMonth() - n, day);
  const end = dueOn(start.getFullYear(), start.getMonth() + 1, day);
  return { start, end, daysLeft: n === 0 ? cur.daysLeft : 0, length: daysBetween(start, end) };
}

export const inCycle = (e: Pick<Spend, 'spentOn'>, c: Pick<Cycle, 'start' | 'end'>): boolean => {
  const d = parseLocalISODate(e.spentOn);
  return d >= c.start && d < c.end;
};

/** Monthly EMIs and minimums of recurring debts that fall due once each cycle. */
export const monthlyCommitments = (debts: readonly Debt[]): number =>
  debts
    .filter((d) => isActive(d) && d.type !== 'lent' && !isLump(d.type))
    .reduce((s, d) => s + baseMinimum(d), 0);

export interface JarBudget {
  needs: number;
  wants: number;
  savings: number;
}

/** ₹ per jar from income and the budget split (debt payoff, goals and investing are Savings). */
export function jarBudget(income: number, split: Split): JarBudget {
  const a = bucketAmounts(income, split);
  return { needs: a.ess, wants: a.fun, savings: a.debt + a.goals + a.inv };
}

export interface SafeToSpend {
  /** What can be spent today, whole rupees, never below 0. */
  today: number;
  /** Free money left for the rest of the cycle. */
  left: number;
  cycle: Cycle;
  budget: JarBudget;
  spent: JarBudget;
  /** EMIs and card minimums paid from Needs (the part the debt line doesn't cover). */
  commitments: number;
  /** Fund money not spent yet, kept aside from the free money. */
  fundsKept: number;
  /** Unpaid rent and bills, set aside too. */
  billsDue: number;
}

/**
 * Safe to spend today = (Needs + Wants − EMIs not covered by the debt line − spent from
 * Needs and Wants − fund money still kept aside) ÷ days until next salary.
 */
export function safeToSpend(input: {
  income: number;
  split: Split;
  salaryDay: number | null | undefined;
  expenses: readonly Spend[];
  debts: readonly Debt[];
  funds?: readonly Fund[];
  billsDue?: number;
  today: Date;
}): SafeToSpend {
  const cycle = salaryCycle(input.today, input.salaryDay);
  const budget = jarBudget(input.income, input.split);
  const debtLine = bucketAmounts(input.income, input.split).debt;
  const spent: JarBudget = { needs: 0, wants: 0, savings: 0 };
  const byCat = new Map<string, number>();
  for (const e of input.expenses) {
    if (!inCycle(e, cycle)) continue;
    const amt = Math.max(0, +e.amount || 0);
    spent[e.jar] += amt;
    byCat.set(e.category, (byCat.get(e.category) ?? 0) + amt);
  }
  const commitments = Math.max(0, monthlyCommitments(input.debts) - debtLine);
  const fundsKept = (input.funds ?? []).reduce(
    (s, f) => s + Math.max(0, (+f.monthly || 0) - (byCat.get(fundCategory(f.id)) ?? 0)),
    0,
  );
  const billsDue = input.billsDue ?? 0;
  const free = budget.needs + budget.wants - commitments - billsDue;
  const left = Math.max(0, free - spent.needs - spent.wants - fundsKept);
  return {
    today: Math.floor(left / cycle.daysLeft),
    left,
    cycle,
    budget,
    spent,
    commitments,
    fundsKept,
    billsDue,
  };
}

export interface CategoryTotal {
  category: string;
  jar: Jar;
  amount: number;
  count: number;
}

/** Totals per category for one cycle, biggest first. */
export function breakdown(
  expenses: readonly Spend[],
  cycle: Pick<Cycle, 'start' | 'end'>,
): { total: number; byJar: JarBudget; byCategory: CategoryTotal[] } {
  const byJar: JarBudget = { needs: 0, wants: 0, savings: 0 };
  const m = new Map<string, CategoryTotal>();
  let total = 0;
  for (const e of expenses) {
    if (!inCycle(e, cycle)) continue;
    const amt = Math.max(0, +e.amount || 0);
    total += amt;
    byJar[e.jar] += amt;
    const k = `${e.jar}|${e.category}`;
    const c = m.get(k) ?? { category: e.category, jar: e.jar, amount: 0, count: 0 };
    c.amount += amt;
    c.count++;
    m.set(k, c);
  }
  return {
    total,
    byJar,
    byCategory: [...m.values()].sort((a, b) => b.amount - a.amount),
  };
}

/** Needs + Wants spent in each of the last `n` salary months, oldest first. */
export function monthlySpend(
  spends: readonly Spend[],
  today: Date,
  salaryDay: number | null,
  n = 6,
): { month: Date; start: Date; end: Date; total: number }[] {
  return Array.from({ length: n }, (_, i) => {
    const { start, end } = cycleBack(today, salaryDay, n - 1 - i);
    const { needs, wants } = breakdown(spends, { start, end }).byJar;
    // Named after the month it starts in, or the next one when salary comes after the 15th.
    const next = cleanSalaryDay(salaryDay) > 15 ? 1 : 0;
    const month = new Date(start.getFullYear(), start.getMonth() + next, 1);
    return { month, start, end, total: needs + wants };
  });
}

/** Spent so far this cycle from each fund. */
export function fundUse(
  funds: readonly Fund[],
  expenses: readonly Spend[],
  cycle: Pick<Cycle, 'start' | 'end'>,
): { fund: Fund; spent: number; left: number }[] {
  return funds.map((f) => {
    const spent = expenses
      .filter((e) => e.category === fundCategory(f.id) && inCycle(e, cycle))
      .reduce((s, e) => s + Math.max(0, +e.amount || 0), 0);
    return { fund: f, spent, left: Math.max(0, (+f.monthly || 0) - spent) };
  });
}

/** Funds from stored settings: known shape only, names trimmed to 40, at most MAX_FUNDS. */
export function cleanFunds(v: unknown): Fund[] {
  if (!Array.isArray(v)) return [];
  const out: Fund[] = [];
  for (const f of v) {
    if (!f || typeof f !== 'object') continue;
    const o = f as Record<string, unknown>;
    const id = typeof o.id === 'string' && /^[A-Za-z0-9-]{1,40}$/.test(o.id) ? o.id : null;
    const name = typeof o.name === 'string' ? o.name.trim().slice(0, 40) : '';
    const monthly = Math.min(1e9, Math.max(0, Number(o.monthly) || 0));
    if (!id || !name || out.some((x) => x.id === id)) continue;
    out.push({ id, name, jar: o.jar === 'wants' ? 'wants' : 'needs', monthly });
    if (out.length >= MAX_FUNDS) break;
  }
  return out;
}

const PRESET_KEYS = ['jars', 'six', 'five', 'india', 'custom'] as const;

/** Income, split, salary day and funds from a stored budget jsonb (server side, untrusted shape). */
export function budgetFromSettings(v: unknown): {
  income: number;
  split: Split;
  salaryDay: number | null;
  funds: Fund[];
} {
  const o = (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  const preset = (PRESET_KEYS as readonly string[]).includes(String(o.preset))
    ? (o.preset as (typeof PRESET_KEYS)[number])
    : 'jars';
  const c = (o.custom && typeof o.custom === 'object' ? o.custom : {}) as Record<string, unknown>;
  const custom: Split = {
    ess: Number(c.ess) || 0,
    fun: Number(c.fun) || 0,
    debt: Number(c.debt) || 0,
    goals: Number(c.goals) || 0,
    inv: Number(c.inv) || 0,
  };
  return {
    income: Math.min(1e10, Math.max(0, Number(o.income) || 0)),
    split: preset === 'custom' ? custom : PRESETS[preset],
    salaryDay: o.salary_day == null ? null : cleanSalaryDay(o.salary_day),
    funds: cleanFunds(o.funds),
  };
}
