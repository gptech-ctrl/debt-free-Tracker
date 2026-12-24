/** One project's financial statements (spec 2026-12-23, stage 2). Pure; money summed in paise. */
import { profitShares, type BizPartner, type BizRule } from './business.ts';
import type { ISODate } from './dates.ts';

export type Basis = 'cash' | 'accrual';
export interface Span {
  from: ISODate;
  to: ISODate;
}
export interface StatementOrder {
  id: string;
  ref: string;
  date: ISODate;
  delivery: ISODate | null;
  customer: string;
  cancelled: boolean;
  gross: number;
  discount: number;
  total: number;
  due: number;
  lines: { name: string; qty: number; price: number; cost: number | null }[];
  /** Its live invoice, on a GST project. */
  invoice?: { date: ISODate; tax: number; total: number };
}
export interface Receipt {
  orderId: string | null;
  date: ISODate;
  amount: number;
  mode: string | null;
}
export interface StatementExpense {
  id: string;
  title: string;
  supplier: string;
  date: ISODate;
  dueDate: ISODate | null;
  amount: number;
  category: string;
  personal: boolean;
  gst?: number | null;
  orderId?: string | null;
  pays: { date: ISODate; amount: number; mode: string | null; by?: string }[];
}
export interface StatementProject {
  name: string;
  rule: BizRule;
  partners: (BizPartner & { name: string })[];
  orders: StatementOrder[];
  receipts: Receipt[];
  expenses: StatementExpense[];
  /** GST registered: the P&L is without GST. */
  gstOn?: boolean;
  capital?: { partnerId: string; kind: string; date: ISODate; amount: number }[];
}
export interface CategoryAmount {
  category: string;
  amount: number;
}

/** Costs of making and sending the goods; every other category is an overhead. */
export const DIRECT_CATS: readonly string[] = ['materials', 'packing', 'printing', 'delivery'];

const paise = (n: number) => Math.round(n * 100);
const sum = <T>(list: readonly T[], of: (x: T) => number) =>
  list.reduce((a, x) => a + paise(of(x)), 0) / 100;
const minus = (a: number, ...b: number[]) => b.reduce((r, x) => r - paise(x), paise(a)) / 100;
const ratio = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 10000) / 10000 : null;
const within = (s: Span) => (x: { date: ISODate }) => x.date >= s.from && x.date <= s.to;
const business = (p: StatementProject) => p.expenses.filter((e) => !e.personal);
const party = (e: StatementExpense) => e.supplier.trim() || e.title;
/** The GST inside `amount` of an expense's money (all of it, or one payment). */
export const expenseTax = (p: StatementProject, e: StatementExpense, amount = e.amount) =>
  p.gstOn && e.gst && e.amount > 0 ? Math.round((paise(amount) * e.gst) / e.amount) / 100 : 0;
/** The GST inside money received for an order, in the invoice's proportion. */
export function receiptTax(p: StatementProject, x: Receipt): number {
  const inv = p.gstOn ? p.orders.find((o) => o.id === x.orderId)?.invoice : undefined;
  return inv && inv.total > 0 ? Math.round((paise(x.amount) * inv.tax) / inv.total) / 100 : 0;
}

/** Spend per category without GST: bills by their date, or (cash) payments by the day paid. */
export function categorySpend(p: StatementProject, span: Span, basis: Basis): CategoryAmount[] {
  const by = new Map<string, number>();
  for (const e of business(p)) {
    const amounts = basis === 'cash' ? e.pays.filter(within(span)) : [e].filter(within(span));
    for (const x of amounts)
      by.set(
        e.category,
        (by.get(e.category) ?? 0) + paise(x.amount) - paise(expenseTax(p, e, x.amount)),
      );
  }
  return [...by]
    .map(([category, v]) => ({ category, amount: v / 100 }))
    .sort((a, b) => b.amount - a.amount);
}

export function projectPnl(p: StatementProject, span: Span, basis: Basis) {
  const orders = p.orders.filter((o) => !o.cancelled).filter(within(span));
  const received = minus(
    sum(p.receipts.filter(within(span)), (x) => x.amount),
    sum(p.receipts.filter(within(span)), (x) => receiptTax(p, x)),
  );
  const gross = basis === 'cash' ? received : sum(orders, (o) => o.gross);
  const net = basis === 'cash' ? received : sum(orders, (o) => o.total);
  const spend = categorySpend(p, span, basis);
  const direct = spend.filter((c) => DIRECT_CATS.includes(c.category));
  const overheads = spend.filter((c) => !DIRECT_CATS.includes(c.category));
  const directTotal = sum(direct, (c) => c.amount);
  const overheadTotal = sum(overheads, (c) => c.amount);
  const grossProfit = minus(net, directTotal);
  const netProfit = minus(grossProfit, overheadTotal);
  const shares = profitShares(netProfit, p.partners, p.rule);
  return {
    gross,
    discounts: minus(gross, net),
    net,
    direct,
    directTotal,
    grossProfit,
    grossMargin: ratio(grossProfit, net),
    overheads,
    overheadTotal,
    netProfit,
    netMargin: ratio(netProfit, net),
    split: p.partners.map((x) => ({ name: x.name, amount: shares[x.id] ?? 0 })),
  };
}

/**
 * Each order's revenue less its items' cost, newest first. Cash: money received in the span,
 * with the cost in proportion to it, so an order paid over two periods costs once.
 */
export function orderPnl(p: StatementProject, span: Span, basis: Basis) {
  return p.orders
    .filter((o) => !o.cancelled)
    .flatMap((o) => {
      const receipts = p.receipts.filter((x) => x.orderId === o.id);
      const got = receipts.filter(within(span));
      if (basis === 'cash' ? !got.length : !within(span)(o)) return [];
      const revenue =
        basis === 'cash'
          ? minus(
              sum(got, (x) => x.amount),
              sum(got, (x) => receiptTax(p, x)),
            )
          : o.total;
      // The items, plus any expense recorded for this order.
      const tagged = business(p).filter((e) => e.orderId === o.id);
      const cost =
        (paise(sum(o.lines, (l) => l.qty * (l.cost ?? 0))) +
          paise(sum(tagged, (e) => minus(e.amount, expenseTax(p, e))))) /
        100;
      // Paise of the cost covered by the money received up to a day.
      const covered = (upTo: (date: ISODate) => boolean) => {
        const paid = sum(
          receipts.filter((x) => upTo(x.date)),
          (x) => x.amount,
        );
        // What the customer pays in all, GST included.
        const whole = (p.gstOn && o.invoice?.total) || o.total;
        return Math.round(paise(cost) * (whole > 0 ? Math.min(1, paid / whole) : 1));
      };
      const direct =
        basis === 'cash'
          ? (covered((d) => d <= span.to) - covered((d) => d < span.from)) / 100
          : cost;
      const profit = minus(revenue, direct);
      return [
        {
          id: o.id,
          ref: o.ref,
          date: o.date,
          client: o.customer,
          revenue,
          tax:
            basis === 'cash' ? sum(got, (x) => receiptTax(p, x)) : (p.gstOn && o.invoice?.tax) || 0,
          direct,
          profit,
          margin: ratio(profit, revenue),
          missingCost: o.lines.some((l) => l.cost == null),
          items: o.lines,
          receipts,
        },
      ];
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}
export type OrderPnlRow = ReturnType<typeof orderPnl>[number];

export interface CashEntry {
  date: ISODate;
  dir: 'in' | 'out';
  party: string;
  ref: string;
  category: string;
  mode: string;
  amount: number;
  /** GST inside the amount. */
  tax: number;
}

/** Money that actually moved. Payouts between partners stay inside the business: left out. */
export function cashFlow(p: StatementProject, span: Span) {
  const orderOf = new Map(p.orders.map((o) => [o.id, o]));
  const entries: CashEntry[] = [
    ...p.receipts.map((x) => {
      const o = orderOf.get(x.orderId ?? '');
      return {
        date: x.date,
        dir: 'in' as const,
        party: o?.customer ?? '',
        ref: o?.ref ?? '',
        category: 'sales',
        mode: x.mode ?? 'other',
        amount: x.amount,
        tax: receiptTax(p, x),
      };
    }),
    ...business(p).flatMap((e) =>
      e.pays.map((x) => ({
        date: x.date,
        dir: 'out' as const,
        party: party(e),
        ref: e.title,
        category: e.category,
        mode: x.mode ?? 'other',
        amount: x.amount,
        tax: expenseTax(p, e, x.amount),
      })),
    ),
  ]
    .filter(within(span))
    .sort((a, b) => a.date.localeCompare(b.date));
  const side = (dir: 'in' | 'out') => entries.filter((x) => x.dir === dir);
  const byMode = (dir: 'in' | 'out') => {
    const out: Record<string, number> = {};
    for (const x of side(dir)) out[x.mode] = (paise(out[x.mode] ?? 0) + paise(x.amount)) / 100;
    return out;
  };
  const inTotal = sum(side('in'), (x) => x.amount);
  const outTotal = sum(side('out'), (x) => x.amount);
  return {
    entries,
    inByMode: byMode('in'),
    outByMode: byMode('out'),
    in: inTotal,
    out: outTotal,
    net: minus(inTotal, outTotal),
  };
}

const DAY = 86_400_000;
export type AgeBucket = 'current' | 'd30' | 'd60' | 'older';
const bucketOf = (days: number): AgeBucket =>
  days <= 0 ? 'current' : days <= 30 ? 'd30' : days <= 60 ? 'd60' : 'older';

/** Unpaid orders as of `today`, aged from the delivery date (the order date without one). */
export function receivables(p: StatementProject, today: ISODate) {
  const rows = p.orders
    .filter((o) => !o.cancelled && o.due > 0)
    .map((o) => {
      const date = o.delivery ?? o.date;
      const days = Math.round((Date.parse(today) - Date.parse(date)) / DAY);
      return { ref: o.ref, client: o.customer, date, days, due: o.due, bucket: bucketOf(days) };
    })
    .sort((a, b) => b.days - a.days);
  const of = (b: AgeBucket) =>
    sum(
      rows.filter((r) => r.bucket === b),
      (r) => r.due,
    );
  return {
    rows,
    buckets: { current: of('current'), d30: of('d30'), d60: of('d60'), older: of('older') },
  };
}

/** What is still owed (now), and each supplier's bills and payments in the span. */
export function payables(p: StatementProject, span: Span) {
  const all = business(p).map((e) => {
    const paid = sum(e.pays, (x) => x.amount);
    return {
      party: party(e),
      title: e.title,
      date: e.date,
      dueDate: e.dueDate,
      amount: e.amount,
      paid,
      left: Math.max(0, minus(e.amount, paid)),
      billed: within(span)(e) ? e.amount : 0,
      paidInSpan: sum(e.pays.filter(within(span)), (x) => x.amount),
    };
  });
  const owed = all
    .filter((x) => x.left > 0)
    .map(({ billed: _b, paidInSpan: _p, ...x }) => x)
    .sort((a, b) => (a.dueDate ?? a.date).localeCompare(b.dueDate ?? b.date));
  const vendors = [...new Set(all.map((x) => x.party))]
    .map((name) => {
      const mine = all.filter((x) => x.party === name);
      return {
        party: name,
        billed: sum(mine, (x) => x.billed),
        paid: sum(mine, (x) => x.paidInSpan),
        left: sum(mine, (x) => x.left),
      };
    })
    .filter((v) => v.billed || v.paid || v.left)
    .sort((a, b) => a.party.localeCompare(b.party));
  return { owed, vendors };
}

export interface GstRow {
  date: ISODate;
  dir: 'output' | 'input';
  ref: string;
  party: string;
  taxable: number;
  tax: number;
}

/** GST collected and paid. Accrual: by invoice and bill date; cash: as the money moved. */
export function gstSummary(p: StatementProject, span: Span, basis: Basis) {
  const live = p.orders.filter((o) => !o.cancelled);
  const row = (
    dir: GstRow['dir'],
    date: ISODate,
    ref: string,
    who: string,
    amount: number,
    tax: number,
  ): GstRow => ({ dir, date, ref, party: who, taxable: minus(amount, tax), tax });
  const out =
    basis === 'cash'
      ? p.receipts.flatMap((x) => {
          const o = live.find((y) => y.id === x.orderId);
          return o ? [row('output', x.date, o.ref, o.customer, x.amount, receiptTax(p, x))] : [];
        })
      : live.flatMap((o) =>
          o.invoice
            ? [row('output', o.invoice.date, o.ref, o.customer, o.invoice.total, o.invoice.tax)]
            : [],
        );
  const paid = business(p).flatMap((e) =>
    (basis === 'cash' ? e.pays : [e]).map((x) =>
      row('input', x.date, e.title, party(e), x.amount, expenseTax(p, e, x.amount)),
    ),
  );
  const rows = [...out, ...paid]
    .filter((x) => x.tax)
    .filter(within(span))
    .sort((a, b) => a.date.localeCompare(b.date));
  const of = (dir: GstRow['dir']) =>
    sum(
      rows.filter((x) => x.dir === dir),
      (x) => x.tax,
    );
  return {
    rows,
    output: of('output'),
    input: of('input'),
    payable: minus(of('output'), of('input')),
  };
}

/** What each partner put in, paid for the business and took out, and their profit share. */
export function partnerLedger(p: StatementProject, span: Span, basis: Basis) {
  const entries = (p.capital ?? []).filter(within(span));
  const pays = business(p)
    .flatMap((e) => e.pays)
    .filter(within(span));
  const { split } = projectPnl(p, span, basis);
  return p.partners.map((m, i) => {
    const kind = (k: string) =>
      sum(
        entries.filter((x) => x.partnerId === m.id && x.kind === k),
        (x) => x.amount,
      );
    return {
      name: m.name,
      capital: kind('capital'),
      paidExpenses: sum(
        pays.filter((x) => x.by === m.id),
        (x) => x.amount,
      ),
      drawings: kind('drawing'),
      profitShare: split[i]!.amount,
    };
  });
}
