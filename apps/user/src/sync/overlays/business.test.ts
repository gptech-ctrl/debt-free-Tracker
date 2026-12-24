import { describe, expect, it } from 'vitest';
import {
  projectFromRows,
  type BizExpenseDraft,
  type IncomeRow,
  type OrderDraft,
  type ProjectRecord,
} from '@dft/api';
import type { Op } from '../store';
import { applyBizOp, applyIncomeOp } from './business';

const at = '2026-12-01T00:00:00Z';
const st = { created_at: at, updated_at: at };
const partner = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  project_id: 'p1',
  user_id: null as string | null,
  display_name: id,
  invite_email: null,
  invite_phone: null,
  role: 'member',
  share_pct: 50,
  fixed_fee: 0,
  joined_at: null,
  last_seen_at: null,
  ...st,
  ...over,
});
const server: ProjectRecord[] = [
  projectFromRows(
    {
      project: {
        id: 'p1',
        name: 'Plum cake',
        description: null,
        start_date: '2026-12-01',
        end_date: null,
        status: 'active',
        split_mode: 'percent',
        rest_mode: 'equal',
        currency: 'INR',
        next_invoice: 1,
        next_receipt: 1,
        created_by: 'a',
        is_sample: false,
        locked_at: null,
        gst_on: false,
        ...st,
      },
      partners: [
        partner('me', { user_id: 'a', role: 'owner', display_name: 'Anu' }),
        partner('riya'),
      ],
      products: [
        {
          id: 'pr1',
          project_id: 'p1',
          name: 'Cake 1 kg',
          price: 900,
          unit_cost: 500,
          sort: 0,
          spec: null,
          ...st,
        },
      ],
      expenses: [],
      billPayments: [],
      orders: [
        {
          id: 'o1',
          project_id: 'p1',
          customer_name: 'Meera',
          customer_phone: null,
          customer_email: null,
          customer_address: null,
          order_date: '2026-12-02',
          delivery_date: null,
          status: 'to_make',
          discount: 0,
          delivery_charge: 0,
          notes: null,
          created_by: 'a',
          ...st,
        },
      ],
      lines: [
        {
          id: 'l1',
          order_id: 'o1',
          product_id: 'pr1',
          name: 'Cake 1 kg',
          qty: 2,
          unit_price: 900,
          unit_cost: 500,
          sort: 0,
          ...st,
        },
      ],
      payments: [],
      payouts: [],
      capital: [],
      invoices: [],
      activity: [],
      business: null,
    },
    'a',
  ),
];

let seq = 0;
const op = (kind: string, payload: unknown, o: Partial<Op> = {}): Op => ({
  id: `op${++seq}`,
  uid: 'a',
  seq,
  kind,
  payload,
  base: null,
  rows: [],
  creates: [],
  needs: [],
  label: { area: 'biz', title: 'x' },
  createdAt: '2026-12-05T10:00:00.000Z',
  status: 'pending',
  tries: 0,
  ...o,
});
/** Applied twice, as a re-render does: must show the same. */
const twice = (list: ProjectRecord[], o: Op) => applyBizOp(applyBizOp(list, o), o);

const bill = (over: Partial<BizExpenseDraft> = {}): BizExpenseDraft => ({
  title: 'Flour',
  amount: 1000,
  date: '2026-12-05',
  category: 'materials',
  personal: false,
  receipt: null,
  supplier: '',
  due: null,
  pay: { id: 'bp1', amount: 400, paidBy: 'me', mode: 'upi', date: '2026-12-05' },
  ...over,
});
const order = (over: Partial<OrderDraft> = {}): OrderDraft => ({
  name: 'Meera',
  phone: '',
  email: '',
  address: '',
  date: '2026-12-02',
  deliver: null,
  status: 'to_make',
  discount: 0,
  delivery: 0,
  notes: '',
  lines: [{ productId: 'pr1', name: 'Cake 1 kg', qty: 2, price: 900, cost: 500 }],
  ...over,
});

describe('business overlay', () => {
  it('a bill with its first payment shows Part paid', () => {
    const o = op('biz.expense.save', { id: 'e1', isNew: true, projectId: 'p1', draft: bill() });
    const [p] = twice(server, o);
    expect(p!.expenses).toHaveLength(1);
    expect(p!.expenses[0]).toMatchObject({ id: 'e1', status: 'part', paid: 400, left: 600 });
    expect(p!.expenses[0]!.pays).toHaveLength(1);
    expect(p!.summary.toPay).toBe(600);
  });

  it("a project's rent marked as paid shows as a paid expense, and its undo takes it off", () => {
    const paid = {
      id: 'r1',
      projectId: 'p1',
      paidCount: 0,
      entry: 'e1',
      amount: 5000,
      paidOn: '2026-12-05',
      kind: 'rent',
      name: 'Shop rent',
      paidBy: 'riya',
      payId: 'bp1',
    };
    const out = twice(server, op('bill.pay', paid));
    expect(out[0]!.expenses).toMatchObject([
      { id: 'e1', title: 'Shop rent', note: 'Shop rent', category: 'other', status: 'paid' },
    ]);
    expect(out[0]!.expenses[0]!.pays).toMatchObject([{ id: 'bp1', paid_by: 'riya', amount: 5000 }]);
    expect(twice(out, op('bill.unpay', paid))).toEqual(server);
    expect(applyBizOp(server, op('bill.pay', { ...paid, projectId: null }))).toBe(server);
  });

  it('then a payment of the rest makes it paid', () => {
    const made = applyBizOp(
      server,
      op('biz.expense.save', { id: 'e1', isNew: true, projectId: 'p1', draft: bill() }),
    );
    const pay = op('biz.billPayment.add', {
      id: 'bp2',
      projectId: 'p1',
      expenseId: 'e1',
      draft: { amount: 600, paidBy: 'riya', mode: null, date: '2026-12-06' },
    });
    expect(twice(made, pay)[0]!.expenses[0]).toMatchObject({ status: 'paid', left: 0 });
  });

  it('an edit of a bill keeps its payments and leaves a bill gone alone', () => {
    const made = applyBizOp(
      server,
      op('biz.expense.save', { id: 'e1', isNew: true, projectId: 'p1', draft: bill() }),
    );
    const ed = op('biz.expense.save', {
      id: 'e1',
      isNew: false,
      projectId: 'p1',
      draft: bill({ title: 'Maida', receipt: 'p1/r.jpg', pay: null }),
    });
    const e = twice(made, ed)[0]!.expenses[0]!;
    expect(e).toMatchObject({ title: 'Maida', receipt_path: 'p1/r.jpg', paid: 400 });
    expect(twice(server, ed)[0]!.expenses).toHaveLength(0);
  });

  it('a bill note shows, and stays when the edit carries none', () => {
    const save = (isNew: boolean, over: Partial<BizExpenseDraft>) =>
      op('biz.expense.save', { id: 'e1', isNew, projectId: 'p1', draft: bill(over) });
    const note = (list: ProjectRecord[]) => list[0]!.expenses[0]!.note;
    expect(note(twice(server, save(true, {})))).toBeNull();
    const noted = twice(server, save(true, { note: ' For Amma ' }));
    expect(note(noted)).toBe('For Amma');
    expect(note(twice(noted, save(false, {})))).toBe('For Amma');
    expect(note(twice(noted, save(false, { note: null })))).toBeNull();
  });

  it('an order deleted offline lets go of its expenses', () => {
    const linked = server.map((p) => ({
      ...p,
      expenses: [{ id: 'e9', order_id: 'o1', amount: 10, pays: [], category: 'other' }],
    })) as unknown as ProjectRecord[];
    const out = applyBizOp(linked, op('biz.order.delete', { id: 'o1', projectId: 'p1' }));
    expect(out[0]!.expenses.map((e) => e.order_id)).toEqual([null]);
  });
  it('biz.order.save replaces the lines', () => {
    const o = op('biz.order.save', {
      id: 'o1',
      isNew: false,
      projectId: 'p1',
      draft: order({
        status: 'ready',
        lines: [
          { productId: 'pr1', name: 'Cake 1 kg', qty: 1, price: 900, cost: 500 },
          { productId: null, name: 'Gift box', qty: 3, price: 50, cost: null },
          { productId: null, name: '  ', qty: 1, price: 10, cost: null },
        ],
      }),
    });
    const ord = twice(server, o)[0]!.orders[0]!;
    expect(ord.status).toBe('ready');
    expect(ord.lines.map((l) => [l.name, Number(l.qty)])).toEqual([
      ['Cake 1 kg', 1],
      ['Gift box', 3],
    ]);
    expect(ord.total).toBe(1050);
  });

  it('a new order and a payment on it', () => {
    const made = applyBizOp(
      server,
      op('biz.order.save', {
        id: 'o2',
        isNew: true,
        projectId: 'p1',
        draft: order({ name: 'Ravi' }),
      }),
    );
    const pay = op('biz.payment.save', {
      id: 'x1',
      isNew: true,
      projectId: 'p1',
      draft: { orderId: 'o2', amount: 500, date: '2026-12-05', receivedBy: 'me', mode: null },
    });
    const o2 = twice(made, pay)[0]!.orders.find((o) => o.id === 'o2')!;
    expect(o2).toMatchObject({ customer_name: 'Ravi', total: 1800, paid: 500, due: 1300 });
  });

  it('an invoice waits without a number; a new version replaces the old', () => {
    const inv = (id: string, replaces: string | null, number = '') =>
      op('biz.invoice.save', {
        id,
        projectId: 'p1',
        orderId: 'o1',
        paymentId: null,
        kind: 'invoice',
        number,
        data: {},
        replaces,
      });
    const one = twice(server, inv('i1', null));
    expect(one[0]!.orders[0]!.invoices).toMatchObject([{ id: 'i1', number: null }]);
    expect(twice(server, inv('i1', null, ' INV-7 '))[0]!.invoices[0]!.number).toBe('INV-7');
    const two = twice(one, inv('i2', 'i1'));
    expect(two[0]!.invoices.find((i) => i.id === 'i1')!.replaced_by).toBe('i2');
  });

  it('a project made offline, then a bill on it', () => {
    const made = op(
      'biz.project.save',
      {
        id: 'p2',
        ownerPartner: 'me2',
        draft: {
          name: ' Onam ',
          mode: 'equal',
          restMode: 'equal',
          partners: [
            { name: 'Anu', invite: '', sharePct: 0, fixedFee: 0, me: true },
            { id: 'ravi', name: 'Ravi', invite: '', sharePct: 0, fixedFee: 0 },
          ],
        },
      },
      { creates: ['p2', 'me2', 'ravi'] },
    );
    const list = twice(server, made);
    const p2 = list.find((p) => p.id === 'p2')!;
    expect(p2).toMatchObject({ me: 'me2', isOwner: true, closed: false });
    expect(p2.row.name).toBe('Onam');
    expect(p2.partners.map((m) => m.display_name)).toEqual(['Anu', 'Ravi']);
    // An edit of a project that isn't there (no create) brings nothing in.
    expect(twice(server, { ...made, creates: [] })).toHaveLength(1);
    const e = op('biz.expense.save', {
      id: 'e9',
      isNew: true,
      projectId: 'p2',
      draft: bill({
        pay: { id: 'x1', amount: 1000, paidBy: 'me2', mode: null, date: '2026-12-05' },
      }),
    });
    expect(twice(list, e).find((p) => p.id === 'p2')!.expenses[0]!.status).toBe('paid');
  });

  it('a copy shows my share and the details; partners and products come when it lands', () => {
    const c = op(
      'biz.project.copy',
      { fromId: 'p1', id: 'p3', name: 'Plum cake (copy)', ownerPartner: 'me3' },
      { creates: ['p3', 'me3'] },
    );
    const p3 = twice(server, c).find((p) => p.id === 'p3')!;
    expect(p3.row).toMatchObject({ name: 'Plum cake (copy)', split_mode: 'percent' });
    expect(p3.partners).toMatchObject([{ id: 'me3', role: 'owner', share_pct: 50 }]);
    expect(p3.me).toBe('me3');
  });

  it('status, delete and the partner edits follow the server', () => {
    const closed = twice(server, op('biz.project.status', { id: 'p1', status: 'closed' }));
    expect(closed[0]!.closed).toBe(true);
    expect(twice(server, op('biz.project.delete', { id: 'p1', receipts: [] }))).toHaveLength(0);
    const ed = op('biz.project.save', {
      id: 'p1',
      ownerPartner: 'me',
      draft: {
        name: 'Plum',
        mode: 'percent',
        restMode: 'equal',
        partners: [
          { id: 'me', name: 'Anu', invite: '', sharePct: 70, fixedFee: 0, me: true },
          { id: 'n1', name: 'Neha', invite: '', sharePct: 30, fixedFee: 0 },
        ],
      },
    });
    const p = twice(server, ed)[0]!;
    expect(p.partners.map((m) => [m.id, Number(m.share_pct)])).toEqual([
      ['me', 70],
      ['n1', 30],
    ]);
    // Not the owner: the server refuses it, so it shows nothing.
    expect(twice(server, { ...ed, uid: 'b' })[0]!.row.name).toBe('Plum cake');
  });

  it('deletes take out the row and what hangs off it', () => {
    const del = twice(server, op('biz.order.delete', { id: 'o1', projectId: 'p1' }));
    expect(del[0]!.orders).toHaveLength(0);
    const prods = twice(server, op('biz.product.delete', { id: 'pr1', projectId: 'p1' }));
    expect(prods[0]!.products).toHaveLength(0);
  });
});

describe('business details version', () => {
  it("keeps the details' version through any change, the base for their next save", () => {
    const withAt = [{ ...server[0]!, businessAt: 'v3' }];
    const o = op('biz.expense.save', { id: 'e1', isNew: true, projectId: 'p1', draft: bill() });
    expect(twice(withAt, o)[0]!.businessAt).toBe('v3');
  });
});

describe('profit income overlay', () => {
  const inc: IncomeRow = {
    salary: false,
    id: 'i1',
    user_id: 'a',
    amount: 100,
    received_on: '2026-12-01',
    source: 'Plum cake',
    bpt_project_id: 'p1',
    ...st,
  };
  it('adds, updates and removes', () => {
    const add = op('biz.income.save', {
      id: 'i2',
      isNew: true,
      projectId: 'p2',
      amount: 500,
      source: 'Onam',
      receivedOn: '2026-12-05',
    });
    expect(applyIncomeOp(applyIncomeOp([inc], add), add)).toHaveLength(2);
    const up = op('biz.income.save', { ...(add.payload as object), id: 'i1', isNew: false });
    expect(applyIncomeOp([inc], up)[0]!.amount).toBe(500);
    expect(applyIncomeOp([inc], op('biz.income.remove', { id: 'i1' }))).toHaveLength(0);
  });
});
