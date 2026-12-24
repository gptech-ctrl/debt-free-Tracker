import type { OpPayloads, RecurringBill } from '@dft/api';
import { registerOverlay } from '../overlay';
import type { Op } from '../store';

/** A waiting bill change shown on the bills list. Safe to apply again. */
export function applyBillOp(list: RecurringBill[], op: Op): RecurringBill[] {
  const edit = (id: string, f: (b: RecurringBill) => Partial<RecurringBill>) =>
    list.map((b) => (b.id === id ? { ...b, ...f(b) } : b));
  switch (op.kind) {
    case 'bill.add': {
      const { bill } = op.payload as OpPayloads['bill.add'];
      if (list.some((b) => b.id === bill.id)) return list;
      const row = {
        ...bill,
        event_id: bill.event_id ?? null,
        split_expense_id: null,
        tab_id: bill.tab_id ?? null,
        user_id: bill.project_id ? null : op.uid,
        paid_count: 0,
        last_entry: null,
        created_at: op.createdAt,
        updated_at: op.createdAt,
      };
      return [...list, row];
    }
    case 'bill.edit': {
      const { id, patch } = op.payload as OpPayloads['bill.edit'];
      // As the server does: a new date or frequency starts counting again.
      return edit(id, (b) =>
        patch.start_date === b.start_date && patch.every_months === b.every_months
          ? patch
          : { ...patch, paid_count: 0 },
      );
    }
    case 'bill.delete': {
      const { id } = op.payload as OpPayloads['bill.delete'];
      return list.filter((b) => b.id !== id);
    }
    // The server unlinks a deleted tab's or event's bills.
    case 'tab.delete':
    case 'event.delete': {
      const { id } = op.payload as OpPayloads['tab.delete'];
      const key = op.kind === 'tab.delete' ? 'tab_id' : 'event_id';
      return list.map((b) => (b[key] === id ? { ...b, [key]: null } : b));
    }
    case 'bill.pay': {
      const { id, paidCount, entry, amount } = op.payload as OpPayloads['bill.pay'];
      return edit(id, (b) =>
        b.paid_count === paidCount ? { paid_count: paidCount + 1, amount, last_entry: entry } : {},
      );
    }
    case 'bill.unpay': {
      const { id, paidCount, entry, amount } = op.payload as OpPayloads['bill.unpay'];
      return edit(id, (b) =>
        b.last_entry === entry && b.paid_count === paidCount + 1
          ? { paid_count: paidCount, amount, last_entry: null }
          : {},
      );
    }
    default:
      return list;
  }
}

registerOverlay('bills', applyBillOp);
