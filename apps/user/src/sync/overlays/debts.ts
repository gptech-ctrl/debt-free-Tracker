import {
  debtRecord,
  editedPreview,
  paidPreview,
  unpaidPreview,
  type DebtRecord,
  type DebtRow,
  type OpPayloads,
} from '@dft/api';
import { registerOverlay } from '../overlay';
import type { Op } from '../store';

/** Columns a new debt gets from the database when the insert leaves them out. */
const BLANK = {
  sub_type: null,
  lender: null,
  interest_rate: 0,
  emi: null,
  tenure_months: null,
  due_day: null,
  monthly_interest: null,
  renewal_date: null,
  credit_limit: null,
  min_due: null,
  instalment: null,
  total_months: null,
  months_paid: null,
  chitty_value: null,
  prize_taken: null,
  due_date: null,
  notes: null,
  closed: false,
  closed_at: null,
  is_sample: false,
  split_group_id: null,
  statement_day: null,
  last_bill_on: null,
  card_kind: null,
  vehicle_id: null,
};

/** Debt `id` with its row changed by `f`. */
const change = (list: DebtRecord[], id: string, f: (r: DebtRow) => DebtRow) =>
  list.map((d) => (d.id === id ? debtRecord(f(d.row), d.paymentRows) : d));

/** A waiting debt, payment or card bill change shown on the debts list. Safe to apply again. */
export function applyDebtOp(list: DebtRecord[], op: Op): DebtRecord[] {
  switch (op.kind) {
    case 'vehicleLoan.set': {
      const p = op.payload as OpPayloads['vehicleLoan.set'];
      return change(list, p.debtId, (r) => ({ ...r, vehicle_id: p.vehicleId }));
    }
    case 'debt.add': {
      const p = op.payload as OpPayloads['debt.add'];
      if (list.some((d) => d.id === p.id)) return list;
      const row = {
        ...BLANK,
        ...p.row,
        id: p.id,
        user_id: op.uid,
        original_amount: p.originalAmount ?? p.row.balance,
        created_at: op.createdAt,
        updated_at: op.createdAt,
      } as DebtRow;
      return [...list, debtRecord(row, [])];
    }
    case 'debt.update': {
      const { id, patch } = op.payload as OpPayloads['debt.update'];
      return change(list, id, (r) => ({ ...r, ...patch }));
    }
    case 'debt.setClosed': {
      const { id, closed } = op.payload as OpPayloads['debt.setClosed'];
      return change(list, id, (r) => ({
        ...r,
        closed,
        closed_at: closed ? (r.closed_at ?? op.createdAt) : null,
      }));
    }
    case 'debt.delete': {
      const { id } = op.payload as OpPayloads['debt.delete'];
      return list.filter((d) => d.id !== id);
    }
    case 'debt.undoDelete': {
      const { row, payments } = op.payload as OpPayloads['debt.undoDelete'];
      if (list.some((d) => d.id === row.id)) return list;
      return [...list, debtRecord(row, payments)].sort((a, b) =>
        a.row.created_at.localeCompare(b.row.created_at),
      );
    }
    case 'debtPayment.record': {
      const { id, debtId, amount, date } = op.payload as OpPayloads['debtPayment.record'];
      return list.map((d) =>
        d.id === debtId && !d.paymentRows.some((p) => p.id === id)
          ? paidPreview(d, amount, date, id)
          : d,
      );
    }
    case 'debtPayment.update': {
      const { id, amount, date } = op.payload as OpPayloads['debtPayment.update'];
      return list.map((d) => editedPreview(d, id, amount, date));
    }
    case 'debtPayment.delete': {
      const { id } = op.payload as OpPayloads['debtPayment.delete'];
      return list.map((d) => unpaidPreview(d, id));
    }
    case 'cardBill.save': {
      const { id, bill } = op.payload as OpPayloads['cardBill.save'];
      return change(list, id, (r) => ({
        ...r,
        balance: bill.balance,
        min_due: bill.minDue,
        last_bill_on: bill.statementOn,
      }));
    }
    default:
      return list;
  }
}

registerOverlay('debts', applyDebtOp);
