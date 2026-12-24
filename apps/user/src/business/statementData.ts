/** A loaded project in the shape the statements read. */
import type { StatementProject } from '@dft/core';
import type { ProjectRecord } from '@dft/api';

const n = (v: unknown) => Number(v) || 0;

export function statementProject(p: ProjectRecord): StatementProject {
  return {
    name: p.row.name,
    rule: p.core.rule,
    gstOn: !!p.row.gst_on,
    capital: (p.capital ?? []).map((x) => ({
      partnerId: x.partner_id,
      kind: x.kind,
      date: x.entry_date,
      amount: n(x.amount),
    })),
    partners: p.core.partners.map((x) => ({
      ...x,
      name: p.partners.find((m) => m.id === x.id)?.display_name.trim() ?? '',
    })),
    orders: p.orders.map((o) => {
      const lines = o.lines.map((l) => ({
        name: l.name,
        qty: n(l.qty),
        price: n(l.unit_price),
        cost: l.unit_cost == null ? null : n(l.unit_cost),
      }));
      const goods = lines.reduce((a, l) => a + Math.round(l.qty * l.price * 100), 0) / 100;
      // The live invoice's number (the last one not replaced), else a short id.
      const invoice = o.invoices
        .filter((i) => i.kind === 'invoice' && i.number && !i.replaced_by)
        .at(-1);
      return {
        id: o.id,
        ref: invoice?.number ?? `#${o.id.slice(0, 6)}`,
        date: o.order_date,
        delivery: o.delivery_date,
        customer: o.customer_name,
        cancelled: o.status === 'cancelled',
        gross: (Math.round(goods * 100) + Math.round(n(o.delivery_charge) * 100)) / 100,
        discount: n(o.discount),
        total: o.total,
        due: o.due,
        lines,
        ...(o.invoice ? { invoice: o.invoice } : {}),
      };
    }),
    receipts: p.payments.map((x) => ({
      orderId: x.order_id,
      date: x.paid_on,
      amount: n(x.amount),
      mode: x.mode,
    })),
    expenses: p.expenses.map((e) => ({
      id: e.id,
      title: e.title,
      supplier: e.supplier ?? '',
      date: e.spent_on,
      dueDate: e.due_date,
      amount: n(e.amount),
      category: e.category,
      personal: e.is_personal,
      gst: e.gst == null ? null : n(e.gst),
      orderId: e.order_id,
      pays: e.pays.map((x) => ({
        date: x.paid_on,
        amount: n(x.amount),
        mode: x.mode,
        by: x.paid_by,
      })),
    })),
  };
}
