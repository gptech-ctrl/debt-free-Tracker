/** Savings goals (§11.7). */
import { type ISOMonth, addMonthsStart, monthsBetween, parseMonth } from './dates.ts';

export interface Goal {
  id: string;
  name: string;
  cat?: string;
  target: number;
  saved?: number | null;
  monthly: number;
  /** YYYY-MM; defaults to the current month. */
  startMonth?: ISOMonth | null;
  needBy?: ISOMonth | null;
  /** Kept in a savings account: 3% a year, simple interest on deposits, paid quarterly. */
  bank?: boolean;
  done?: boolean;
}

export interface GoalSim {
  /** Monthly payments needed; Infinity if never. */
  payments: number;
  interest: number;
}

/** Simulate saving S + M a month towards T (§11.7). */
export function simulateGoal(
  S: number,
  M: number,
  T: number,
  bank: boolean,
  limit = 1200,
): GoalSim {
  let bal = S;
  let prin = S;
  let n = 0;
  let interest = 0;
  if (bal >= T) return { payments: 0, interest: 0 };
  if (M <= 0) return { payments: Infinity, interest: 0 };
  for (let m = 0; m < limit; m++) {
    bal += M;
    prin += M;
    n++;
    if (bal >= T) return { payments: n, interest };
    if (bank && m % 3 === 2) {
      const i = (prin * 0.03) / 4;
      bal += i;
      interest += i;
      if (bal >= T) return { payments: n, interest };
    }
  }
  return { payments: Infinity, interest };
}

/** Plain payments: ceil((target − saved) ÷ monthly). */
export function plainPayments(target: number, saved: number, monthly: number): number {
  return monthly > 0 ? Math.max(0, Math.ceil((target - saved) / monthly)) : Infinity;
}

/** Balance after k deposits, with interest for completed quarters. */
export function goalBalance(g: Goal, k: number): number {
  const M = +g.monthly || 0;
  let bal = +(g.saved ?? 0) || 0;
  let prin = bal;
  for (let m = 0; m < k; m++) {
    bal += M;
    prin += M;
    if (g.bank && m % 3 === 2 && m <= k - 2) bal += (prin * 0.03) / 4;
  }
  return bal;
}

export interface GoalSchedule {
  start: Date;
  payments: number;
  plainPayments: number;
  interest: number;
  /** Ready-by month; null if never. */
  readyBy: Date | null;
  depositsSoFar: number;
  savedNow: number;
  needBy: Date | null;
  late: boolean;
  /** Monthly amount needed to make need-by, rounded up to ₹10. */
  required: number | null;
}

export function goalSchedule(g: Goal, today: Date): GoalSchedule {
  const start = parseMonth(g.startMonth) ?? new Date(today.getFullYear(), today.getMonth(), 1);
  const S = +(g.saved ?? 0) || 0;
  const M = +g.monthly || 0;
  const T = +g.target || 0;
  const plain = plainPayments(T, S, M);
  const withBank = simulateGoal(S, M, T, !!g.bank);
  const N = g.bank ? withBank.payments : plain;
  const readyBy = N === Infinity ? null : addMonthsStart(start, Math.max(0, N - 1));
  const k = today < start ? 0 : Math.min(N === Infinity ? 1e9 : N, monthsBetween(start, today) + 1);
  const savedNow = g.done ? T : Math.min(T, goalBalance(g, k));
  const needBy = parseMonth(g.needBy);
  let required: number | null = null;
  const late = !!(needBy && readyBy && readyBy > needBy);
  if (needBy && readyBy && late)
    required = requiredMonthly(S, T, !!g.bank, monthsBetween(start, needBy) + 1);
  return {
    start,
    payments: N,
    plainPayments: plain,
    interest: g.bank ? withBank.interest : 0,
    readyBy,
    depositsSoFar: k,
    savedNow,
    needBy,
    late,
    required,
  };
}

/** Binary search (40 iterations) for the monthly amount that fits `months`, rounded up to ₹10. */
export function requiredMonthly(
  S: number,
  T: number,
  bank: boolean,
  months: number,
): number | null {
  if (months <= 0) return null;
  let lo = 0;
  let hi = Math.max(T, 1);
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (simulateGoal(S, mid, T, bank).payments <= months) hi = mid;
    else lo = mid;
  }
  return Math.ceil(hi / 10) * 10;
}
