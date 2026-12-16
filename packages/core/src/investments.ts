/** Investments, savings and insurance (§11.6). */
import {
  type ISODate,
  addMonthsClamped,
  parseDate,
  sameMonth,
  toLocalISODate,
  yearsBetween,
} from './dates.ts';

export type Frequency = 'monthly' | 'quarterly' | 'half' | 'yearly' | 'once';
export type InvestmentGroup = 'invest' | 'savings' | 'insure';
export type InvestmentKind =
  | 'sip'
  | 'lumpsum'
  | 'stocks'
  | 'nps'
  | 'ppf'
  | 'epf'
  | 'gold'
  | 'rd'
  | 'fd'
  | 'postoffice'
  | 'ssy'
  | 'savings'
  | 'term'
  | 'health'
  | 'lic'
  | 'ulip'
  | 'vehicle';

/** Step in months (§11.6). */
export const FREQ_STEP: Record<Frequency, number> = {
  monthly: 1,
  quarterly: 3,
  half: 6,
  yearly: 12,
  once: 0,
};
/** Payments per year. */
export const FREQ_PER_YEAR: Record<Frequency, number> = {
  monthly: 12,
  quarterly: 4,
  half: 2,
  yearly: 1,
  once: 0,
};

/** Kind → [group, default return %, retirement default]. */
export const INVESTMENT_KINDS: Record<InvestmentKind, readonly [InvestmentGroup, number, boolean]> =
  {
    sip: ['invest', 12, false],
    lumpsum: ['invest', 12, false],
    stocks: ['invest', 12, false],
    nps: ['invest', 10, true],
    ppf: ['invest', 7.1, true],
    epf: ['invest', 8.25, true],
    gold: ['invest', 8, false],
    rd: ['savings', 6.5, false],
    fd: ['savings', 7, false],
    postoffice: ['savings', 7.5, false],
    ssy: ['savings', 8.2, false],
    savings: ['savings', 3, false],
    term: ['insure', 0, false],
    health: ['insure', 0, false],
    lic: ['insure', 0, false],
    ulip: ['insure', 8, false],
    vehicle: ['insure', 0, false],
  };

export interface Investment {
  id: string;
  kind: InvestmentKind;
  name: string;
  amount: number;
  freq: Frequency;
  startDate: ISODate;
  tenureY?: number | null;
  tenureM?: number | null;
  /** Expected annual return %. */
  ret?: number | null;
  currentValue?: number | null;
  cover?: number | null;
  forRetirement?: boolean;
  closed?: boolean;
  closedOn?: ISODate | null;
  /** Dues are tracked from this date (the month the investment was added). */
  trackFrom?: ISODate | null;
  /** Due dates (YYYY-MM-DD) marked paid. */
  paid?: ISODate[];
}

export const investmentGroup = (x: Pick<Investment, 'kind'>): InvestmentGroup =>
  (INVESTMENT_KINDS[x.kind] ?? ['invest'])[0];

/** Insurance doesn't grow, except ULIP. */
export const grows = (x: Pick<Investment, 'kind'>): boolean =>
  investmentGroup(x) !== 'insure' || x.kind === 'ulip';

const has = (v: unknown): v is number | string => v !== '' && v != null && !isNaN(+(v as number));
const num = (v: number | null | undefined): number => +(v ?? 0) || 0;

export interface Schedule {
  start: Date;
  /** Payment count: 1 for one-time, Infinity if ongoing. */
  count: number;
  end: Date | null;
  /** Payments made so far by the schedule. */
  paidCount: number;
  next: Date | null;
  payDate: (i: number) => Date;
  ongoing: boolean;
  once: boolean;
  matured: boolean;
  stopDate: Date | null;
}

/** Payment schedule (§11.6). Null if the start date is missing. */
export function investmentSchedule(x: Investment, today: Date): Schedule | null {
  const start = parseDate(x.startDate);
  if (!start) return null;
  const step = FREQ_STEP[x.freq] ?? 0;
  const tm = num(x.tenureY) * 12 + num(x.tenureM);
  const once = x.freq === 'once';
  const ongoing = !once && !tm;
  const count = once ? 1 : ongoing ? Infinity : Math.max(1, Math.floor(tm / step));
  const end = tm ? addMonthsClamped(start, tm) : null;
  const stopDate = x.closed && x.closedOn ? parseDate(x.closedOn) : null;
  const payDate = (i: number): Date => (once ? start : addMonthsClamped(start, i * step));
  const lim = stopDate && stopDate < today ? stopDate : today;
  let k = 0;
  while (k < count && k < 2400 && payDate(k) <= lim) k++;
  return {
    start,
    count,
    end,
    paidCount: k,
    next: !x.closed && k < count ? payDate(k) : null,
    payDate,
    ongoing,
    once,
    matured: !!(end && today >= end),
    stopDate,
  };
}

/** Value at date D (§11.6). 0 for non-growing insurance. */
export function investmentValue(
  x: Investment,
  at: Date,
  today: Date,
  s = investmentSchedule(x, today),
): number {
  if (!s || !grows(x)) return 0;
  const r = num(x.ret) / 100;
  const g = (y: number): number => (1 + r) ** Math.max(0, y);
  let v = 0;
  let from = 0;
  if (has(x.currentValue) && +x.currentValue > 0) {
    v = +x.currentValue * g(yearsBetween(today, at));
    from = s.paidCount;
  }
  for (let i = from; i < Math.min(s.count, 2400); i++) {
    const p = s.payDate(i);
    if (p > at || (s.stopDate && p > s.stopDate)) break;
    if (s.end && p >= s.end && !s.once) break;
    v += num(x.amount) * g(yearsBetween(p, at));
  }
  return v;
}

/** Maturity value = value at the end date (null if no tenure). */
export function maturityValue(x: Investment, today: Date): number | null {
  const s = investmentSchedule(x, today);
  if (!s?.end) return null;
  return investmentValue(x, s.end, today, s);
}

/** Paid so far by the schedule. */
export const investmentPaid = (
  x: Investment,
  today: Date,
  s = investmentSchedule(x, today),
): number => (s ? s.paidCount * num(x.amount) : 0);

/** Normalised monthly outflow for active, recurring, non-matured items. */
export function monthlyOutflow(x: Investment, today: Date): number {
  const s = investmentSchedule(x, today);
  if (!s || x.closed || s.once || s.matured || s.next === null) return 0;
  return (num(x.amount) * FREQ_PER_YEAR[x.freq]) / 12;
}

export interface InvestmentTotals {
  /** Paid into growing items. */
  paid: number;
  /** Current value of growing items. */
  value: number;
  monthlyOutflow: number;
  /** Life cover from active term, LIC and ULIP. */
  cover: number;
  /** Premiums paid into non-growing insurance. */
  premiums: number;
  gain: number;
}

export function investmentTotals(list: readonly Investment[], today: Date): InvestmentTotals {
  let paid = 0,
    value = 0,
    out = 0,
    cover = 0,
    costBasis = 0,
    premiums = 0;
  for (const x of list) {
    const s = investmentSchedule(x, today);
    if (!s) continue;
    const p = investmentPaid(x, today, s);
    if (grows(x)) {
      paid += p;
      value += investmentValue(x, today, today, s);
      costBasis += has(x.currentValue) && +x.currentValue > 0 ? +x.currentValue : p;
    } else premiums += p;
    out += monthlyOutflow(x, today);
    if ((x.kind === 'term' || x.kind === 'lic' || x.kind === 'ulip') && !x.closed && !s.matured)
      cover += num(x.cover);
  }
  return { paid, value, monthlyOutflow: out, cover, premiums, gain: value - costBasis };
}

export interface InvestmentDue {
  investment: Investment;
  date: Date;
  key: ISODate;
  paid: boolean;
  overdue: boolean;
}

/** Tracked dues up to `until`, from track_from (default: this month) (§11.6). */
export function investmentDues(x: Investment, until: Date, today: Date): InvestmentDue[] {
  const s = investmentSchedule(x, today);
  if (!s || x.closed) return [];
  const from = parseDate(x.trackFrom) ?? new Date(today.getFullYear(), today.getMonth(), 1);
  const paid = x.paid ?? [];
  const out: InvestmentDue[] = [];
  for (let i = 0; i < Math.min(s.count, 2400); i++) {
    const d = s.payDate(i);
    if (d > until) break;
    if (s.end && !s.once && d >= s.end) break;
    if (d >= from) {
      const key = toLocalISODate(d);
      const isPaid = paid.includes(key);
      out.push({ investment: x, date: d, key, paid: isPaid, overdue: !isPaid && d < today });
    }
    if (s.once) break;
  }
  return out;
}

/**
 * Due rows for the next `days` days, plus overdue and those paid this month.
 * Home uses 15 days, Investments 30. Unpaid first, then by date.
 */
export function investmentDueRows(
  list: readonly Investment[],
  today: Date,
  days = 15,
): InvestmentDue[] {
  const lim = new Date(today.getFullYear(), today.getMonth(), today.getDate() + days);
  return list
    .flatMap((x) => investmentDues(x, lim, today))
    .filter((o) => !o.paid || sameMonth(o.date, today))
    .sort((a, b) => Number(a.paid) - Number(b.paid) || a.date.getTime() - b.date.getTime());
}
