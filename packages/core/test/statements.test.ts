import { describe, expect, it } from 'vitest';
import {
  bizSummary,
  cashFlow,
  categorySpend,
  gstSummary,
  partnerLedger,
  orderPnl,
  payables,
  projectPnl,
  receivables,
  type StatementProject,
} from '../src/index.ts';

const project = (over: Partial<StatementProject> = {}): StatementProject => ({
  name: 'Cakes',
  rule: { mode: 'equal', restMode: 'equal' },
  partners: [
    { id: 'a', name: 'Anu', sharePct: 50, fixedFee: 0 },
    { id: 'r', name: 'Riya', sharePct: 50, fixedFee: 0 },
  ],
  orders: [
    {
      id: 'o1',
      ref: 'INV-1',
      date: '2026-12-05',
      delivery: '2026-12-13',
      customer: 'Meera',
      cancelled: false,
      gross: 1050,
      discount: 100,
      total: 950,
      due: 550,
      lines: [{ name: 'Cake', qty: 2, price: 500, cost: 200 }],
    },
  ],
  receipts: [{ orderId: 'o1', date: '2026-12-06', amount: 400, mode: 'upi' }],
  expenses: [
    {
      id: 'e1',
      title: 'Flour',
      supplier: 'Mill',
      date: '2026-12-02',
      dueDate: '2026-12-30',
      amount: 300,
      category: 'materials',
      personal: false,
      pays: [{ date: '2026-12-02', amount: 100, mode: 'cash' }],
    },
    {
      id: 'e2',
      title: 'Ads',
      supplier: '',
      date: '2026-12-03',
      dueDate: null,
      amount: 90,
      category: 'marketing',
      personal: false,
      pays: [{ date: '2026-12-03', amount: 90, mode: 'upi' }],
    },
    {
      id: 'e3',
      title: 'Mine',
      supplier: '',
      date: '2026-12-03',
      dueDate: null,
      amount: 999,
      category: 'other',
      personal: true,
      pays: [{ date: '2026-12-03', amount: 999, mode: 'upi' }],
    },
  ],
  ...over,
});
const dec = { from: '2026-12-01', to: '2026-12-31' };

describe('statements', () => {
  it('P&L, accrual: by order and expense date, personal left out', () => {
    expect(projectPnl(project(), dec, 'accrual')).toMatchObject({
      gross: 1050,
      discounts: 100,
      net: 950,
      direct: [{ category: 'materials', amount: 300 }],
      directTotal: 300,
      grossProfit: 650,
      overheads: [{ category: 'marketing', amount: 90 }],
      overheadTotal: 90,
      netProfit: 560,
      netMargin: 0.5895,
      split: [
        { name: 'Anu', amount: 280 },
        { name: 'Riya', amount: 280 },
      ],
    });
  });
  it('P&L, cash: money received and payments made', () => {
    expect(projectPnl(project(), dec, 'cash')).toMatchObject({
      gross: 400,
      discounts: 0,
      net: 400,
      directTotal: 100,
      netProfit: 210,
    });
  });
  it('order P&L: item costs, and a missing cost is marked', () => {
    expect(orderPnl(project(), dec, 'accrual')).toMatchObject([
      { ref: 'INV-1', revenue: 950, direct: 400, profit: 550, margin: 0.5789, missingCost: false },
    ]);
    const p = project();
    p.orders[0]!.lines[0]!.cost = null;
    expect(orderPnl(p, dec, 'cash')).toMatchObject([
      { revenue: 400, direct: 0, missingCost: true },
    ]);
  });
  it('order P&L, cash: the cost follows the money, counted once across periods', () => {
    const p = project({
      receipts: [
        { orderId: 'o1', date: '2026-11-20', amount: 400, mode: 'upi' },
        { orderId: 'o1', date: '2026-12-06', amount: 550, mode: 'upi' },
      ],
    });
    const nov = orderPnl(p, { from: '2026-11-01', to: '2026-11-30' }, 'cash')[0]!;
    const later = orderPnl(p, dec, 'cash')[0]!;
    expect([nov.direct, nov.profit]).toEqual([168.42, 231.58]);
    expect([later.direct, later.profit]).toEqual([231.58, 318.42]);
  });
  it('cash flow is money in and out by mode', () => {
    expect(cashFlow(project(), dec)).toMatchObject({
      in: 400,
      out: 190,
      net: 210,
      inByMode: { upi: 400 },
      outByMode: { cash: 100, upi: 90 },
    });
  });
  it('A/R ages by delivery date; an overpaid order is not negative', () => {
    expect(receivables(project(), '2026-12-23').buckets).toEqual({
      current: 0,
      d30: 550,
      d60: 0,
      older: 0,
    });
    expect(receivables(project(), '2026-12-10').buckets.current).toBe(550);
    expect(receivables(project(), '2027-03-01').buckets.older).toBe(550);
    const paid = project();
    paid.orders[0]!.due = 0;
    expect(receivables(paid, '2026-12-23').rows).toEqual([]);
  });
  it('A/P: what is still owed, and each supplier', () => {
    const r = payables(project(), dec);
    expect(r.owed).toMatchObject([{ party: 'Mill', amount: 300, paid: 100, left: 200 }]);
    expect(r.vendors).toEqual([
      { party: 'Ads', billed: 90, paid: 90, left: 0 },
      { party: 'Mill', billed: 300, paid: 100, left: 200 },
    ]);
  });
  it('spend by category, biggest first', () => {
    expect(categorySpend(project(), dec, 'accrual')).toEqual([
      { category: 'materials', amount: 300 },
      { category: 'marketing', amount: 90 },
    ]);
  });
  it('an empty project: zeros and no margins', () => {
    const p = project({ orders: [], receipts: [], expenses: [] });
    expect(projectPnl(p, dec, 'accrual')).toMatchObject({
      net: 0,
      netProfit: 0,
      grossMargin: null,
      netMargin: null,
    });
  });
});

/** 1,000 order invoiced at 18%, and a 118 expense holding 18 GST. */
function registered() {
  const base = project();
  return project({
    gstOn: true,
    orders: [
      {
        ...base.orders[0]!,
        gross: 1000,
        discount: 0,
        total: 1000,
        due: 0,
        lines: [{ name: 'Cake', qty: 2, price: 500, cost: 200 }],
        invoice: { date: '2026-12-06', tax: 180, total: 1180 },
      },
    ],
    receipts: [{ orderId: 'o1', date: '2026-12-07', amount: 1180, mode: 'upi' }],
    expenses: [
      {
        id: 'g',
        title: 'Boxes',
        supplier: 'Mill',
        date: '2026-12-02',
        dueDate: null,
        amount: 118,
        category: 'packing',
        personal: false,
        gst: 18,
        orderId: null,
        pays: [{ date: '2026-12-02', amount: 118, mode: 'upi', by: 'a' }],
      },
    ],
  });
}

describe('statements with GST, order costs and capital', () => {
  it('GST: output from the invoice, input from the expense, payable the difference', () => {
    for (const basis of ['accrual', 'cash'] as const)
      expect(gstSummary(registered(), dec, basis)).toMatchObject({
        output: 180,
        input: 18,
        payable: 162,
      });
  });
  it('P&L leaves GST out; cash flow keeps the full money', () => {
    for (const basis of ['accrual', 'cash'] as const)
      expect(projectPnl(registered(), dec, basis)).toMatchObject({
        net: 1000,
        directTotal: 100,
        netProfit: 900,
      });
    expect(cashFlow(registered(), dec)).toMatchObject({ in: 1180, out: 118 });
  });
  it('with the switch off GST is ignored', () => {
    const p = { ...registered(), gstOn: false };
    expect(projectPnl(p, dec, 'cash')).toMatchObject({ net: 1180, directTotal: 118 });
  });
  it('an expense for an order adds to that order’s direct cost', () => {
    const p = project();
    p.expenses.push({
      ...p.expenses[1]!,
      id: 'r',
      amount: 50,
      orderId: 'o1',
      pays: [],
    });
    expect(orderPnl(p, dec, 'accrual')[0]).toMatchObject({ direct: 450, profit: 500 });
  });
  it('partner ledger: capital, paid, drawings and share', () => {
    const p = project({
      capital: [
        { partnerId: 'a', kind: 'capital', date: '2026-12-01', amount: 5000 },
        { partnerId: 'a', kind: 'drawing', date: '2026-12-09', amount: 700 },
        { partnerId: 'r', kind: 'capital', date: '2025-01-01', amount: 9 },
      ],
    });
    p.expenses[0]!.pays[0]!.by = 'r';
    expect(partnerLedger(p, dec, 'accrual')).toEqual([
      { name: 'Anu', capital: 5000, paidExpenses: 0, drawings: 700, profitShare: 280 },
      { name: 'Riya', capital: 0, paidExpenses: 100, drawings: 0, profitShare: 280 },
    ]);
  });
  it('capital never changes who owes whom', () => {
    const core = {
      rule: { mode: 'equal', restMode: 'equal' } as const,
      partners: [{ id: 'a', sharePct: 0, fixedFee: 0 }],
      expenses: [],
      orders: [],
      payments: [],
      payouts: [],
    };
    expect(bizSummary({ ...core, capital: [{ amount: 5 }] } as typeof core)).toEqual(
      bizSummary(core),
    );
  });
});
