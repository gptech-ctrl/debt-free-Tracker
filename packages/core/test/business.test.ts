import { describe, expect, it } from 'vitest';
import {
  billPaid,
  billStatus,
  bizSummary,
  orderPaid,
  orderTotal,
  productStats,
  profitShares,
  type BizOrder,
  type BizPartner,
  type BizProject,
} from '../src';

const anu: BizPartner = { id: 'anu', sharePct: 50, fixedFee: 0 };
const riya: BizPartner = { id: 'riya', sharePct: 50, fixedFee: 0 };
const kg = (qty: number) => ({
  productId: 'kg',
  name: 'Plum cake 1 kg',
  qty,
  unitPrice: 900,
  unitCost: 520,
});
const g250 = (qty: number) => ({
  productId: 'g',
  name: 'Plum cake 250 g',
  qty,
  unitPrice: 350,
  unitCost: 140,
});
const order = (id: string, lines: BizOrder['lines'], status: BizOrder['status'] = 'delivered') =>
  ({ id, status, lines, discount: 0, delivery: 0 }) as BizOrder;

/** The Christmas plum cake reference case from the spec (§5). */
function plumCake(): BizProject {
  return {
    rule: { mode: 'percent', restMode: 'equal' },
    partners: [anu, riya],
    expenses: [
      {
        id: 'e1',
        amount: 18000,
        payments: [{ amount: 18000, paidBy: 'anu' }],
        personal: false,
        category: 'materials',
      },
      {
        id: 'e2',
        amount: 1900,
        payments: [{ amount: 1900, paidBy: 'anu' }],
        personal: false,
        category: 'delivery',
      },
      {
        id: 'e3',
        amount: 2400,
        payments: [{ amount: 2400, paidBy: 'riya' }],
        personal: false,
        category: 'packing',
      },
      {
        id: 'e4',
        amount: 1200,
        payments: [{ amount: 1200, paidBy: 'riya' }],
        personal: false,
        category: 'packing',
      },
    ],
    orders: [
      order('A', [kg(20), g250(10)]),
      order('B', [kg(5), g250(10)], 'ready'),
      order('C', [kg(3), g250(8)]),
    ],
    payments: [
      { id: 'p1', orderId: 'A', amount: 18000, receivedBy: 'riya', paidOn: '2026-12-10' },
      { id: 'p2', orderId: 'A', amount: 3500, receivedBy: 'anu', paidOn: '2026-12-11' },
      { id: 'p3', orderId: 'B', amount: 3500, receivedBy: 'anu', paidOn: '2026-12-12' },
      { id: 'p4', orderId: 'C', amount: 5500, receivedBy: 'anu', paidOn: '2026-12-13' },
    ],
    payouts: [],
  };
}

const sum = (r: Record<string, number>) =>
  Math.round(Object.values(r).reduce((a, v) => a + v, 0) * 100) / 100;

describe('orders', () => {
  it('order total = lines − discount + delivery, never below 0', () => {
    expect(orderTotal(order('A', [kg(20), g250(10)]))).toBe(21500);
    expect(orderTotal({ ...order('x', [kg(1)]), discount: 100, delivery: 60 })).toBe(860);
    expect(orderTotal({ ...order('x', [kg(1)]), discount: 5000 })).toBe(0);
  });
  it('paid on an order sums its payments', () => {
    const p = plumCake();
    expect(orderPaid(p.orders[0]!, p.payments)).toBe(21500);
    expect(orderPaid(p.orders[1]!, p.payments)).toBe(3500);
  });
});

describe('plum cake summary', () => {
  const s = bizSummary(plumCake());
  it('billed, received, pending, expenses, profit', () => {
    expect(s.billed).toBe(35000);
    expect(s.received).toBe(30500);
    expect(s.pending).toBe(4500);
    expect(s.expenses).toBe(23500);
    expect(s.profit).toBe(7000);
    expect(s.projected).toBe(11500);
  });
  it('partner lines and balances', () => {
    expect(s.partners.anu).toMatchObject({
      paid: 19900,
      share: 3500,
      collected: 12500,
      balance: 10900,
    });
    expect(s.partners.riya).toMatchObject({
      paid: 3600,
      share: 3500,
      collected: 18000,
      balance: -10900,
    });
  });
  it('settle up: Riya pays Anu 10,900', () => {
    expect(s.transfers).toEqual([{ from: 'riya', to: 'anu', amount: 10900 }]);
  });
  it('categories, largest first', () => {
    expect(s.byCategory[0]).toEqual({ category: 'materials', amount: 18000 });
    expect(s.byCategory.find((c) => c.category === 'packing')?.amount).toBe(3600);
  });
  it('after the payout everyone is settled', () => {
    const p = plumCake();
    p.payouts.push({ id: 'x', from: 'riya', to: 'anu', amount: 10900 });
    const t = bizSummary(p);
    expect(t.partners.anu!.balance).toBe(0);
    expect(t.partners.riya!.balance).toBe(0);
    expect(t.partners.riya!.sent).toBe(10900);
    expect(t.partners.anu!.received).toBe(10900);
    expect(t.transfers).toEqual([]);
  });
});

describe('profit shares', () => {
  it('60 / 40', () => {
    const r = profitShares(
      7000,
      [
        { ...anu, sharePct: 60 },
        { ...riya, sharePct: 40 },
      ],
      {
        mode: 'percent',
        restMode: 'equal',
      },
    );
    expect(r).toEqual({ anu: 4200, riya: 2800 });
  });
  it('33.33 / 33.33 / 33.34 adds up exactly', () => {
    const ps = [
      { id: 'a', sharePct: 33.33, fixedFee: 0 },
      { id: 'b', sharePct: 33.33, fixedFee: 0 },
      { id: 'c', sharePct: 33.34, fixedFee: 0 },
    ];
    const r = profitShares(1000.01, ps, { mode: 'percent', restMode: 'equal' });
    expect(sum(r)).toBe(1000.01);
  });
  it('equal split of an odd amount adds up exactly', () => {
    const ps = ['a', 'b', 'c'].map((id) => ({ id, sharePct: 0, fixedFee: 0 }));
    const r = profitShares(100, ps, { mode: 'equal', restMode: 'equal' });
    expect(sum(r)).toBe(100);
    expect(Object.values(r).sort()).toEqual([33.33, 33.33, 33.34]);
  });
  it('percent that does not total 100 is used in proportion', () => {
    const r = profitShares(
      900,
      [
        { ...anu, sharePct: 50 },
        { ...riya, sharePct: 40 },
      ],
      {
        mode: 'percent',
        restMode: 'equal',
      },
    );
    expect(r).toEqual({ anu: 500, riya: 400 });
  });
  it('all zero percent falls back to equal', () => {
    const r = profitShares(
      100,
      [
        { ...anu, sharePct: 0 },
        { ...riya, sharePct: 0 },
      ],
      {
        mode: 'percent',
        restMode: 'equal',
      },
    );
    expect(r).toEqual({ anu: 50, riya: 50 });
  });
  it('fixed fee first, then the rest equally', () => {
    const r = profitShares(7000, [anu, { ...riya, fixedFee: 2000 }], {
      mode: 'fixed',
      restMode: 'equal',
    });
    expect(r).toEqual({ anu: 2500, riya: 4500 });
  });
  it('fixed fee with the rest by percent', () => {
    const r = profitShares(
      7000,
      [
        { ...anu, sharePct: 60 },
        { ...riya, sharePct: 40, fixedFee: 2000 },
      ],
      {
        mode: 'fixed',
        restMode: 'percent',
      },
    );
    expect(r).toEqual({ anu: 3000, riya: 4000 });
  });
  it('a loss is shared by the same rule', () => {
    expect(profitShares(-3000, [anu, riya], { mode: 'equal', restMode: 'equal' })).toEqual({
      anu: -1500,
      riya: -1500,
    });
  });
  it('no partners → nothing', () => {
    expect(profitShares(100, [], { mode: 'equal', restMode: 'equal' })).toEqual({});
  });
});

describe('edge cases', () => {
  it('a helper on 0% still balances to zero', () => {
    const p = plumCake();
    p.partners = [anu, riya, { id: 'sam', sharePct: 0, fixedFee: 0 }];
    p.expenses.push({
      id: 'e5',
      amount: 500,
      payments: [{ amount: 500, paidBy: 'sam' }],
      personal: false,
      category: 'other',
    });
    const s = bizSummary(p);
    expect(s.partners.sam!.share).toBe(0);
    expect(s.partners.sam!.balance).toBe(500);
    expect(
      sum(Object.fromEntries(Object.entries(s.partners).map(([k, v]) => [k, v.balance]))),
    ).toBe(0);
  });
  it('percent shares that are off still balance to zero', () => {
    const p = plumCake();
    p.partners = [
      { ...anu, sharePct: 50 },
      { ...riya, sharePct: 40 },
    ];
    const s = bizSummary(p);
    expect(sum({ a: s.partners.anu!.balance, b: s.partners.riya!.balance })).toBe(0);
  });
  it('personal expenses are not business costs and are not paid back', () => {
    const p = plumCake();
    p.expenses.push({
      id: 'e9',
      amount: 700,
      payments: [{ amount: 700, paidBy: 'riya' }],
      personal: true,
      category: 'other',
    });
    const s = bizSummary(p);
    expect(s.expenses).toBe(23500);
    expect(s.partners.riya!.paid).toBe(3600);
    expect(s.partners.riya!.personal).toBe(700);
    expect(s.partners.riya!.balance).toBe(-10900);
  });
  it('a cancelled order is not billed, but money received on it counts', () => {
    const p = plumCake();
    p.orders.push(order('D', [kg(1)], 'cancelled'));
    p.payments.push({
      id: 'p9',
      orderId: 'D',
      amount: 900,
      receivedBy: 'anu',
      paidOn: '2026-12-14',
    });
    const s = bizSummary(p);
    expect(s.billed).toBe(35000);
    expect(s.received).toBe(31400);
    expect(s.pending).toBe(4500);
  });
  it('an overpaid order has nothing pending', () => {
    const p = plumCake();
    p.payments.push({
      id: 'p9',
      orderId: 'B',
      amount: 5000,
      receivedBy: 'riya',
      paidOn: '2026-12-14',
    });
    expect(bizSummary(p).pending).toBe(0);
  });
  it('a solo project has no transfers', () => {
    const s = bizSummary({ ...plumCake(), partners: [{ ...anu, sharePct: 100 }] });
    expect(s.transfers).toEqual([]);
  });
  it('an empty project is all zeros', () => {
    const s = bizSummary({
      rule: { mode: 'equal', restMode: 'equal' },
      partners: [anu, riya],
      expenses: [],
      orders: [],
      payments: [],
      payouts: [],
    });
    expect([s.billed, s.received, s.pending, s.expenses, s.profit]).toEqual([0, 0, 0, 0, 0]);
    expect(s.partners.anu!.balance).toBe(0);
  });
});

describe('products', () => {
  it('margins and sold counts (cancelled orders not sold)', () => {
    const p = plumCake();
    p.orders.push(order('D', [kg(4)], 'cancelled'));
    const st = productStats(p);
    expect(st.kg).toEqual({ sold: 28, margin: 0.4222 });
    expect(st.g).toEqual({ sold: 28, margin: 0.6 });
  });
});

describe('business in calendar and report', () => {
  it('open orders with a delivery date show in their month', async () => {
    const { calendarEvents } = await import('../src');
    const ev = calendarEvents(2026, 11, [], [], new Date(2026, 11, 1), [
      { id: 'o1', name: 'Meera Nair', project: 'Plum cake', date: '2026-12-24', status: 'ready' },
      { id: 'o2', name: 'Done', project: 'Plum cake', date: '2026-12-20', status: 'delivered' },
      { id: 'o3', name: 'Gone', project: 'Plum cake', date: '2026-12-21', status: 'cancelled' },
      { id: 'o4', name: 'Next year', project: 'Plum cake', date: '2027-01-02', status: 'to_make' },
    ]);
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ kind: 'delivery', name: 'Meera Nair', project: 'Plum cake' });
    expect(ev[0]!.date.getDate()).toBe(24);
  });
  it('other income in the month adds to income and money left', async () => {
    const { monthlyReport } = await import('../src');
    const r = monthlyReport({
      month: '2026-12',
      income: 30000,
      spends: [],
      debts: [],
      investmentPaid: 0,
      cards: [],
      otherIncome: [
        { amount: 3500, source: 'Plum cake', date: '2026-12-18' },
        { amount: 900, source: 'Old', date: '2026-11-30' },
      ],
    });
    expect(r.otherIncome).toBe(3500);
    expect(r.otherSources).toEqual([{ source: 'Plum cake', amount: 3500 }]);
    expect(r.income).toBe(33500);
    expect(r.leftOver).toBe(33500);
  });
});

describe('bills paid later or in parts', () => {
  /** Mockup 10: 6 bills, 23,500; Oven gas part-paid by Riya; Dry fruits unpaid. */
  function withBills(): BizProject {
    const p = plumCake();
    p.expenses = [
      { id: 'df', amount: 8400, payments: [], personal: false, category: 'materials' },
      {
        id: 'gas',
        amount: 1600,
        payments: [{ amount: 600, paidBy: 'riya' }],
        personal: false,
        category: 'other',
      },
      {
        id: 'fl',
        amount: 6500,
        payments: [{ amount: 6500, paidBy: 'anu' }],
        personal: false,
        category: 'materials',
      },
      {
        id: 'bx',
        amount: 2400,
        payments: [{ amount: 2400, paidBy: 'riya' }],
        personal: false,
        category: 'packing',
      },
      {
        id: 'bt',
        amount: 3100,
        payments: [{ amount: 3100, paidBy: 'anu' }],
        personal: false,
        category: 'materials',
      },
      {
        id: 'lb',
        amount: 1500,
        payments: [{ amount: 1500, paidBy: 'anu' }],
        personal: false,
        category: 'printing',
      },
    ];
    return p;
  }
  const bal = (s: ReturnType<typeof bizSummary>) =>
    sum(Object.fromEntries(Object.entries(s.partners).map(([k, v]) => [k, v.balance])));

  it('bill status and amount paid', () => {
    const [df, gas, fl] = withBills().expenses;
    expect(billStatus(df!)).toBe('unpaid');
    expect(billStatus(gas!)).toBe('part');
    expect(billStatus(fl!)).toBe('paid');
    expect(billPaid(gas!)).toBe(600);
    expect(
      billPaid({
        ...gas!,
        payments: [
          { amount: 0.1, paidBy: 'a' },
          { amount: 0.2, paidBy: 'a' },
        ],
      }),
    ).toBe(0.3);
  });
  it('profit counts the full bills; settle-up counts only money paid', () => {
    const s = bizSummary(withBills());
    expect(s.expenses).toBe(23500);
    expect(s.billsPaid).toBe(14100);
    expect(s.toPay).toBe(9400);
    expect(s.toPayCount).toBe(2);
    expect(s.profit).toBe(7000);
    expect(s.cashProfit).toBe(16400);
    expect(s.partners.anu!.paid).toBe(11100);
    expect(s.partners.riya!.paid).toBe(3000);
    expect(s.partners.anu!.share).toBe(8200);
    expect(bal(s)).toBe(0);
  });
  it('when Anu pays the 8,400 bill, Anu gets back Riya’s half', () => {
    const before = bizSummary(withBills());
    const p = withBills();
    p.expenses[0]!.payments.push({ amount: 8400, paidBy: 'anu' });
    const after = bizSummary(p);
    expect(after.partners.anu!.balance - before.partners.anu!.balance).toBe(4200);
    expect(after.toPay).toBe(1000);
    expect(after.toPayCount).toBe(1);
    expect(bal(after)).toBe(0);
  });
  it('with every bill paid, both profits are the same', () => {
    const s = bizSummary(plumCake());
    expect(s.cashProfit).toBe(s.profit);
    expect(s.toPay).toBe(0);
    expect(s.toPayCount).toBe(0);
  });
  it('an unpaid personal expense adds nothing', () => {
    const p = plumCake();
    p.expenses.push({ id: 'e9', amount: 700, payments: [], personal: true, category: 'other' });
    const s = bizSummary(p);
    expect(s.partners.riya!.personal).toBe(0);
    expect(s.toPay).toBe(0);
  });
});
