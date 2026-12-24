/** Business tracker maths: orders, profit, partner shares and settle-up (spec 2026-12-18 §5). */
import { simplifyDebts, type Transfer } from './split.ts';

export type BizSplitMode = 'equal' | 'percent' | 'fixed';
export type OrderStatus = 'to_make' | 'ready' | 'delivered' | 'cancelled';
export interface BizPartner {
  id: string;
  sharePct: number;
  fixedFee: number;
}
export interface BizRule {
  mode: BizSplitMode;
  /** How the profit left after fixed fees is shared (mode 'fixed' only). */
  restMode: 'equal' | 'percent';
}
export interface BizBillPayment {
  amount: number;
  paidBy: string;
}
export interface BizExpense {
  id: string;
  amount: number;
  /** Money paid towards this bill so far, and by which partner. */
  payments: BizBillPayment[];
  personal: boolean;
  category: string;
  /** GST inside `amount`, on a GST project. */
  gst?: number;
}
export type BillStatus = 'paid' | 'part' | 'unpaid';
export interface BizLine {
  productId: string | null;
  name: string;
  qty: number;
  unitPrice: number;
  unitCost: number | null;
}
export interface BizOrder {
  id: string;
  status: OrderStatus;
  lines: BizLine[];
  discount: number;
  delivery: number;
  /** Invoice tax on top, on a GST project. */
  tax?: number;
}
export interface BizPayment {
  id: string;
  orderId: string;
  amount: number;
  receivedBy: string;
  paidOn: string;
}
export interface BizPayout {
  id: string;
  from: string;
  to: string;
  amount: number;
}
export interface BizProject {
  rule: BizRule;
  partners: BizPartner[];
  expenses: BizExpense[];
  orders: BizOrder[];
  payments: BizPayment[];
  payouts: BizPayout[];
}

const paise = (n: number) => Math.round(n * 100);
const rupees = (p: number) => p / 100;

const taxShare = (tax: number, whole: number) => (whole > 0 ? Math.min(1, tax / whole) : 0);

/** Money paid towards a bill so far. */
export function billPaid(e: Pick<BizExpense, 'payments'>): number {
  return e.payments.reduce((a, x) => a + paise(x.amount), 0) / 100;
}

export function billStatus(e: Pick<BizExpense, 'amount' | 'payments'>): BillStatus {
  const paid = paise(billPaid(e));
  return paid >= paise(e.amount) ? 'paid' : paid > 0 ? 'part' : 'unpaid';
}

/** Line items − discount + delivery charge, never below 0. */
export function orderTotal(o: BizOrder): number {
  const lines = o.lines.reduce((a, l) => a + Math.round(l.qty * paise(l.unitPrice)), 0);
  return rupees(Math.max(0, lines - paise(o.discount) + paise(o.delivery)));
}

export function orderPaid(o: BizOrder, payments: readonly BizPayment[]): number {
  return rupees(
    payments.filter((p) => p.orderId === o.id).reduce((a, p) => a + paise(p.amount), 0),
  );
}

/** Split `total` paise by weights with the largest remainder, so the parts add up exactly. */
function apportion(
  total: number,
  ids: readonly string[],
  weights: readonly number[],
): Record<string, number> {
  const out: Record<string, number> = {};
  if (!ids.length) return out;
  let w = weights.map((x) => Math.max(0, x));
  let wsum = w.reduce((a, x) => a + x, 0);
  if (wsum <= 0) {
    w = ids.map(() => 1);
    wsum = ids.length;
  }
  const sign = total < 0 ? -1 : 1;
  const abs = Math.abs(total);
  const raw = w.map((x) => (abs * x) / wsum);
  const base = raw.map(Math.floor);
  let left = abs - base.reduce((a, x) => a + x, 0);
  const order = raw
    .map((x, i) => [x - Math.floor(x), i] as const)
    .sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  for (const [, i] of order) {
    if (left <= 0) break;
    base[i]! += 1;
    left -= 1;
  }
  ids.forEach((id, i) => (out[id] = sign * base[i]!));
  return out;
}

function sharesPaise(
  profit: number,
  partners: readonly BizPartner[],
  rule: BizRule,
): Record<string, number> {
  const ids = partners.map((p) => p.id);
  if (rule.mode === 'equal')
    return apportion(
      profit,
      ids,
      ids.map(() => 1),
    );
  if (rule.mode === 'percent')
    return apportion(
      profit,
      ids,
      partners.map((p) => p.sharePct),
    );
  const fees = partners.map((p) => paise(Math.max(0, p.fixedFee)));
  const rest = profit - fees.reduce((a, x) => a + x, 0);
  const r = apportion(
    rest,
    ids,
    rule.restMode === 'percent' ? partners.map((p) => p.sharePct) : ids.map(() => 1),
  );
  ids.forEach((id, i) => (r[id] = (r[id] ?? 0) + fees[i]!));
  return r;
}

/** Each partner's part of the profit (or loss); the parts add up to `profit` exactly. */
export function profitShares(
  profit: number,
  partners: readonly BizPartner[],
  rule: BizRule,
): Record<string, number> {
  const p = sharesPaise(paise(profit), partners, rule);
  return Object.fromEntries(Object.entries(p).map(([k, v]) => [k, rupees(v)]));
}

export interface PartnerLine {
  /** Business expenses this partner paid. */
  paid: number;
  /** Personal expenses (not paid back). */
  personal: number;
  share: number;
  /** Customer money this partner received. */
  collected: number;
  /** Payouts sent to / received from other partners. */
  sent: number;
  received: number;
  /** + gets money back, − owes money. */
  balance: number;
}
export interface BizSummary {
  /** Money amounts include GST; profit amounts leave it out. */
  billed: number;
  received: number;
  pending: number;
  expenses: number;
  /** Realized: received − expenses (all bills, paid or not). */
  profit: number;
  /** Money paid towards business bills so far. */
  billsPaid: number;
  /** Unpaid part of business bills, and how many bills aren't fully paid. */
  toPay: number;
  toPayCount: number;
  /** Received − bills paid so far: what Settle up shares, so balances add up to 0. */
  cashProfit: number;
  /** Billed − expenses, both without GST. */
  projected: number;
  /** GST collected less GST paid on bills: on money received, and on all orders. */
  gstDue: number;
  gstDueBilled: number;
  /** Each partner's part of the money made so far, without GST. */
  profitShare: Record<string, number>;
  partners: Record<string, PartnerLine>;
  transfers: Transfer[];
  byCategory: { category: string; amount: number }[];
}

export function bizSummary(p: BizProject): BizSummary {
  const live = p.orders.filter((o) => o.status !== 'cancelled');
  const billed = live.reduce((a, o) => a + paise(orderTotal(o)) + paise(o.tax ?? 0), 0);
  const outTax = live.reduce((a, o) => a + paise(o.tax ?? 0), 0);
  // The GST inside each receipt, in its order's proportion.
  const taxOf = new Map(
    p.orders.map((o) => [o.id, taxShare(o.tax ?? 0, orderTotal(o) + (o.tax ?? 0))]),
  );
  const outTaxReceived = p.payments.reduce(
    (a, x) => a + Math.round(paise(x.amount) * (taxOf.get(x.orderId) ?? 0)),
    0,
  );
  const received = p.payments.reduce((a, x) => a + paise(x.amount), 0);
  const pending = live.reduce(
    (a, o) =>
      a + Math.max(0, paise(orderTotal(o)) + paise(o.tax ?? 0) - paise(orderPaid(o, p.payments))),
    0,
  );
  const biz = p.expenses.filter((e) => !e.personal);
  const expenses = biz.reduce((a, e) => a + paise(e.amount), 0);
  const inTax = biz.reduce((a, e) => a + paise(e.gst ?? 0), 0);
  const profit = received - outTaxReceived - (expenses - inTax);
  let billsPaid = 0;
  let toPay = 0;
  let toPayCount = 0;
  let inTaxPaid = 0;
  for (const e of biz) {
    // Uncapped, so balances still add up to 0 if a bill was ever overpaid.
    const paid = paise(billPaid(e));
    billsPaid += paid;
    inTaxPaid += Math.round(paid * taxShare(e.gst ?? 0, e.amount));
    if (paid < paise(e.amount)) {
      toPay += paise(e.amount) - paid;
      toPayCount++;
    }
  }
  const cashProfit = received - billsPaid;
  const shares = sharesPaise(cashProfit, p.partners, p.rule);
  const lines: Record<string, Record<keyof PartnerLine, number>> = {};
  for (const pt of p.partners)
    lines[pt.id] = {
      paid: 0,
      personal: 0,
      share: shares[pt.id] ?? 0,
      collected: 0,
      sent: 0,
      received: 0,
      balance: 0,
    };
  const add = (id: string, k: keyof PartnerLine, v: number) => {
    const l = lines[id];
    if (l) l[k] += v;
  };
  for (const e of p.expenses)
    for (const x of e.payments) add(x.paidBy, e.personal ? 'personal' : 'paid', paise(x.amount));
  for (const x of p.payments) add(x.receivedBy, 'collected', paise(x.amount));
  for (const x of p.payouts) {
    add(x.from, 'sent', paise(x.amount));
    add(x.to, 'received', paise(x.amount));
  }
  const partners: Record<string, PartnerLine> = {};
  const balances: Record<string, number> = {};
  for (const [id, l] of Object.entries(lines)) {
    l.balance = l.paid + l.share - l.collected + l.sent - l.received;
    partners[id] = Object.fromEntries(
      Object.entries(l).map(([k, v]) => [k, rupees(v) || 0]),
    ) as unknown as PartnerLine;
    balances[id] = rupees(l.balance);
  }
  const cats = new Map<string, number>();
  for (const e of biz) cats.set(e.category, (cats.get(e.category) ?? 0) + paise(e.amount));
  return {
    billed: rupees(billed),
    received: rupees(received),
    pending: rupees(pending),
    expenses: rupees(expenses),
    profit: rupees(profit),
    billsPaid: rupees(billsPaid),
    toPay: rupees(toPay),
    toPayCount,
    cashProfit: rupees(cashProfit),
    projected: rupees(billed - outTax - (expenses - inTax)),
    gstDue: rupees(outTaxReceived - inTax),
    gstDueBilled: rupees(outTax - inTax),
    profitShare: profitShares(
      rupees(cashProfit - (outTaxReceived - inTaxPaid)),
      p.partners,
      p.rule,
    ),
    partners,
    transfers: simplifyDebts(balances),
    byCategory: [...cats]
      .map(([category, amount]) => ({ category, amount: rupees(amount) }))
      .sort((a, b) => b.amount - a.amount),
  };
}

/** Per product: quantity sold on orders that aren't cancelled, and margin (price − cost) ÷ price. */
export function productStats(
  p: BizProject,
): Record<string, { sold: number; margin: number | null }> {
  const out: Record<string, { sold: number; margin: number | null }> = {};
  for (const o of p.orders) {
    if (o.status === 'cancelled') continue;
    for (const l of o.lines) {
      if (!l.productId) continue;
      const cur = (out[l.productId] ??= { sold: 0, margin: null });
      cur.sold += l.qty;
      if (l.unitCost != null && l.unitPrice > 0)
        cur.margin = Math.round(((l.unitPrice - l.unitCost) / l.unitPrice) * 10000) / 10000;
    }
  }
  return out;
}
