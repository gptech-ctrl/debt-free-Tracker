/** Business reports across projects: a period and a partner filter (v2 §6). Pure. */
import type { ISODate } from './dates.ts';
import {
  billPaid,
  profitShares,
  type BizExpense,
  type BizPartner,
  type BizRule,
} from './business.ts';

export type PeriodKind = 'this_month' | 'last_month' | 'quarter' | 'year' | 'fy' | 'custom';
export interface Period {
  kind: PeriodKind;
  from: ISODate;
  to: ISODate;
  /** English label for the PDF and file names, e.g. "FY 2026–27", "Dec 2026". */
  label: string;
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const lastDay = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
const monthSpan = (y: number, m0: number, m1: number) => ({
  from: iso(y, m0, 1),
  to: iso(y, m1, lastDay(y, m1)),
});
/** "1 Dec 2026" from an ISO date. */
export const longDate = (s: ISODate): string => {
  const [y, m, d] = s.split('-').map(Number);
  return `${d} ${MON[(m ?? 1) - 1]} ${y}`;
};

export function periodFor(
  kind: PeriodKind,
  today: Date,
  custom?: { from: ISODate; to: ISODate },
): Period {
  const y = today.getFullYear();
  const m = today.getMonth();
  switch (kind) {
    case 'this_month':
      return { kind, ...monthSpan(y, m, m), label: `${MON[m]} ${y}` };
    case 'last_month': {
      const ly = m === 0 ? y - 1 : y;
      const lm = (m + 11) % 12;
      return { kind, ...monthSpan(ly, lm, lm), label: `${MON[lm]} ${ly}` };
    }
    case 'quarter': {
      const q = Math.floor(m / 3) * 3;
      return { kind, ...monthSpan(y, q, q + 2), label: `${MON[q]} – ${MON[q + 2]} ${y}` };
    }
    case 'year':
      return { kind, ...monthSpan(y, 0, 11), label: String(y) };
    case 'fy': {
      const s = m >= 3 ? y : y - 1;
      return {
        kind,
        from: iso(s, 3, 1),
        to: iso(s + 1, 2, 31),
        label: `FY ${s}–${String(s + 1).slice(2)}`,
      };
    }
    case 'custom': {
      const a = custom?.from ?? iso(y, m, 1);
      const b = custom?.to ?? iso(y, m, today.getDate());
      const [from, to] = a <= b ? [a, b] : [b, a];
      return { kind, from, to, label: `${longDate(from)} – ${longDate(to)}` };
    }
  }
}

/** Who a partner is across projects: linked account, else phone, else email, else name. */
export function personKey(p: {
  userId: string | null;
  phone: string | null;
  email: string | null;
  name: string;
}): string {
  if (p.userId) return `u:${p.userId}`;
  let digits = (p.phone ?? '').replace(/\D/g, '');
  if (digits.length === 10) digits = `91${digits}`;
  if (digits) return `p:${digits}`;
  const email = (p.email ?? '').trim().toLowerCase();
  if (email) return `e:${email}`;
  return `n:${p.name.trim().replace(/\s+/g, ' ').toLowerCase()}`;
}

export interface ReportProjectInput {
  id: string;
  name: string;
  closed: boolean;
  rule: BizRule;
  partners: (BizPartner & { key: string; name: string })[];
  expenses: (BizExpense & { date: ISODate })[];
  /** `tax`: the GST inside the money received, and on top of an order's total. */
  payments: { amount: number; date: ISODate; tax?: number }[];
  orders: { total: number; date: ISODate; cancelled: boolean; tax?: number }[];
}
export interface ReportRow {
  id: string;
  name: string;
  /** First and last money date of the project (to is null while it is active). */
  from: ISODate;
  to: ISODate | null;
  status: 'active' | 'settled';
  partners: string[];
  billed: number;
  income: number;
  expense: number;
  profit: number;
  /** GST collected less GST paid on this period's money: what is owed to the government. */
  gst: number;
  toPay: number;
  /** The picked people's share of this period's profit; null for all partners. */
  share: number | null;
}
export interface ReportTotals {
  projects: number;
  billed: number;
  income: number;
  expense: number;
  profit: number;
  gst: number;
  toPay: number;
  share: number | null;
}
export interface BizReport {
  rows: ReportRow[];
  /** Projects with money in the period that the picked people are not in. */
  hidden: number;
  totals: ReportTotals;
}

const paise = (n: number) => Math.round(n * 100);

export function bizReport(
  projects: readonly ReportProjectInput[],
  period: Pick<Period, 'from' | 'to'>,
  keys: readonly string[] | 'all',
): BizReport {
  const inP = (d: ISODate) => d >= period.from && d <= period.to;
  const rows: ReportRow[] = [];
  let hidden = 0;
  for (const p of projects) {
    const pays = p.payments.filter((x) => inP(x.date));
    const bills = p.expenses.filter((e) => !e.personal && inP(e.date));
    const orders = p.orders.filter((o) => !o.cancelled && inP(o.date));
    if (!pays.length && !bills.length && !orders.length) continue;
    const mine = keys === 'all' ? p.partners : p.partners.filter((x) => keys.includes(x.key));
    if (!mine.length) {
      hidden++;
      continue;
    }
    const income = pays.reduce((a, x) => a + paise(x.amount), 0);
    const expense = bills.reduce((a, e) => a + paise(e.amount), 0);
    const toPay = bills.reduce((a, e) => a + Math.max(0, paise(e.amount) - paise(billPaid(e))), 0);
    const billed = orders.reduce((a, o) => a + paise(o.total) + paise(o.tax ?? 0), 0);
    const gst =
      pays.reduce((a, x) => a + paise(x.tax ?? 0), 0) -
      bills.reduce((a, e) => a + paise(e.gst ?? 0), 0);
    const profit = (income - expense - gst) / 100;
    let share: number | null = null;
    if (keys !== 'all') {
      const shares = profitShares(profit, p.partners, p.rule);
      share = mine.reduce((a, x) => a + paise(shares[x.id] ?? 0), 0) / 100;
    }
    const dates = [
      ...p.payments.map((x) => x.date),
      ...p.expenses.map((x) => x.date),
      ...p.orders.map((x) => x.date),
    ].sort();
    rows.push({
      id: p.id,
      name: p.name,
      from: dates[0]!,
      to: p.closed ? dates[dates.length - 1]! : null,
      status: p.closed ? 'settled' : 'active',
      partners: p.partners.map((x) => x.name),
      billed: billed / 100,
      income: income / 100,
      expense: expense / 100,
      profit,
      gst: gst / 100,
      toPay: toPay / 100,
      share,
    });
  }
  const tot = (k: 'billed' | 'income' | 'expense' | 'profit' | 'gst' | 'toPay') =>
    rows.reduce((a, r) => a + paise(r[k]), 0) / 100;
  return {
    rows,
    hidden,
    totals: {
      projects: rows.length,
      billed: tot('billed'),
      income: tot('income'),
      expense: tot('expense'),
      profit: tot('profit'),
      gst: tot('gst'),
      toPay: tot('toPay'),
      share: keys === 'all' ? null : rows.reduce((a, r) => a + paise(r.share ?? 0), 0) / 100,
    },
  };
}
