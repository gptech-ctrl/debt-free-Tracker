import { toLocalISODate } from '@dft/core';
import {
  tabsFromRows,
  toRow,
  type OpPayloads,
  type SpendInput,
  type TabPaymentRow,
  type TabPurchaseRow,
  type TabRecord,
} from '@dft/api';
import { registerOverlay } from '../overlay';
import type { Op } from '../store';

interface Rows {
  tabs: TabRecord['row'][];
  purchases: TabPurchaseRow[];
  payments: TabPaymentRow[];
}

/** The list back as the server's rows, so a change is applied the way the server would. */
const toRows = (list: TabRecord[]): Rows => ({
  tabs: list.map((x) => x.row),
  purchases: list.flatMap((x) => x.purchaseRows),
  payments: list.flatMap((x) => x.payments),
});

/** Rebuilt from rows, open tabs first as the server lists them. */
const fromRows = (r: Rows) =>
  tabsFromRows(r.tabs, r.purchases, r.payments).sort((a, b) => Number(a.closed) - Number(b.closed));

const trim = (s: string, max: number) => (s.trim() ? s.trim().slice(0, max) : null);

/** A spend's place on a tab: on the tab it names, off every other. */
const purchase = (r: Rows, id: string, s: SpendInput | null, op: Op): Rows => {
  const had = r.purchases.find((p) => p.id === id);
  const rest = r.purchases.filter((p) => p !== had);
  if (!s?.tabId) return { ...r, purchases: rest };
  const row = toRow(s);
  const p: TabPurchaseRow = {
    id,
    user_id: had?.user_id ?? op.uid,
    amount: row.amount,
    jar: row.jar,
    category: row.category,
    note: row.note ?? null,
    spent_on: s.spentOn,
    paid_with: null,
    tab_id: s.tabId,
    event_id: row.event_id ?? null,
    split_expense_id: null,
    // Kept on an edit, so the tab's first purchase stays the same one.
    created_at: had?.created_at ?? op.createdAt,
    updated_at: op.createdAt,
  };
  return { ...r, purchases: [...rest, p] };
};

function apply(r: Rows, op: Op): Rows {
  switch (op.kind) {
    case 'bill.pay': {
      const p = op.payload as OpPayloads['bill.pay'];
      if (p.projectId || !p.tabId) return r;
      const category = p.kind === 'rent' ? 'rent' : 'bills';
      const spend = { ...p, jar: 'needs' as const, category, note: p.name, spentOn: p.paidOn };
      return purchase(r, p.entry, spend, op);
    }
    case 'bill.unpay':
      return purchase(r, (op.payload as OpPayloads['bill.unpay']).entry, null, op);
    case 'tab.save': {
      const { id, draft: d } = op.payload as OpPayloads['tab.save'];
      const fields = {
        shop: d.shop.trim().slice(0, 60),
        purpose: trim(d.purpose, 80),
        clear_by: d.clearBy || null,
      };
      if (r.tabs.some((x) => x.id === id))
        return { ...r, tabs: r.tabs.map((x) => (x.id === id ? { ...x, ...fields } : x)) };
      if (!(op.payload as OpPayloads['tab.save']).isNew) return r;
      const row = {
        id,
        user_id: op.uid,
        ...fields,
        opened_on: toLocalISODate(new Date(op.createdAt)),
        closed_at: null,
        created_at: op.createdAt,
        updated_at: op.createdAt,
      };
      return { ...r, tabs: [row, ...r.tabs] };
    }
    case 'tab.setClosed': {
      const { id, closed } = op.payload as OpPayloads['tab.setClosed'];
      const at = (x: string | null) => (closed ? (x ?? op.createdAt) : null);
      return {
        ...r,
        tabs: r.tabs.map((x) => (x.id === id ? { ...x, closed_at: at(x.closed_at) } : x)),
      };
    }
    case 'tab.delete': {
      // Its payments go with it; its purchases stay as spends, off the tab.
      const { id } = op.payload as OpPayloads['tab.delete'];
      return {
        tabs: r.tabs.filter((x) => x.id !== id),
        purchases: r.purchases.filter((p) => p.tab_id !== id),
        payments: r.payments.filter((p) => p.tab_id !== id),
      };
    }
    case 'tabPayment.add': {
      const { id, draft: d } = op.payload as OpPayloads['tabPayment.add'];
      if (r.payments.some((p) => p.id === id) || !r.tabs.some((x) => x.id === d.tabId)) return r;
      const row = {
        id,
        user_id: op.uid,
        tab_id: d.tabId,
        amount: Math.round(d.amount * 100) / 100,
        paid_on: d.date,
        mode: d.mode,
        note: trim(d.note, 120),
        created_at: op.createdAt,
        updated_at: op.createdAt,
      };
      return { ...r, payments: [...r.payments, row] };
    }
    case 'tabPayment.update': {
      const { id, draft: d } = op.payload as OpPayloads['tabPayment.update'];
      const fields = {
        amount: Math.round(d.amount * 100) / 100,
        paid_on: d.date,
        mode: d.mode,
        note: trim(d.note, 120),
      };
      return { ...r, payments: r.payments.map((p) => (p.id === id ? { ...p, ...fields } : p)) };
    }
    case 'tabPayment.delete': {
      const { id } = op.payload as OpPayloads['tabPayment.delete'];
      return { ...r, payments: r.payments.filter((p) => p.id !== id) };
    }
    case 'spend.add': {
      const { spend } = op.payload as OpPayloads['spend.add'];
      return purchase(r, spend.id, spend, op);
    }
    case 'spend.update': {
      const p = op.payload as OpPayloads['spend.update'];
      return purchase(r, p.id, p.spend, op);
    }
    case 'spend.undoDelete': {
      const { spend } = op.payload as OpPayloads['spend.undoDelete'];
      return purchase(r, spend.id, spend, op);
    }
    case 'spend.delete':
      return purchase(r, (op.payload as OpPayloads['spend.delete']).id, null, op);
    default:
      return r;
  }
}

const KINDS = new Set([
  'tab.save',
  'tab.setClosed',
  'tab.delete',
  'tabPayment.add',
  'tabPayment.update',
  'tabPayment.delete',
  'spend.add',
  'spend.update',
  'spend.undoDelete',
  'spend.delete',
  'bill.pay',
  'bill.unpay',
]);

/** A waiting tab, payment or purchase change shown on the tabs list. Safe to apply again. */
export function applyTabOp(list: TabRecord[], op: Op): TabRecord[] {
  return KINDS.has(op.kind) ? fromRows(apply(toRows(list), op)) : list;
}

registerOverlay('tabs', applyTabOp);
