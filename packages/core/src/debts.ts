/** Debts: due status, amount due and payment effects (§11.1, §11.2). */
import {
  type ISODate,
  daysBetween,
  dueOn,
  parseDate,
  sameMonth,
  toISOMonth,
  toLocalISODate,
} from './dates.ts';

export type DebtType = 'loan' | 'gold' | 'card' | 'chitty' | 'paylater' | 'lent' | 'borrowed';
export const DEBT_TYPES: readonly DebtType[] = [
  'loan',
  'gold',
  'card',
  'chitty',
  'paylater',
  'lent',
  'borrowed',
];
/** Lump-sum types use a due date instead of a monthly due day. */
export const LUMP_TYPES: ReadonlySet<DebtType> = new Set(['paylater', 'lent', 'borrowed']);
export const isLump = (t: DebtType): boolean => LUMP_TYPES.has(t);

export interface DebtPayment {
  date: ISODate;
  amount: number;
  /** Interest part (loan and gold only). */
  interest?: number;
}

export interface Debt {
  id: string;
  type: DebtType;
  name: string;
  sub?: string | null;
  balance: number;
  /** Annual interest rate %. */
  rate?: number | null;
  emi?: number | null;
  dueDay?: number | null;
  dueDate?: ISODate | null;
  monthlyInterest?: number | null;
  renewalDate?: ISODate | null;
  limit?: number | null;
  minDue?: number | null;
  instalment?: number | null;
  totalMonths?: number | null;
  monthsPaid?: number | null;
  closed?: boolean;
  payments?: DebtPayment[];
  /** Cards: day of the month the statement is generated (1–31). */
  statementDay?: number | null;
  /** Cards: statement date of the last bill the user entered. */
  lastBillOn?: ISODate | null;
  /** Date the debt was added. */
  createdAt?: ISODate | null;
}

const num = (v: number | null | undefined): number => +(v ?? 0) || 0;

/** Monthly interest rate used in calculations. Chitty, Pay Later and lent are 0. */
export function debtRate(d: Pick<Debt, 'type' | 'rate'>): number {
  return d.type === 'chitty' || d.type === 'paylater' || d.type === 'lent' ? 0 : num(d.rate) / 1200;
}

/** Open: not closed and balance above ₹0.5. */
export function isActive(d: Pick<Debt, 'closed' | 'balance'>): boolean {
  return !d.closed && d.balance > 0.5;
}

/** Amount due this cycle (§11.1 table). */
export function amountDue(d: Debt): number {
  switch (d.type) {
    case 'loan':
      return Math.min(num(d.emi), d.balance);
    case 'gold':
      return num(d.monthlyInterest);
    case 'chitty':
      return num(d.instalment);
    default:
      return d.balance;
  }
}

export type DueInfo =
  | { status: 'none' }
  | { status: 'overdue'; due: Date; amount: number; daysLate: number }
  | { status: 'upcoming'; due: Date; amount: number; daysLeft: number }
  | {
      status: 'paid';
      /** Next due date (next month's). */
      due: Date;
      amount: number;
      daysLeft: number;
      /** The cycle that was paid. */
      paidCycle: Date;
      paidAmount: number;
    };

/** Due status of a debt on `today` (§11.1). */
export function dueInfo(d: Debt, today: Date): DueInfo {
  if (!isActive(d)) return { status: 'none' };
  if (isLump(d.type)) {
    const due = parseDate(d.dueDate);
    if (!due) return { status: 'none' };
    return today > due
      ? { status: 'overdue', due, amount: d.balance, daysLate: daysBetween(due, today) }
      : { status: 'upcoming', due, amount: d.balance, daysLeft: daysBetween(today, due) };
  }
  if (!d.dueDay) return { status: 'none' };
  const day = +d.dueDay;
  const cur = dueOn(today.getFullYear(), today.getMonth(), day);
  const ym = toISOMonth(cur);
  const amount = amountDue(d);
  const paidNow = (d.payments ?? []).filter((p) => p.date.slice(0, 7) === ym);
  if (paidNow.length) {
    const next = dueOn(today.getFullYear(), today.getMonth() + 1, day);
    return {
      status: 'paid',
      due: next,
      amount,
      daysLeft: daysBetween(today, next),
      paidCycle: cur,
      paidAmount: paidNow.reduce((s, p) => s + p.amount, 0),
    };
  }
  if (today > cur)
    return { status: 'overdue', due: cur, amount, daysLate: daysBetween(cur, today) };
  return { status: 'upcoming', due: cur, amount, daysLeft: daysBetween(today, cur) };
}

export interface PaymentResult {
  debt: Debt;
  payment: DebtPayment;
  /** True when this payment closed the debt ("Closed. One debt down!"). */
  closed: boolean;
}

/** Apply a payment (§11.2). Pure: returns a new debt and leaves the input untouched. */
export function applyPayment(d: Debt, amount: number, date: ISODate): PaymentResult {
  const next: Debt = { ...d, payments: [...(d.payments ?? [])] };
  const payment: DebtPayment = { date, amount };
  if (d.type === 'loan') {
    const i = d.balance * debtRate(d);
    payment.interest = Math.round(Math.min(i, amount));
    next.balance = Math.max(0, d.balance - Math.max(0, amount - i));
  } else if (d.type === 'gold') {
    const i = num(d.monthlyInterest);
    payment.interest = Math.round(Math.min(i, amount));
    next.balance = Math.max(0, d.balance - Math.max(0, amount - i));
  } else if (d.type === 'chitty') {
    const total = num(d.totalMonths);
    const inst = num(d.instalment);
    next.monthsPaid = Math.min(
      total,
      num(d.monthsPaid) + Math.max(1, Math.round(amount / (inst || amount))),
    );
    next.balance = (total - next.monthsPaid) * inst;
  } else {
    next.balance = Math.max(0, d.balance - amount);
  }
  next.payments!.push(payment);
  let closed = false;
  if (next.balance <= 0.5) {
    next.balance = 0;
    next.closed = true;
    closed = true;
  }
  return { debt: next, payment, closed };
}

/** Quick "Mark paid": records the amount due, dated today (§11.2). */
export function markPaid(d: Debt, today: Date): PaymentResult {
  return applyPayment(d, amountDue(d), toLocalISODate(today));
}

/** Debts the user owes: active and not money lent. */
export const owedDebts = (debts: readonly Debt[]): Debt[] =>
  debts.filter((d) => isActive(d) && d.type !== 'lent');

/** Money to collect: active money lent. */
export const lentDebts = (debts: readonly Debt[]): Debt[] =>
  debts.filter((d) => isActive(d) && d.type === 'lent');

export interface MonthRow {
  debt: Debt;
  info: Exclude<DueInfo, { status: 'none' }>;
}

export interface MonthSummary {
  /** Overdue, paid this month, and upcoming this month. */
  rows: MonthRow[];
  paidThisMonth: number;
  stillDue: number;
  totalOwed: number;
}

/** Home's monthly summary (§7.1). */
export function monthSummary(debts: readonly Debt[], today: Date): MonthSummary {
  const owed = owedDebts(debts);
  const rows: MonthRow[] = [];
  for (const debt of owed) {
    const info = dueInfo(debt, today);
    if (
      info.status === 'overdue' ||
      (info.status === 'paid' && sameMonth(info.paidCycle, today)) ||
      (info.status === 'upcoming' && sameMonth(info.due, today))
    )
      rows.push({ debt, info });
  }
  return {
    rows,
    paidThisMonth: rows.reduce((s, r) => s + (r.info.status === 'paid' ? r.info.paidAmount : 0), 0),
    stillDue: rows.reduce((s, r) => s + (r.info.status !== 'paid' ? r.info.amount : 0), 0),
    totalOwed: owed.reduce((s, d) => s + d.balance, 0),
  };
}
