/** Payoff simulation (§11.4). */
import { addMonthsStart, monthsBetween, parseDate } from './dates.ts';
import { type Debt, debtRate, isActive, isLump } from './debts.ts';

export type Strategy = 'avalanche' | 'snowball';

const num = (v: number | null | undefined): number => +(v ?? 0) || 0;

/** Month index (from the current month) when a debt is paid in full, or null. */
export function lumpMonth(d: Debt, today: Date): number | null {
  const dt =
    d.type === 'gold' ? parseDate(d.renewalDate) : isLump(d.type) ? parseDate(d.dueDate) : null;
  if (dt) return Math.max(0, monthsBetween(today, dt));
  return d.type === 'gold' || d.type === 'borrowed' ? 12 : d.type === 'paylater' ? 0 : null;
}

/** Base minimum: counts toward the freed-up pool once the debt is paid off. */
export function baseMinimum(d: Debt): number {
  switch (d.type) {
    case 'loan':
      return num(d.emi);
    case 'gold':
      return d.balance * debtRate(d);
    case 'card':
      return Math.max(num(d.minDue), 200, d.balance * 0.05);
    case 'chitty':
      return num(d.instalment);
    default:
      return 0;
  }
}

export interface SimItem {
  debt: Debt;
  balance: number;
  rate: number;
  lump: number | null;
  base: number;
  /** Month index the debt reached zero, or null. */
  doneMonth: number | null;
}

export interface SimResult {
  /** Months to debt-free; Infinity if anything is left after 600 months. */
  months: number;
  interest: number;
  /** Total balance at the start and after each month. */
  series: number[];
  items: SimItem[];
  stuck: boolean;
}

/** Simulate paying off debts with `extra` a month using `strategy` (null = minimums only). */
export function simulatePayoff(
  debts: readonly Debt[],
  extra: number,
  strategy: Strategy | null,
  today: Date,
): SimResult {
  const items: SimItem[] = debts
    .filter((d) => isActive(d) && d.type !== 'lent')
    .map((d) => ({
      debt: d,
      balance: d.balance,
      rate: debtRate(d),
      lump: lumpMonth(d, today),
      base: baseMinimum(d),
      doneMonth: null,
    }));
  const series = [items.reduce((s, x) => s + x.balance, 0)];
  const cmp =
    strategy === 'snowball'
      ? (a: SimItem, b: SimItem) => a.balance - b.balance
      : (a: SimItem, b: SimItem) => b.rate - a.rate || a.balance - b.balance;
  let interest = 0;
  let freed = 0;
  let m = 0;
  for (; m < 600 && items.some((x) => x.balance > 0.5); m++) {
    let pool = (+extra || 0) + (strategy ? freed : 0);
    for (const x of items) {
      if (x.balance <= 0.5) continue;
      const i = x.balance * x.rate;
      x.balance += i;
      interest += i;
      const t = x.debt.type;
      let pay =
        t === 'loan'
          ? num(x.debt.emi)
          : t === 'gold'
            ? i
            : t === 'card'
              ? Math.max(num(x.debt.minDue), 200, x.balance * 0.05)
              : t === 'chitty'
                ? num(x.debt.instalment)
                : 0;
      if (x.lump !== null && m >= x.lump) pay = x.balance;
      x.balance -= Math.min(pay, x.balance);
      if (x.balance <= 0.5) {
        x.balance = 0;
        x.doneMonth = m;
      }
    }
    if (strategy) {
      for (const x of items.filter((y) => y.balance > 0).sort(cmp)) {
        if (pool <= 0) break;
        const p = Math.min(pool, x.balance);
        x.balance -= p;
        pool -= p;
        if (x.balance <= 0.5) {
          x.balance = 0;
          x.doneMonth = m;
        }
      }
    }
    freed = items.filter((x) => x.doneMonth !== null).reduce((s, x) => s + x.base, 0);
    series.push(items.reduce((s, x) => s + x.balance, 0));
  }
  const stuck = items.some((x) => x.balance > 0.5);
  return { months: stuck ? Infinity : m, interest, series, items, stuck };
}

/** Debt-free month = current month + (months − 1); null when never. */
export function debtFreeMonth(r: Pick<SimResult, 'months'>, today: Date): Date | null {
  return r.months === Infinity ? null : addMonthsStart(today, Math.max(0, r.months - 1));
}

export interface PlanComparison {
  plan: SimResult;
  baseline: SimResult;
  /** Months sooner than minimums only (Infinity if the baseline never finishes). */
  monthsSooner: number;
  interestSaved: number;
}

/** Compare a plan against the minimums-only baseline. */
export function comparePlan(
  debts: readonly Debt[],
  extra: number,
  strategy: Strategy,
  today: Date,
): PlanComparison {
  const plan = simulatePayoff(debts, extra, strategy, today);
  const baseline = simulatePayoff(debts, 0, null, today);
  return {
    plan,
    baseline,
    monthsSooner: Math.max(0, baseline.months - plan.months) || 0,
    interestSaved: Math.max(0, baseline.interest - plan.interest),
  };
}
