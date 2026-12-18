import { describe, expect, it } from 'vitest';
import { invoiceTotals, layoutInvoice, pdfFromJpegs, type DrawOp, type InvoiceData } from '../src';

const money = (n: number) => '₹' + n.toLocaleString('en-IN');
const measure = (s: string, size: number) => s.length * size * 0.5;

function meera(): InvoiceData {
  return {
    kind: 'invoice',
    title: 'INVOICE',
    showNumber: true,
    number: 'INV-2026-002',
    date: '18 Dec 2026',
    due: '24 Dec 2026',
    business: {
      name: "Anu's Kitchen",
      address: '12 Rose Lane, Kochi, Kerala 682020',
      phone: '9812345621',
      email: 'hello@anuskitchen.in',
      logo: null,
      bank: {
        on: true,
        name: 'Anu Thomas',
        account: '000011114521',
        ifsc: 'SBIN0001234',
        branch: 'SBI, Kakkanad',
      },
      upi: { on: true, id: 'anukitchen@upi', qr: null },
      signature: { on: true, image: null, text: 'Anu' },
    },
    billTo: {
      name: 'Meera Nair',
      address: 'Flat 4B, Palm Court, Edappally',
      phone: '9712345608',
      email: '',
    },
    items: [
      { name: 'Plum cake 1 kg', qty: 5, price: 900 },
      { name: 'Plum cake 250 g', qty: 10, price: 350 },
    ],
    discount: 0,
    delivery: 0,
    taxPct: 0,
    show: { tax: false, discount: false, delivery: false, advance: true, notes: true },
    payments: [{ date: '12 Dec 2026', amount: 3500 }],
    stamp: 'partial',
    notes: 'Please pay the balance before delivery.',
    currency: 'INR',
  };
}

const texts = (pages: DrawOp[][]) =>
  pages.flat().flatMap((o) => (o.t === 'text' || o.t === 'stamp' ? [o.s] : []));
const all = (pages: DrawOp[][]) => texts(pages).join('\n');

describe('invoice totals', () => {
  it('subtotal, advance and balance due', () => {
    expect(invoiceTotals(meera())).toEqual({
      subtotal: 8000,
      discount: 0,
      delivery: 0,
      tax: 0,
      total: 8000,
      advance: 3500,
      due: 4500,
      stamp: 'partial',
    });
  });
  it('tax is on the amount after discount; delivery added after tax', () => {
    const d = meera();
    d.discount = 1000;
    d.delivery = 200;
    d.taxPct = 5;
    d.show = { ...d.show, tax: true, discount: true, delivery: true };
    const t = invoiceTotals(d);
    expect(t.tax).toBe(350);
    expect(t.total).toBe(7550);
    expect(t.due).toBe(4050);
  });
  it('hidden rows do not count', () => {
    const d = meera();
    d.discount = 1000;
    expect(invoiceTotals(d).total).toBe(8000);
  });
  it('without the advance row the whole total is due', () => {
    const d = meera();
    d.show.advance = false;
    expect(invoiceTotals(d)).toMatchObject({ advance: 0, due: 8000, stamp: 'unpaid' });
  });
  it('stamp suggestion: paid when fully paid', () => {
    const d = meera();
    d.payments.push({ date: '20 Dec 2026', amount: 4500 });
    expect(invoiceTotals(d)).toMatchObject({ due: 0, stamp: 'paid' });
  });
});

describe('invoice layout', () => {
  it('one page with the key texts and no costs', () => {
    const pages = layoutInvoice(meera(), measure, money);
    expect(pages).toHaveLength(1);
    const s = all(pages);
    for (const want of [
      'INVOICE',
      'INV-2026-002',
      "Anu's Kitchen",
      'Meera Nair',
      '₹4,500',
      '₹8,000',
      'PARTIALLY PAID',
      'SBIN0001234',
      'anukitchen@upi',
      'Anu',
    ])
      expect(s).toContain(want);
    expect(s).not.toContain('520');
  });
  it('the number can be hidden', () => {
    const d = meera();
    d.showNumber = false;
    expect(all(layoutInvoice(d, measure, money))).not.toContain('INV-2026-002');
  });
  it('bank details and UPI can be hidden', () => {
    const d = meera();
    d.business.bank.on = false;
    d.business.upi.on = false;
    const s = all(layoutInvoice(d, measure, money));
    expect(s).not.toContain('SBIN0001234');
    expect(s).not.toContain('anukitchen@upi');
  });
  it('images are drawn when given', () => {
    const d = meera();
    d.business.logo = 'data:image/png;base64,AAA';
    d.business.upi.qr = 'data:image/png;base64,BBB';
    const imgs = layoutInvoice(d, measure, money)
      .flat()
      .filter((o) => o.t === 'image');
    expect(imgs.map((o) => (o as { src: string }).src)).toEqual([
      'data:image/png;base64,AAA',
      'data:image/png;base64,BBB',
    ]);
  });
  it('no stamp when set to none', () => {
    const d = meera();
    d.stamp = 'none';
    expect(
      layoutInvoice(d, measure, money)
        .flat()
        .some((o) => o.t === 'stamp'),
    ).toBe(false);
  });
  it('40 items flow over several pages, each with the table header', () => {
    const d = meera();
    d.items = Array.from({ length: 40 }, (_, i) => ({ name: `Item ${i + 1}`, qty: 1, price: 100 }));
    const pages = layoutInvoice(d, measure, money);
    expect(pages.length).toBeGreaterThanOrEqual(2);
    for (const p of pages)
      if (p.some((o) => o.t === 'text' && /^Item \d+$/.test(o.s)))
        expect(p.some((o) => o.t === 'text' && o.s === 'ITEM')).toBe(true);
    for (const p of pages)
      for (const o of p) if (o.t === 'text') expect(o.y).toBeLessThanOrEqual(842 - 30);
    expect(all(pages)).toContain('Item 40');
    const last = pages[pages.length - 1]!;
    expect(last.some((o) => o.t === 'text' && o.s === 'Balance due')).toBe(true);
  });
  it('a long address wraps onto more lines', () => {
    const d = meera();
    d.billTo.address =
      'A very long address line that goes on and on, Edappally, Kochi, Ernakulam district, Kerala 682024';
    const lines = texts(layoutInvoice(d, measure, money)).filter((s) =>
      /Kochi|Edappally|Kerala|address/.test(s),
    );
    expect(lines.length).toBeGreaterThanOrEqual(2);
  });
  it('a receipt says RECEIPT, lists the payments and has no due date', () => {
    const d = meera();
    d.kind = 'receipt';
    d.title = 'RECEIPT';
    d.due = null;
    d.stamp = 'paid';
    const s = all(layoutInvoice(d, measure, money));
    expect(s).toContain('RECEIPT');
    expect(s).toContain('12 Dec 2026');
    expect(s).not.toContain('Due ');
  });
});

describe('pdf writer', () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const pdf = pdfFromJpegs([
    { jpeg, width: 10, height: 14 },
    { jpeg, width: 10, height: 14 },
  ]);
  const s = new TextDecoder('latin1').decode(pdf);
  it('is a PDF with two pages', () => {
    expect(s.startsWith('%PDF-1.4')).toBe(true);
    expect(s.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(s).toContain('/Count 2');
    expect(s.match(/\/Subtype \/Image/g)).toHaveLength(2);
    expect(s).toContain('/Filter /DCTDecode');
  });
  it('xref offsets point at their objects', () => {
    const start = Number(/startxref\s+(\d+)/.exec(s)![1]);
    const xref = s.slice(start);
    const offsets = [...xref.matchAll(/^(\d{10}) 00000 n/gm)].map((m) => Number(m[1]));
    expect(offsets.length).toBeGreaterThan(3);
    offsets.forEach((o, i) => expect(s.slice(o, o + 12)).toMatch(new RegExp(`^${i + 1} 0 obj`)));
  });
});
