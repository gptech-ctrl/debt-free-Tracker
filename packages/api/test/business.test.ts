import { describe, expect, it, vi } from 'vitest';
import type { DftClient } from '../src/client';
import {
  checkProject,
  inviteFields,
  customerSuggestions,
  partnerUsed,
  plumCakeSample,
  projectFromRows,
  capitalRows,
  saveOrder,
  saveProduct,
  type ProjectRows,
} from '../src/business';

const ANU = 'u-anu';
const RIYA = 'u-riya';

/** Rows as the database would return them for the plum cake sample. */
function rows(): ProjectRows {
  const s = plumCakeSample(new Date(2026, 11, 18));
  const at = '2026-12-01T00:00:00Z';
  const base = { created_at: at, updated_at: at };
  const project = {
    ...base,
    id: 'p1',
    name: s.name,
    description: null,
    start_date: '2026-12-01',
    end_date: null,
    status: 'active',
    split_mode: 'percent',
    rest_mode: 'equal',
    currency: 'INR',
    next_invoice: 1,
    next_receipt: 1,
    created_by: ANU,
    is_sample: false,
  };
  const partners = [
    {
      ...base,
      id: 'anu',
      project_id: 'p1',
      user_id: ANU,
      display_name: 'Anu',
      invite_email: null,
      role: 'owner',
      share_pct: 50,
      fixed_fee: 0,
      joined_at: at,
      last_seen_at: '2026-12-05T00:00:00Z',
    },
    {
      ...base,
      id: 'riya',
      project_id: 'p1',
      user_id: RIYA,
      display_name: 'Riya',
      invite_email: 'riya@example.com',
      role: 'partner',
      share_pct: 50,
      fixed_fee: 0,
      joined_at: at,
      last_seen_at: null,
    },
  ];
  const who = (i: number) => partners[i]!.id;
  const products = s.products.map((p, i) => ({
    ...base,
    id: `pr${i}`,
    project_id: 'p1',
    name: p.name,
    price: p.price,
    unit_cost: p.cost,
    sort: i,
  }));
  const expenses = s.expenses.map((e, i) => ({
    ...base,
    id: `e${i}`,
    project_id: 'p1',
    title: e.title,
    amount: e.amount,
    spent_on: e.date,
    category: e.category,
    paid_by: who(e.by),
    mode: null,
    is_personal: false,
    receipt_path: null,
    created_by: ANU,
  }));
  const orders = s.orders.map((o, i) => ({
    ...base,
    id: `o${i}`,
    project_id: 'p1',
    customer_name: o.name,
    customer_phone: o.phone ?? null,
    customer_email: null,
    customer_address: o.address ?? null,
    order_date: o.date,
    delivery_date: o.deliver ?? null,
    status: o.status,
    discount: 0,
    delivery_charge: 0,
    notes: null,
    created_by: ANU,
  }));
  const lines = s.orders.flatMap((o, i) =>
    o.lines.map(([pi, qty], j) => ({
      ...base,
      id: `l${i}-${j}`,
      order_id: `o${i}`,
      product_id: `pr${pi}`,
      name: s.products[pi]!.name,
      qty,
      unit_price: s.products[pi]!.price,
      unit_cost: s.products[pi]!.cost,
      sort: j,
    })),
  );
  const payments = s.orders.flatMap((o, i) =>
    o.payments.map(([amount, by, date], j) => ({
      ...base,
      id: `pay${i}-${j}`,
      project_id: 'p1',
      order_id: `o${i}`,
      amount,
      paid_on: date,
      received_by: who(by),
      mode: null,
      created_by: ANU,
    })),
  );
  const activity = [
    {
      id: 'a1',
      project_id: 'p1',
      actor: RIYA,
      kind: 'expense_add',
      detail: { title: 'Cake boxes', amount: 2400 },
      created_at: '2026-12-06T00:00:00Z',
    },
    {
      id: 'a2',
      project_id: 'p1',
      actor: ANU,
      kind: 'expense_add',
      detail: {},
      created_at: '2026-12-07T00:00:00Z',
    },
    {
      id: 'a3',
      project_id: 'p1',
      actor: RIYA,
      kind: 'order_add',
      detail: {},
      created_at: '2026-12-01T00:00:00Z',
    },
  ];
  const billPayments = expenses.map((e) => ({
    ...base,
    id: `bp-${e.id}`,
    project_id: 'p1',
    expense_id: e.id,
    amount: e.amount,
    paid_on: e.spent_on,
    paid_by: e.paid_by,
    mode: null,
    created_by: ANU,
  }));
  return {
    project,
    partners,
    products,
    expenses,
    billPayments,
    orders,
    lines,
    payments,
    payouts: [],
    invoices: [],
    activity,
    business: null,
  } as unknown as ProjectRows;
}

describe('projectFromRows', () => {
  const p = projectFromRows(rows(), ANU);
  it('works out the plum cake numbers', () => {
    expect(p.summary.received).toBe(30500);
    expect(p.summary.pending).toBe(4500);
    expect(p.summary.profit).toBe(7000);
    expect(p.summary.partners.anu!.balance).toBe(10900);
    expect(p.summary.transfers).toEqual([{ from: 'riya', to: 'anu', amount: 10900 }]);
  });
  it('bills carry what is paid and left', () => {
    expect(p.expenses.every((e) => e.status === 'paid' && e.left === 0)).toBe(true);
    const r = rows();
    r.billPayments = r.billPayments.filter((x) => x.expense_id !== 'e0');
    r.billPayments.push({ ...r.billPayments[0]!, id: 'part', expense_id: 'e0', amount: 5000 });
    const q = projectFromRows(r, ANU);
    expect(q.expenses.find((e) => e.id === 'e0')).toMatchObject({
      status: 'part',
      paid: 5000,
      left: 13000,
    });
    expect(q.summary.toPay).toBe(13000);
    expect(q.summary.profit).toBe(7000);
  });
  it('knows who I am', () => {
    expect(p.me).toBe('anu');
    expect(p.isOwner).toBe(true);
    expect(projectFromRows(rows(), RIYA).isOwner).toBe(false);
  });
  it('orders carry their totals', () => {
    const meera = p.orders.find((o) => o.customer_name === 'Meera Nair')!;
    expect([meera.total, meera.paid, meera.due]).toEqual([8000, 3500, 4500]);
  });
  it("counts other partners' activity since I last looked", () => {
    expect(p.unseen).toBe(1);
  });
  it('fills empty business details', () => {
    expect(p.business.name).toBe('');
    expect(p.business.bank.on).toBe(false);
  });
  it("keeps the business details' version, the base for a shared save", () => {
    expect(p.businessAt).toBeNull();
    const r = { ...rows(), business: { name: 'Anu Bakes' }, businessAt: 'v3' };
    expect(projectFromRows(r, ANU)).toMatchObject({
      businessAt: 'v3',
      business: { name: 'Anu Bakes' },
    });
  });
});

describe('a GST project', () => {
  const invoiced = (gst_on: boolean) => {
    const r = rows();
    const o = r.orders[0]!;
    const goods = r.lines.filter((l) => l.order_id === o.id);
    return projectFromRows(
      {
        ...r,
        project: { ...r.project, gst_on },
        invoices: [
          {
            id: 'i',
            order_id: o.id,
            kind: 'invoice',
            replaced_by: null,
            created_at: '2026-12-01',
            date: '2026-12-01',
            items: goods.map((l) => ({ name: l.name, qty: l.qty, price: l.unit_price })),
            taxPct: 18,
            show: { tax: true },
          },
        ] as unknown as ProjectRows['invoices'],
      },
      ANU,
    );
  };
  it('the customer owes the invoice tax too, and can be recorded as paying it', () => {
    const plain = invoiced(false);
    const gst = invoiced(true);
    const o = (p: typeof plain) => p.orders.find((x) => x.invoices.length)!;
    const tax = o(gst).invoice!.tax;
    expect(tax).toBeGreaterThan(0);
    expect(o(plain).payable).toBe(o(plain).total);
    expect(o(gst).payable).toBeCloseTo(o(gst).total + tax, 2);
    expect(o(gst).due).toBeCloseTo(o(gst).payable - o(gst).paid, 2);
  });
});

describe('capitalRows', () => {
  it('treats a missing table as none, and passes other failures on', () => {
    expect(capitalRows({ data: null, error: { code: 'PGRST205' } })).toEqual([]);
    expect(() => capitalRows({ data: null, error: { code: '57014', message: 'slow' } })).toThrow();
  });
});

describe('partnerUsed', () => {
  /** Plum cake rows with a third partner, Joy, who is in nothing yet. */
  function withJoy() {
    const r = rows();
    r.partners = [
      ...r.partners,
      { ...r.partners[1]!, id: 'joy', user_id: null, display_name: 'Joy' },
    ];
    return r;
  }
  it('a partner in nothing can be removed; one who paid or received cannot', () => {
    const p = projectFromRows(withJoy(), ANU);
    expect(partnerUsed(p, 'joy')).toBe(false);
    expect(partnerUsed(p, 'anu')).toBe(true);
    expect(partnerUsed(p, 'riya')).toBe(true);
  });
  it("a bill payment counts, even when someone else is the bill's payer", () => {
    const r = withJoy();
    const bill = r.expenses[0]!;
    expect(bill.paid_by).not.toBe('joy');
    r.billPayments.push({
      ...r.billPayments[0]!,
      id: 'joy-pay',
      expense_id: bill.id,
      paid_by: 'joy',
    });
    expect(partnerUsed(projectFromRows(r, ANU), 'joy')).toBe(true);
  });
});

describe('customerSuggestions', () => {
  it('latest details per customer name', () => {
    const p = projectFromRows(rows(), ANU);
    const s = customerSuggestions([p]);
    const meera = s.find((c) => c.name === 'Meera Nair')!;
    expect(meera.phone).toBe('9712345608');
    expect(new Set(s.map((c) => c.name.toLowerCase())).size).toBe(s.length);
  });
});

describe('checkProject', () => {
  const me = { name: 'Anu', invite: '', sharePct: 50, fixedFee: 0, me: true };
  const ok = {
    name: 'Plum',
    mode: 'percent' as const,
    restMode: 'equal' as const,
    partners: [me, { name: 'Riya', invite: 'riya@example.com', sharePct: 50, fixedFee: 0 }],
  };
  it('accepts a valid project', () => expect(checkProject(ok)).toBeNull());
  it('needs a name', () => expect(checkProject({ ...ok, name: ' ' })).toBe('bz_err_name'));
  it('needs partner names', () =>
    expect(
      checkProject({
        ...ok,
        partners: [me, { name: '', invite: 'x@y.in', sharePct: 50, fixedFee: 0 }],
      }),
    ).toBe('bz_err_partner'));
  it('checks invite emails', () =>
    expect(
      checkProject({
        ...ok,
        partners: [me, { name: 'R', invite: 'nope', sharePct: 50, fixedFee: 0 }],
      }),
    ).toBe('bz_err_invite'));
  it('accepts a mobile number as the invite', () =>
    expect(
      checkProject({
        ...ok,
        partners: [me, { name: 'R', invite: '+91 98765 43210', sharePct: 50, fixedFee: 0 }],
      }),
    ).toBeNull());
  it('percent shares must make 100', () =>
    expect(
      checkProject({ ...ok, partners: [me, { name: 'R', invite: '', sharePct: 40, fixedFee: 0 }] }),
    ).toBe('sum'));
  it('equal split ignores percent', () =>
    expect(
      checkProject({
        ...ok,
        mode: 'equal',
        partners: [me, { name: 'R', invite: '', sharePct: 0, fixedFee: 0 }],
      }),
    ).toBeNull());
  it('fixed + percent rest must make 100', () =>
    expect(
      checkProject({
        ...ok,
        mode: 'fixed',
        restMode: 'percent',
        partners: [me, { name: 'R', invite: '', sharePct: 10, fixedFee: 0 }],
      }),
    ).toBe('sum'));
});

describe('saveOrder', () => {
  it('saves the order and its items in one database call', async () => {
    const rpc = vi.fn(async () => ({ data: { id: 'o1', updated_at: 't1' }, error: null }));
    const from = vi.fn();
    const client = { rpc, from } as unknown as DftClient;
    const id = await saveOrder(
      client,
      'p1',
      {
        name: ' Asha ',
        phone: '',
        email: '',
        address: '',
        date: '2026-12-10',
        deliver: null,
        status: 'to_make',
        discount: 10,
        delivery: 0,
        notes: '',
        lines: [
          { productId: 'kg', name: 'Plum cake', qty: 2, price: 900, cost: 520 },
          { productId: null, name: ' ', qty: 1, price: 5, cost: null },
        ],
      },
      'o1',
      { isNew: false },
    );
    expect(id).toEqual({ id: 'o1', updated_at: 't1' });
    expect(from).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('bpt_save_order', {
      p_project: 'p1',
      p_id: 'o1',
      p_order: expect.objectContaining({
        customer_name: 'Asha',
        discount: 10,
        delivery_date: null,
      }),
      p_lines: [{ product_id: 'kg', name: 'Plum cake', qty: 2, unit_price: 900, unit_cost: 520 }],
      p_new: false,
      p_base: null,
    });
  });
});

describe('saveProduct', () => {
  function fake() {
    const calls: unknown[] = [];
    const done = (data: unknown) => Promise.resolve({ data, error: null });
    const chain = {
      insert: (row: unknown) => (
        calls.push(['insert', row]),
        { select: () => ({ single: () => done({ updated_at: 'v1' }) }) }
      ),
      update: (row: unknown) => (
        calls.push(['update', row]),
        { eq: () => ({ select: () => done([{ updated_at: 'v2' }]) }) }
      ),
    };
    return { client: { from: () => chain } as unknown as DftClient, calls };
  }
  it('saves the rate and a trimmed specification', async () => {
    const f = fake();
    await saveProduct(
      f.client,
      'p1',
      { name: ' Plum cake ', price: 900, cost: 520, spec: ' 1 kg, eggless ' },
      'x1',
      { isNew: true },
    );
    expect(f.calls[0]).toEqual([
      'insert',
      {
        name: 'Plum cake',
        price: 900,
        unit_cost: 520,
        spec: '1 kg, eggless',
        id: 'x1',
        project_id: 'p1',
        sort: 0,
      },
    ]);
  });
  it('stores an empty specification as none', async () => {
    const f = fake();
    await saveProduct(f.client, 'p1', { name: 'Box', price: 50, cost: null, spec: '  ' }, 'x1', {
      isNew: false,
    });
    expect(f.calls[0]).toEqual(['update', { name: 'Box', price: 50, unit_cost: null, spec: null }]);
  });
});

describe('inviteFields', () => {
  it('an email goes in invite_email', () =>
    expect(inviteFields(' Riya@Example.com ')).toEqual({
      invite_email: 'riya@example.com',
      invite_phone: null,
    }));
  it('a mobile number goes in invite_phone as 10 digits', () =>
    expect(inviteFields('+91 98765-43210')).toEqual({
      invite_email: null,
      invite_phone: '9876543210',
    }));
  it('empty means no invite', () =>
    expect(inviteFields('  ')).toEqual({ invite_email: null, invite_phone: null }));
});
