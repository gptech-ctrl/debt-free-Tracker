import {
  billRow,
  capitalRow,
  orderLineRows,
  orderRow,
  projectFromRows,
  projectPartnerRows,
  type IncomeRow,
  type Json,
  type OpPayloads,
  type ProjectRecord,
  type ProjectRows,
} from '@dft/api';
import { registerOverlay } from '../overlay';
import type { Op } from '../store';

/** A project back as the server's rows, so a change is applied the way the server would. */
const toRows = (p: ProjectRecord): ProjectRows => ({
  project: p.row,
  partners: p.partners,
  products: p.products,
  expenses: p.expenses.map(({ pays: _p, paid: _d, left: _l, status: _s, ...e }) => e),
  billPayments: p.expenses.flatMap((e) => e.pays),
  orders: p.orders.map(
    ({
      lines: _l,
      payments: _p,
      invoices: _i,
      total: _t,
      payable: _y,
      invoice: _v,
      paid: _d,
      due: _u,
      ...o
    }) => o,
  ),
  lines: p.orders.flatMap((o) => o.lines),
  payments: p.payments,
  payouts: p.payouts,
  capital: p.capital ?? [],
  invoices: p.invoices,
  activity: p.activity,
  business: p.business as unknown as Json,
  businessAt: p.businessAt,
});

const stamps = (op: Op) => ({ created_at: op.createdAt, updated_at: op.createdAt });
/** Add `row` if its id is new, else merge `patch` into the row with that id. */
function upsert<T extends { id: string }>(rows: T[], id: string, row: () => T, patch: Partial<T>) {
  return rows.some((x) => x.id === id)
    ? rows.map((x) => (x.id === id ? { ...x, ...patch } : x))
    : [...rows, row()];
}
/** Edit the row with this id; nothing if it is gone. */
const edit = <T extends { id: string }>(rows: T[], id: string, patch: Partial<T>) =>
  rows.map((x) => (x.id === id ? { ...x, ...patch } : x));
const drop = <T extends { id: string }>(rows: T[], id: string) => rows.filter((x) => x.id !== id);

/** A new project's rows: the project and the owner's partner row (made by trigger on the server). */
function newProject(
  op: Op,
  id: string,
  ownerPartner: string,
  row: Partial<ProjectRows['project']>,
) {
  const day = op.createdAt.slice(0, 10);
  const r: ProjectRows = {
    project: {
      id,
      name: '',
      description: null,
      start_date: day,
      end_date: null,
      status: 'active',
      split_mode: 'equal',
      rest_mode: 'equal',
      currency: 'INR',
      next_invoice: 1,
      next_receipt: 1,
      created_by: op.uid,
      is_sample: false,
      locked_at: null,
      gst_on: false,
      ...stamps(op),
      ...row,
    },
    partners: [
      {
        id: ownerPartner,
        project_id: id,
        user_id: op.uid,
        display_name: '',
        invite_email: null,
        invite_phone: null,
        role: 'owner',
        share_pct: 0,
        fixed_fee: 0,
        joined_at: op.createdAt,
        last_seen_at: op.createdAt,
        ...stamps(op),
      },
    ],
    products: [],
    expenses: [],
    billPayments: [],
    orders: [],
    lines: [],
    payments: [],
    payouts: [],
    capital: [],
    invoices: [],
    activity: [],
    business: null,
  };
  return r;
}

/** One project's rows after a change to it; `undefined`: the project goes. */
function apply(r: ProjectRows, op: Op): ProjectRows | undefined {
  const pid = r.project.id;
  switch (op.kind) {
    case 'biz.project.save': {
      const p = op.payload as OpPayloads['biz.project.save'];
      const d = p.draft;
      // As the server does: only the owner edits, and partners left out (not the owner) go.
      if (!r.partners.some((m) => m.user_id === op.uid && m.role === 'owner')) return r;
      const listed = projectPartnerRows(d, p.ownerPartner);
      let partners = r.partners.filter(
        (m) => m.role === 'owner' || listed.some((x) => x.id === m.id),
      );
      for (const x of listed) {
        const { id, display_name, invite_email, invite_phone, ...money } = x;
        if (!id) continue;
        const who = { display_name, invite_email, invite_phone };
        partners = upsert(
          partners,
          id,
          () => ({
            id,
            project_id: pid,
            user_id: null,
            role: 'member',
            joined_at: null,
            last_seen_at: null,
            ...who,
            ...money,
            ...stamps(op),
          }),
          money,
        ).map((m) => (m.id === id && !m.user_id ? { ...m, ...who } : m));
      }
      return {
        ...r,
        partners,
        project: {
          ...r.project,
          name: d.name.trim(),
          description: d.description?.trim() || null,
          start_date: d.startDate || r.project.start_date,
          end_date: d.endDate || null,
          split_mode: d.mode,
          rest_mode: d.restMode,
        },
      };
    }
    case 'biz.project.status': {
      const p = op.payload as OpPayloads['biz.project.status'];
      return { ...r, project: { ...r.project, status: p.status } };
    }
    case 'biz.project.delete':
      return undefined;
    case 'biz.project.gst': {
      const p = op.payload as OpPayloads['biz.project.gst'];
      return { ...r, project: { ...r.project, gst_on: p.on } };
    }
    case 'biz.capital.save': {
      const p = op.payload as OpPayloads['biz.capital.save'];
      if (!p.isNew && !r.capital.some((x) => x.id === p.id)) return r;
      const fields = capitalRow(p.draft);
      const capital = upsert(
        r.capital,
        p.id,
        () => ({ id: p.id, project_id: pid, created_by: op.uid, ...fields, ...stamps(op) }),
        fields,
      );
      return { ...r, capital };
    }
    case 'biz.capital.delete': {
      const { id } = op.payload as OpPayloads['biz.capital.delete'];
      return { ...r, capital: drop(r.capital, id) };
    }
    case 'biz.business.save': {
      const p = op.payload as OpPayloads['biz.business.save'];
      return { ...r, business: p.details as unknown as Json };
    }
    case 'biz.product.save': {
      const p = op.payload as OpPayloads['biz.product.save'];
      const fields = {
        name: p.draft.name.trim(),
        price: p.draft.price,
        unit_cost: p.draft.cost,
        spec: p.draft.spec?.trim() || null,
      };
      if (!p.isNew && !r.products.some((x) => x.id === p.id)) return r;
      const products = upsert(
        r.products,
        p.id,
        () => ({ id: p.id, project_id: pid, sort: p.sort ?? 0, ...fields, ...stamps(op) }),
        fields,
      );
      return { ...r, products };
    }
    case 'biz.product.delete': {
      const { id } = op.payload as OpPayloads['biz.product.delete'];
      return { ...r, products: drop(r.products, id) };
    }
    case 'biz.expense.save': {
      const p = op.payload as OpPayloads['biz.expense.save'];
      if (!p.isNew && !r.expenses.some((x) => x.id === p.id)) return r;
      const b = billRow(p.draft);
      const fields = {
        ...b,
        receipt_path: b.receipt_path || null,
        supplier: b.supplier || null,
        due_date: b.due_date || null,
      };
      const expenses = upsert(
        r.expenses,
        p.id,
        () => ({
          id: p.id,
          project_id: pid,
          paid_by: null,
          mode: null,
          note: null,
          order_id: null,
          gst: null,
          created_by: op.uid,
          ...fields,
          ...stamps(op),
        }),
        fields,
      );
      const pay = p.draft.pay;
      // The payment saved with the bill (one made without an id is named after this op); an id
      // of one of the bill's own payments changes that payment, as the server does.
      const payId = pay?.id ?? `${op.id}:pay`;
      const payFields = pay && {
        amount: Math.round(pay.amount * 100) / 100,
        paid_by: pay.paidBy,
        mode: pay.mode,
        paid_on: pay.date,
      };
      const billPayments = !payFields
        ? r.billPayments
        : r.billPayments.some((x) => x.id === payId)
          ? r.billPayments.map((x) =>
              x.id === payId && x.expense_id === p.id ? { ...x, ...payFields } : x,
            )
          : [
              ...r.billPayments,
              {
                id: payId,
                project_id: pid,
                expense_id: p.id,
                ...payFields,
                created_by: op.uid,
                ...stamps(op),
              },
            ];
      return { ...r, expenses, billPayments };
    }
    case 'biz.expense.delete': {
      const { id } = op.payload as OpPayloads['biz.expense.delete'];
      return {
        ...r,
        expenses: drop(r.expenses, id),
        billPayments: r.billPayments.filter((x) => x.expense_id !== id),
      };
    }
    case 'biz.billPayment.add': {
      const p = op.payload as OpPayloads['biz.billPayment.add'];
      if (!r.expenses.some((x) => x.id === p.expenseId)) return r;
      const row = {
        id: p.id,
        project_id: pid,
        expense_id: p.expenseId,
        amount: p.draft.amount,
        paid_by: p.draft.paidBy,
        mode: p.draft.mode,
        paid_on: p.draft.date,
        created_by: op.uid,
        ...stamps(op),
      };
      return { ...r, billPayments: upsert(r.billPayments, p.id, () => row, {}) };
    }
    case 'biz.billPayment.update': {
      const p = op.payload as OpPayloads['biz.billPayment.update'];
      const d = p.draft;
      return {
        ...r,
        billPayments: edit(r.billPayments, p.id, {
          amount: d.amount,
          paid_by: d.paidBy,
          mode: d.mode,
          paid_on: d.date,
        }),
      };
    }
    case 'biz.billPayment.delete': {
      const { id } = op.payload as OpPayloads['biz.billPayment.delete'];
      return { ...r, billPayments: drop(r.billPayments, id) };
    }
    case 'biz.order.save': {
      const p = op.payload as OpPayloads['biz.order.save'];
      if (!p.isNew && !r.orders.some((x) => x.id === p.id)) return r;
      const fields = orderRow(p.draft);
      const orders = upsert(
        r.orders,
        p.id,
        () => ({ id: p.id, project_id: pid, created_by: op.uid, ...fields, ...stamps(op) }),
        fields,
      );
      // The items are replaced, as the server does.
      const lines = [
        ...r.lines.filter((l) => l.order_id !== p.id),
        ...orderLineRows(p.draft).map((l, i) => ({
          id: `${p.id}:${i}`,
          order_id: p.id,
          sort: i,
          ...l,
          ...stamps(op),
        })),
      ];
      return { ...r, orders, lines };
    }
    case 'biz.order.status': {
      const p = op.payload as OpPayloads['biz.order.status'];
      return { ...r, orders: edit(r.orders, p.id, { status: p.status }) };
    }
    case 'biz.order.delete': {
      const { id } = op.payload as OpPayloads['biz.order.delete'];
      return {
        ...r,
        orders: drop(r.orders, id),
        lines: r.lines.filter((l) => l.order_id !== id),
        payments: r.payments.filter((x) => x.order_id !== id),
        expenses: r.expenses.map((e) => (e.order_id === id ? { ...e, order_id: null } : e)),
        invoices: r.invoices.map((i) => (i.order_id === id ? { ...i, order_id: null } : i)),
      };
    }
    case 'biz.payment.save': {
      const p = op.payload as OpPayloads['biz.payment.save'];
      if (!p.isNew && !r.payments.some((x) => x.id === p.id)) return r;
      if (!r.orders.some((o) => o.id === p.draft.orderId)) return r;
      const d = p.draft;
      const fields = {
        order_id: d.orderId,
        amount: d.amount,
        paid_on: d.date,
        received_by: d.receivedBy,
        mode: d.mode,
      };
      const payments = upsert(
        r.payments,
        p.id,
        () => ({ id: p.id, project_id: pid, created_by: op.uid, ...fields, ...stamps(op) }),
        fields,
      );
      return { ...r, payments };
    }
    case 'biz.payment.delete': {
      const { id } = op.payload as OpPayloads['biz.payment.delete'];
      return { ...r, payments: drop(r.payments, id) };
    }
    case 'biz.payout.save': {
      const p = op.payload as OpPayloads['biz.payout.save'];
      if (!p.isNew && !r.payouts.some((x) => x.id === p.id)) return r;
      const d = p.draft;
      const fields = {
        from_partner: d.from,
        to_partner: d.to,
        amount: d.amount,
        paid_on: d.date,
        mode: d.mode,
      };
      const payouts = upsert(
        r.payouts,
        p.id,
        () => ({ id: p.id, project_id: pid, created_by: op.uid, ...fields, ...stamps(op) }),
        fields,
      );
      return { ...r, payouts };
    }
    case 'biz.payout.delete': {
      const { id } = op.payload as OpPayloads['biz.payout.delete'];
      return { ...r, payouts: drop(r.payouts, id) };
    }
    case 'biz.invoice.save': {
      const p = op.payload as OpPayloads['biz.invoice.save'];
      if (r.invoices.some((i) => i.id === p.id)) return r;
      const old = p.replaces ? r.invoices.find((i) => i.id === p.replaces) : undefined;
      // The number comes from the server unless one was typed; a new version keeps the old one.
      const number = old ? old.number : p.number.trim() || null;
      const invoices = [
        ...r.invoices.map((i) => (i.id === old?.id ? { ...i, replaced_by: p.id } : i)),
        {
          id: p.id,
          project_id: pid,
          order_id: p.orderId,
          payment_id: p.paymentId,
          kind: p.kind,
          number,
          replaced_by: null,
          // The amounts, so a GST project knows its tax before the sync.
          ...(({ date, items, discount, delivery, taxPct, show }) => ({
            date,
            items,
            discount,
            delivery,
            taxPct,
            show,
          }))(p.data),
          created_by: op.uid,
          ...stamps(op),
        },
      ];
      return { ...r, invoices };
    }
    case 'biz.invoice.delete': {
      const { id } = op.payload as OpPayloads['biz.invoice.delete'];
      return { ...r, invoices: drop(r.invoices, id) };
    }
    default:
      return r;
  }
}

/** A project's bill marked as paid (or its undo), as the change to its expense that it makes. */
function asExpenseOp(op: Op): Op {
  if (op.kind === 'bill.pay') {
    const p = op.payload as OpPayloads['bill.pay'];
    if (!p.projectId) return op;
    const { amount, paidOn: date } = p;
    const payload: OpPayloads['biz.expense.save'] = {
      id: p.entry,
      projectId: p.projectId,
      isNew: true,
      draft: {
        title: p.name,
        note: p.name,
        amount,
        date,
        category: 'other',
        personal: false,
        receipt: null,
        supplier: '',
        due: null,
        pay: { id: p.payId, amount, date, paidBy: p.paidBy, mode: null },
      },
    };
    return { ...op, kind: 'biz.expense.save', payload };
  }
  if (op.kind === 'bill.unpay') {
    const { entry: id, projectId } = op.payload as OpPayloads['bill.unpay'];
    return { ...op, kind: 'biz.expense.delete', payload: { id, projectId } };
  }
  return op;
}

/** The project an op changes, made or copied by it. */
const projectOf = (op: Op): string | undefined => {
  const p = op.payload as { id?: string; projectId?: string };
  return op.kind.startsWith('biz.project.') ? p.id : p.projectId;
};

/** A waiting business change shown on the projects. Safe to apply again. */
export function applyBizOp(list: ProjectRecord[], op0: Op): ProjectRecord[] {
  const op = asExpenseOp(op0);
  // Profit income and receipt files change no project row.
  if (!op.kind.startsWith('biz.') || /^biz\.(income|receipt)\./.test(op.kind)) return list;
  const id = projectOf(op);
  const at = list.findIndex((p) => p.id === id);
  if (at < 0) {
    // Only the op that makes a project brings it in; a change to a project gone stays gone.
    if (!id || !op.creates.includes(id)) return list;
    if (op.kind === 'biz.project.save') {
      const p = op.payload as OpPayloads['biz.project.save'];
      const made = newProject(op, id, p.ownerPartner, {});
      made.partners[0]!.display_name = p.draft.partners.find((m) => m.me)?.name.trim() ?? '';
      const r = apply(made, op)!;
      return [...list, projectFromRows(r, op.uid)];
    }
    if (op.kind === 'biz.project.copy') {
      const p = op.payload as OpPayloads['biz.project.copy'];
      const from = list.find((x) => x.id === p.fromId);
      if (!from) return list;
      // My share and the business details come at once; the other partners and the products
      // get their ids on the server, so they show once the copy lands.
      const mine = from.partners.find((m) => m.id === from.me);
      const r = newProject(op, id, p.ownerPartner, {
        name: p.name.trim(),
        description: from.row.description,
        split_mode: from.row.split_mode,
        rest_mode: from.row.rest_mode,
        gst_on: from.row.gst_on,
      });
      r.partners = r.partners.map((m) => ({
        ...m,
        display_name: mine?.display_name ?? '',
        share_pct: mine?.share_pct ?? 0,
        fixed_fee: mine?.fixed_fee ?? 0,
      }));
      r.business = from.business as unknown as Json;
      return [...list, projectFromRows(r, op.uid)];
    }
    return list;
  }
  const r = apply(toRows(list[at]!), op);
  if (!r) return list.filter((_, i) => i !== at);
  return list.map((p, i) => (i === at ? projectFromRows(r, op.uid) : p));
}

/** A waiting profit-share income change shown on the incomes. Safe to apply again. */
export function applyIncomeOp(list: IncomeRow[], op: Op): IncomeRow[] {
  if (op.kind === 'biz.income.remove') {
    const { id } = op.payload as OpPayloads['biz.income.remove'];
    return drop(list, id);
  }
  if (op.kind !== 'biz.income.save') return list;
  const p = op.payload as OpPayloads['biz.income.save'];
  const fields = {
    amount: p.amount,
    source: p.source.slice(0, 80),
    received_on: p.receivedOn,
    bpt_project_id: p.projectId,
  };
  if (!p.isNew && !list.some((x) => x.id === p.id)) return list;
  return upsert(
    list,
    p.id,
    () => ({ id: p.id, user_id: op.uid, salary: false, ...fields, ...stamps(op) }),
    fields,
  );
}

registerOverlay('business', applyBizOp);
registerOverlay('incomes', applyIncomeOp);
