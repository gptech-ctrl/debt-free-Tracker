/** Salary-day habit, debt progress and the monthly Money Date. Pure. */
import { daysBetween, dueOn, parseLocalISODate, toISOMonth, type ISOMonth } from './dates.ts';
import { type Debt, isActive, isLump } from './debts.ts';
import { cleanSalaryDay } from './spending.ts';

/** Days after salary day that still count as "paid on salary day". */
export const SALARY_WINDOW_DAYS = 3;

/**
 * Months in a row (newest first) with at least one debt payment made within
 * SALARY_WINDOW_DAYS of salary day. The current month only breaks the streak once its
 * window has passed without a payment.
 */
export function salaryStreak(
  debts: readonly Debt[],
  salaryDay: number | null | undefined,
  today: Date,
): number {
  const day = cleanSalaryDay(salaryDay);
  const dates = debts.flatMap((d) => (d.payments ?? []).map((p) => parseLocalISODate(p.date)));
  const hit = (y: number, m: number): boolean => {
    const s = dueOn(y, m, day);
    return dates.some((d) => {
      const n = daysBetween(s, d);
      return n >= 0 && n <= SALARY_WINDOW_DAYS;
    });
  };
  const y = today.getFullYear();
  let m = today.getMonth();
  const windowOver = daysBetween(dueOn(y, m, day), today) > SALARY_WINDOW_DAYS;
  if (!hit(y, m) && !windowOver) m--;
  let n = 0;
  for (let i = 0; i < 240; i++) {
    if (!hit(y, m - i)) break;
    n++;
  }
  return n;
}

export interface DebtProgress {
  /** Payments recorded on debts you owe. */
  payments: number;
  /** ₹ paid on debts you owe. */
  paid: number;
  /** Debts you owe that are closed. */
  closed: number;
  /** Debts you owe that are still open. */
  open: number;
  /** Balance still owed. */
  owed: number;
}

export function debtProgress(debts: readonly Debt[]): DebtProgress {
  const owe = debts.filter((d) => d.type !== 'lent');
  let payments = 0;
  let paid = 0;
  for (const d of owe)
    for (const p of d.payments ?? []) {
      payments++;
      paid += Math.max(0, +p.amount || 0);
    }
  return {
    payments,
    paid,
    closed: owe.filter((d) => !isActive(d)).length,
    open: owe.filter((d) => isActive(d)).length,
    owed: owe.filter((d) => isActive(d)).reduce((s, d) => s + (+d.balance || 0), 0),
  };
}

/** True if any open recurring debt has an EMI or minimum due each month. */
export const hasMonthlyDues = (debts: readonly Debt[]): boolean =>
  debts.some((d) => isActive(d) && d.type !== 'lent' && !isLump(d.type));

/** The Money Date checklist, in order. */
export const MONEY_DATE_STEPS = [
  'paid',
  'balances',
  'spending',
  'jars',
  'savings',
  'next',
] as const;
export type MoneyDateStep = (typeof MONEY_DATE_STEPS)[number];

/** Done steps per month, e.g. { "2026-12": ["paid", "jars"] }. */
export type MoneyDates = Record<ISOMonth, MoneyDateStep[]>;

/** Keeps known steps only, and the newest 12 months. */
export function cleanMoneyDates(v: unknown): MoneyDates {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const out: MoneyDates = {};
  const months = Object.keys(v)
    .filter((k) => /^\d{4}-\d{2}$/.test(k))
    .sort()
    .slice(-12);
  for (const k of months) {
    const steps = (v as Record<string, unknown>)[k];
    if (!Array.isArray(steps)) continue;
    out[k as ISOMonth] = MONEY_DATE_STEPS.filter((s) => steps.includes(s));
  }
  return out;
}

export function toggleMoneyDateStep(
  all: MoneyDates,
  month: ISOMonth,
  step: MoneyDateStep,
): MoneyDates {
  const cur = new Set(all[month] ?? []);
  if (cur.has(step)) cur.delete(step);
  else cur.add(step);
  return cleanMoneyDates({ ...all, [month]: MONEY_DATE_STEPS.filter((s) => cur.has(s)) });
}

/** Money Date day of the month, 1–28 (default 28, so it fits every month). */
export const cleanMoneyDateDay = (d: unknown): number => {
  const n = Math.round(Number(d));
  return Number.isFinite(n) && n >= 1 && n <= 28 ? n : 28;
};

/** Is the Money Date due: on or after its day this month and not finished. */
export function moneyDateDue(all: MoneyDates, day: number, today: Date): boolean {
  if (today.getDate() < cleanMoneyDateDay(day)) return false;
  return (all[toISOMonth(today)] ?? []).length < MONEY_DATE_STEPS.length;
}
