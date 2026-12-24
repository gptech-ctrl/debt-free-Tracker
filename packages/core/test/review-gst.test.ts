import { describe, expect, it } from 'vitest';
import { bizReport, bizSummary, type BizProject } from '../src';

// Sold 1,000 + 180 GST (half received), spent 236 of which 36 is GST (all paid).
const project: BizProject = {
  rule: { mode: 'equal', restMode: 'equal' },
  partners: [{ id: 'a', sharePct: 0, fixedFee: 0 }],
  expenses: [
    {
      id: 'e',
      amount: 236,
      gst: 36,
      payments: [{ amount: 236, paidBy: 'a' }],
      personal: false,
      category: 'materials',
    },
  ],
  orders: [
    {
      id: 'o',
      status: 'delivered',
      discount: 0,
      delivery: 0,
      tax: 180,
      lines: [{ productId: null, name: 'x', qty: 1, unitPrice: 1000, unitCost: null }],
    },
  ],
  payments: [{ id: 'p', orderId: 'o', amount: 590, receivedBy: 'a', paidOn: '2026-12-01' }],
  payouts: [],
};

describe('GST: money includes it, profit leaves it out', () => {
  it('summary', () => {
    const s = bizSummary(project);
    expect([s.billed, s.received, s.expenses, s.pending]).toEqual([1180, 590, 236, 590]);
    expect([s.profit, s.projected]).toEqual([300, 800]);
    expect([s.gstDue, s.gstDueBilled]).toEqual([54, 144]);
    // Settle up still shares the money; the profit share leaves GST out.
    expect(s.partners.a!.share).toBe(354);
    expect(s.profitShare.a).toBe(300);
  });

  it('business report', () => {
    const r = bizReport(
      [
        {
          id: '1',
          name: 'P',
          closed: false,
          rule: project.rule,
          partners: [{ ...project.partners[0]!, key: 'k', name: 'A' }],
          expenses: project.expenses.map((e) => ({ ...e, date: '2026-12-01' })),
          payments: [{ amount: 590, tax: 90, date: '2026-12-01' }],
          orders: [{ total: 1000, tax: 180, date: '2026-12-01', cancelled: false }],
        },
      ],
      { from: '2026-01-01', to: '2026-12-31' },
      ['k'],
    );
    expect(r.totals).toMatchObject({
      billed: 1180,
      income: 590,
      expense: 236,
      profit: 300,
      gst: 54,
      share: 300,
    });
  });
});
