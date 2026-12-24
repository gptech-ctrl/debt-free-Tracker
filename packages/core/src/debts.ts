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
  /** The interest that was due when it was paid (loan and gold), so an edit can count it again. */
  interestDue?: number;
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
  /** Cards: null = credit. A debit card has no bill or balance. */
  cardKind?: 'credit' | 'debit' | null;
  /** Date the debt was added. */
  createdAt?: ISODate | null;
}

export const isDebitCard = (d: Pick<Debt, 'type' | 'cardKind'>): boolean =>
  d.type === 'card' && d.cardKind === 'debit';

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
    payment.interestDue = i;
    next.balance = Math.max(0, d.balance - Math.max(0, amount - i));
  } else if (d.type === 'gold') {
    const i = num(d.monthlyInterest);
    payment.interest = Math.round(Math.min(i, amount));
    payment.interestDue = i;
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

/** A stored payment as `applyPaymentEdit` needs it (its debt_payments columns). */
export interface StoredPayment {
  amount: number;
  /** interest_part (loan and gold). */
  interest: number | null;
  /** principal_part: what the payment really took off the balance; null on old rows = amount. */
  principal: number | null;
  /** months_applied (chitty): the months it really added; missing = worked out from amount. */
  months?: number | null;
  /** interest_due (loan and gold): the interest due when it was paid; missing on old rows. */
  interestDue?: number | null;
}

export interface PaymentEdit {
  balance: number;
  monthsPaid: number | null;
  closed: boolean;
  /** The payment's new interest_part, principal_part and months_applied (null on a delete). */
  interest: number | null;
  principal: number | null;
  monthsApplied: number | null;
}

const r2 = (v: number): number => Math.round(v * 100) / 100;

/**
 * The debt once payment `old` is changed to `next` (0 = deleted), as update_debt_payment and
 * delete_debt_payment work it out: take back what the payment really took, then apply `next`
 * the way record_debt_payment does. Loan and gold count the interest that was due first, the
 * rest off the balance; an old payment with no interest_due keeps its interest instead.
 */
export function applyPaymentEdit(d: Debt, old: StoredPayment, next: number): PaymentEdit {
  const del = next <= 0;
  let monthsPaid = d.monthsPaid ?? null;
  let interest: number | null = null;
  let principal: number | null = null;
  let monthsApplied: number | null = null;
  let balance: number;
  let base = 0;
  if (d.type === 'chitty') {
    const inst = num(d.instalment);
    const total = num(d.totalMonths);
    const took = old.months ?? Math.max(1, Math.round(old.amount / (inst || old.amount)));
    const kept = Math.max(0, num(d.monthsPaid) - took);
    const months = del
      ? kept
      : Math.min(total, kept + Math.max(1, Math.round(next / (inst || next))));
    if (!del) monthsApplied = months - kept;
    monthsPaid = months;
    balance = (total - months) * inst;
  } else {
    base = d.balance + (old.principal ?? old.amount);
    // What counts as interest: the interest due if stored, else the payment's own interest.
    let owed = 0;
    if ((d.type === 'loan' || d.type === 'gold') && !del) {
      owed = old.interestDue ?? old.interest ?? 0;
      interest = Math.round(Math.min(owed, next));
      if (old.interestDue == null) owed = interest;
    }
    balance = del ? base : Math.max(0, base - Math.max(0, next - owed));
  }
  balance = r2(balance);
  if (!del && balance <= 0.5) balance = 0;
  if (d.type !== 'chitty' && !del) principal = r2(base - balance);
  const reopen = d.balance <= 0.5 && balance > 0.5;
  const closed = reopen ? false : !!d.closed || (!del && balance === 0);
  return { balance, monthsPaid, closed, interest, principal, monthsApplied };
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
  /** Money lent that is overdue, due or collected this month; in none of the totals above. */
  lent: MonthRow[];
}

/** Home's monthly summary (§7.1). */
export function monthSummary(debts: readonly Debt[], today: Date): MonthSummary {
  const owed = owedDebts(debts);
  const thisMonth = (list: readonly Debt[]) => {
    const out: MonthRow[] = [];
    for (const debt of list) {
      const info = dueInfo(debt, today);
      if (
        info.status === 'overdue' ||
        (info.status === 'paid' && sameMonth(info.paidCycle, today)) ||
        (info.status === 'upcoming' && sameMonth(info.due, today))
      )
        out.push({ debt, info });
    }
    return out;
  };
  const rows = thisMonth(owed);
  return {
    lent: thisMonth(lentDebts(debts)),
    rows,
    paidThisMonth: rows.reduce((s, r) => s + (r.info.status === 'paid' ? r.info.paidAmount : 0), 0),
    stillDue: rows.reduce((s, r) => s + (r.info.status !== 'paid' ? r.info.amount : 0), 0),
    totalOwed: owed.reduce((s, d) => s + d.balance, 0),
  };
}
