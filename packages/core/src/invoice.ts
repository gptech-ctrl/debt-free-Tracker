/**
 * Invoice and receipt: totals and A4 page layout (spec 2026-12-18 §5).
 * The layout is a list of draw operations per page, in PDF points (595 × 842), so the app can
 * draw it on a canvas for the preview and for the PDF. Costs never reach this data.
 */
export type InvoiceKind = 'invoice' | 'receipt';
export type Stamp = 'none' | 'unpaid' | 'partial' | 'paid';
export interface InvoiceItem {
  name: string;
  qty: number;
  price: number;
}
export interface InvoiceBusiness {
  name: string;
  address: string;
  phone: string;
  email: string;
  logo: string | null;
  bank: { on: boolean; name: string; account: string; ifsc: string; branch: string };
  upi: { on: boolean; id: string; qr: string | null };
  signature: { on: boolean; image: string | null; text: string };
}
export interface InvoiceData {
  kind: InvoiceKind;
  title: string;
  showNumber: boolean;
  number: string | null;
  date: string;
  due: string | null;
  business: InvoiceBusiness;
  billTo: { name: string; address: string; phone: string; email: string };
  items: InvoiceItem[];
  discount: number;
  delivery: number;
  taxPct: number;
  show: { tax: boolean; discount: boolean; delivery: boolean; advance: boolean; notes: boolean };
  /** Payments to show (dates already formatted). */
  payments: { date: string; amount: number }[];
  stamp: Stamp;
  notes: string;
  currency: string;
}
export interface InvoiceTotals {
  subtotal: number;
  discount: number;
  delivery: number;
  tax: number;
  total: number;
  advance: number;
  due: number;
  /** Suggested stamp from the amounts. */
  stamp: Stamp;
}

const p = (n: number) => Math.round(n * 100);
const r = (n: number) => n / 100;

export function invoiceTotals(d: InvoiceData): InvoiceTotals {
  const subtotal = d.items.reduce((a, i) => a + Math.round(i.qty * p(i.price)), 0);
  const discount = d.show.discount ? Math.min(subtotal, p(Math.max(0, d.discount))) : 0;
  const delivery = d.show.delivery ? p(Math.max(0, d.delivery)) : 0;
  const taxable = subtotal - discount;
  const tax = d.show.tax ? Math.round((taxable * Math.max(0, d.taxPct)) / 100) : 0;
  const total = taxable + tax + delivery;
  const advance = d.show.advance ? d.payments.reduce((a, x) => a + p(x.amount), 0) : 0;
  const due = Math.max(0, total - advance);
  const stamp: Stamp = total > 0 && due === 0 ? 'paid' : advance > 0 ? 'partial' : 'unpaid';
  return {
    subtotal: r(subtotal),
    discount: r(discount),
    delivery: r(delivery),
    tax: r(tax),
    total: r(total),
    advance: r(advance),
    due: r(due),
    stamp,
  };
}

export type DrawOp =
  | {
      t: 'text';
      x: number;
      y: number;
      s: string;
      size: number;
      weight: 400 | 600;
      font: 'serif' | 'sans';
      color: string;
      align?: 'left' | 'right' | 'center';
      italic?: boolean;
    }
  | {
      t: 'rect';
      x: number;
      y: number;
      w: number;
      h: number;
      fill?: string;
      stroke?: string;
      r?: number;
    }
  | { t: 'line'; x1: number; y1: number; x2: number; y2: number; color: string; width: number }
  | { t: 'image'; x: number; y: number; w: number; h: number; src: string }
  | { t: 'stamp'; x: number; y: number; s: string; color: string };

export type Measure = (s: string, size: number, weight: number, font: 'serif' | 'sans') => number;

export const A4 = { w: 595, h: 842 } as const;
const M = 44;
const BOTTOM = A4.h - 40;
const INK = '#14110f';
const MUTE = '#5d5a66';
const LINE = '#e4e4ea';
const STAMP: Record<Exclude<Stamp, 'none'>, [string, string]> = {
  paid: ['PAID', '#1b7447'],
  partial: ['PARTIALLY PAID', '#a86400'],
  unpaid: ['UNPAID', '#c4261c'],
};

/** Break text into lines no wider than `w` (long words are cut). */
export function wrapText(
  s: string,
  w: number,
  size: number,
  measure: Measure,
  weight = 400,
  font: 'serif' | 'sans' = 'sans',
): string[] {
  const out: string[] = [];
  for (const para of s.split(/\n/)) {
    let cur = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = cur ? `${cur} ${word}` : word;
      if (measure(next, size, weight, font) <= w) cur = next;
      else {
        if (cur) out.push(cur);
        let rest = word;
        while (measure(rest, size, weight, font) > w && rest.length > 1) {
          let n = rest.length - 1;
          while (n > 1 && measure(rest.slice(0, n), size, weight, font) > w) n--;
          out.push(rest.slice(0, n));
          rest = rest.slice(n);
        }
        cur = rest;
      }
    }
    if (cur) out.push(cur);
  }
  return out;
}

export function layoutInvoice(
  d: InvoiceData,
  measure: Measure,
  money: (n: number) => string,
): DrawOp[][] {
  const pages: DrawOp[][] = [[]];
  let ops = pages[0]!;
  const text = (x: number, y: number, s: string, o: Partial<Extract<DrawOp, { t: 'text' }>> = {}) =>
    ops.push({ t: 'text', x, y, s, size: 10, weight: 400, font: 'sans', color: INK, ...o });
  const tot = invoiceTotals(d);
  const b = d.business;

  // ---------------------------------------------------------------- header
  let y = M;
  let lx = M;
  if (b.logo) {
    ops.push({ t: 'image', x: M, y, w: 46, h: 46, src: b.logo });
    lx = M + 58;
  }
  let ly = y + 16;
  if (b.name) {
    for (const line of wrapText(b.name, 260, 18, measure, 600, 'serif')) {
      text(lx, ly, line, { size: 18, weight: 600, font: 'serif' });
      ly += 20;
    }
  }
  const contact = [b.phone, b.email].filter(Boolean).join(' · ');
  for (const line of [
    ...wrapText(b.address, 260, 9.5, measure),
    ...wrapText(contact, 260, 9.5, measure),
  ]) {
    text(lx, ly, line, { size: 9.5, color: MUTE });
    ly += 13;
  }
  let ry = y + 20;
  text(A4.w - M, ry, d.title || 'INVOICE', {
    size: 22,
    weight: 600,
    font: 'serif',
    align: 'right',
  });
  ry += 20;
  const meta: string[] = [];
  if (d.showNumber && d.number) meta.push(`No. ${d.number}`);
  meta.push(`Date ${d.date}`);
  if (d.kind === 'invoice' && d.due) meta.push(`Due ${d.due}`);
  for (const m of meta) {
    text(A4.w - M, ry, m, { size: 9.5, color: MUTE, align: 'right' });
    ry += 13;
  }
  y = Math.max(ly, ry, b.logo ? M + 46 : 0) + 22;

  // ---------------------------------------------------------------- bill to + stamp
  const billY = y;
  text(M, y, d.kind === 'receipt' ? 'RECEIVED FROM' : 'BILL TO', { size: 8, color: MUTE });
  y += 15;
  for (const line of wrapText(d.billTo.name, 300, 12, measure, 600)) {
    text(M, y, line, { size: 12, weight: 600 });
    y += 15;
  }
  const bc = [d.billTo.phone, d.billTo.email].filter(Boolean).join(' · ');
  for (const line of [
    ...wrapText(d.billTo.address, 300, 9.5, measure),
    ...wrapText(bc, 300, 9.5, measure),
  ]) {
    text(M, y, line, { size: 9.5, color: MUTE });
    y += 13;
  }
  if (d.stamp !== 'none') {
    const [s, color] = STAMP[d.stamp];
    ops.push({ t: 'stamp', x: A4.w - M - 70, y: billY + 22, s, color });
  }
  y += 14;

  // ---------------------------------------------------------------- items
  const cQty = A4.w - M - 190;
  const cRate = A4.w - M - 100;
  const cAmt = A4.w - M;
  const itemW = cQty - M - 50;
  const header = () => {
    text(M, y, 'ITEM', { size: 8, color: MUTE, weight: 600 });
    text(cQty, y, 'QTY', { size: 8, color: MUTE, weight: 600, align: 'right' });
    text(cRate, y, 'RATE', { size: 8, color: MUTE, weight: 600, align: 'right' });
    text(cAmt, y, 'AMOUNT', { size: 8, color: MUTE, weight: 600, align: 'right' });
    y += 7;
    ops.push({ t: 'line', x1: M, y1: y, x2: A4.w - M, y2: y, color: INK, width: 1.2 });
    y += 16;
  };
  const newPage = () => {
    ops = [];
    pages.push(ops);
    y = M;
  };
  header();
  for (const it of d.items) {
    const lines = wrapText(it.name, itemW, 10, measure);
    const h = lines.length * 13 + 9;
    if (y + h > BOTTOM) {
      newPage();
      header();
    }
    lines.forEach((l, i) => text(M, y + i * 13, l));
    text(cQty, y, String(it.qty), { align: 'right' });
    text(cRate, y, money(it.price), { align: 'right' });
    text(cAmt, y, money(Math.round(it.qty * it.price * 100) / 100), { align: 'right' });
    y += h - 4;
    ops.push({ t: 'line', x1: M, y1: y - 9, x2: A4.w - M, y2: y - 9, color: LINE, width: 0.8 });
    y += 4;
  }

  // ---------------------------------------------------------------- totals
  const rows: [string, string, boolean][] = [['Subtotal', money(tot.subtotal), false]];
  if (tot.discount) rows.push(['Discount', `− ${money(tot.discount)}`, false]);
  if (d.show.tax && tot.tax) rows.push([`Tax (${d.taxPct}%)`, money(tot.tax), false]);
  if (tot.delivery) rows.push(['Delivery', money(tot.delivery), false]);
  if (rows.length > 1) rows.push(['Total', money(tot.total), true]);
  if (tot.advance)
    rows.push([
      d.kind === 'receipt' ? 'Received' : 'Advance received',
      `− ${money(tot.advance)}`,
      false,
    ]);
  const showDue = d.kind === 'invoice' || tot.due > 0;
  const payLines = d.kind === 'receipt' ? d.payments.length : 0;
  const totalsH = rows.length * 18 + (showDue ? 30 : 0) + (payLines ? 20 + payLines * 14 : 0) + 10;
  if (y + totalsH > BOTTOM) newPage();
  const tx = A4.w - M - 220;
  y += 6;
  for (const [k, v, strong] of rows) {
    text(tx, y, k, { weight: strong ? 600 : 400 });
    text(A4.w - M, y, v, { align: 'right', weight: strong ? 600 : 400 });
    y += 18;
  }
  if (showDue) {
    ops.push({ t: 'line', x1: tx, y1: y - 10, x2: A4.w - M, y2: y - 10, color: INK, width: 1.2 });
    y += 6;
    text(tx, y, 'Balance due', { weight: 600 });
    text(A4.w - M, y, money(tot.due), { align: 'right', weight: 600, size: 15, font: 'serif' });
    y += 24;
  }
  if (payLines) {
    y += 6;
    text(tx, y, 'PAYMENTS', { size: 8, color: MUTE, weight: 600 });
    y += 14;
    for (const pm of d.payments) {
      text(tx, y, pm.date, { size: 9.5, color: MUTE });
      text(A4.w - M, y, money(pm.amount), { size: 9.5, align: 'right' });
      y += 14;
    }
  }
  y += 18;

  // ---------------------------------------------------------------- payment details
  const bankLines = b.bank.on
    ? [
        b.bank.name,
        b.bank.account && `A/c ${b.bank.account}`,
        b.bank.ifsc && `IFSC ${b.bank.ifsc}`,
        b.bank.branch,
      ].filter((s): s is string => !!s)
    : [];
  const qr = b.upi.on && b.upi.qr;
  const upiText = b.upi.on && b.upi.id;
  if (bankLines.length || qr || upiText) {
    const h = Math.max(
      bankLines.length ? 16 + bankLines.length * 13 : 0,
      qr ? 104 : upiText ? 30 : 0,
    );
    if (y + h > BOTTOM) newPage();
    if (bankLines.length) {
      text(M, y, 'BANK TRANSFER', { size: 8, color: MUTE, weight: 600 });
      bankLines.forEach((l, i) => text(M, y + 16 + i * 13, l, { size: 9.5 }));
    }
    if (qr) {
      const qx = A4.w - M - 80;
      ops.push({ t: 'image', x: qx, y: y - 6, w: 80, h: 80, src: qr });
      text(qx + 40, y + 88, 'Scan to pay by UPI', { size: 8, color: MUTE, align: 'center' });
      if (upiText) text(qx + 40, y + 99, b.upi.id, { size: 8, color: MUTE, align: 'center' });
    } else if (upiText) {
      text(A4.w - M, y, 'UPI', { size: 8, color: MUTE, weight: 600, align: 'right' });
      text(A4.w - M, y + 16, b.upi.id, { size: 9.5, align: 'right' });
    }
    y += h + 16;
  }

  // ---------------------------------------------------------------- notes + signature
  const notes = d.show.notes && d.notes.trim() ? wrapText(d.notes, 280, 9, measure) : [];
  const sig = b.signature.on && (b.signature.image || b.signature.text.trim());
  if (notes.length || sig) {
    const h = Math.max(notes.length * 12, sig ? 64 : 0);
    if (y + h > BOTTOM) newPage();
    notes.forEach((l, i) => text(M, y + i * 12, l, { size: 9, color: MUTE }));
    if (sig) {
      const sx = A4.w - M - 75;
      if (b.signature.image)
        ops.push({ t: 'image', x: sx - 60, y: y - 4, w: 120, h: 40, src: b.signature.image });
      else
        text(sx, y + 26, b.signature.text.trim(), {
          size: 18,
          font: 'serif',
          italic: true,
          color: '#33348a',
          align: 'center',
        });
      ops.push({
        t: 'line',
        x1: sx - 75,
        y1: y + 40,
        x2: sx + 75,
        y2: y + 40,
        color: INK,
        width: 0.8,
      });
      text(sx, y + 54, 'Authorised signature', { size: 8.5, color: MUTE, align: 'center' });
    }
  }
  if (pages.length > 1)
    pages.forEach((pg, i) =>
      pg.push({
        t: 'text',
        x: A4.w / 2,
        y: A4.h - 30,
        s: `Page ${i + 1} of ${pages.length}`,
        size: 8,
        weight: 400,
        font: 'sans',
        color: MUTE,
        align: 'center',
      }),
    );
  return pages;
}
