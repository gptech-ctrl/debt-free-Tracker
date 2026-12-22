import {
  investmentRecord,
  type InvestmentRecord,
  type InvestmentRow,
  type OpPayloads,
} from '@dft/api';
import { registerOverlay } from '../overlay';
import type { Op } from '../store';

/** Columns a new investment gets from the database when the insert leaves them out. */
const BLANK = {
  provider: null,
  tenure_years: null,
  tenure_months: null,
  expected_return: null,
  cover_amount: null,
  maturity_benefit: null,
  current_value: null,
  for_retirement: false,
  notes: null,
  stopped: false,
  stopped_on: null,
  is_sample: false,
};

/** Investment `id` rebuilt by `f` from its row and payments. */
const change = (
  list: InvestmentRecord[],
  id: string,
  f: (x: InvestmentRecord) => [InvestmentRow, InvestmentRecord['paymentRows']],
) => list.map((x) => (x.id === id ? investmentRecord(...f(x)) : x));

/** A waiting investment or tracked-due change shown on the investments list. Safe to apply again. */
export function applyInvestmentOp(list: InvestmentRecord[], op: Op): InvestmentRecord[] {
  switch (op.kind) {
    case 'investment.add': {
      const p = op.payload as OpPayloads['investment.add'];
      if (list.some((x) => x.id === p.id)) return list;
      const row = {
        ...BLANK,
        ...p.row,
        id: p.id,
        user_id: op.uid,
        created_at: op.createdAt,
        updated_at: op.createdAt,
      } as InvestmentRow;
      return [...list, investmentRecord(row, [])];
    }
    case 'investment.update': {
      const { id, patch } = op.payload as OpPayloads['investment.update'];
      return change(list, id, (x) => [{ ...x.row, ...patch }, x.paymentRows]);
    }
    case 'investment.setStopped': {
      const { id, stopped, today } = op.payload as OpPayloads['investment.setStopped'];
      return change(list, id, (x) => [
        { ...x.row, stopped, stopped_on: stopped ? today : null },
        x.paymentRows,
      ]);
    }
    case 'investment.delete': {
      const { id } = op.payload as OpPayloads['investment.delete'];
      return list.filter((x) => x.id !== id);
    }
    case 'investment.undoDelete': {
      const { row, payments } = op.payload as OpPayloads['investment.undoDelete'];
      if (list.some((x) => x.id === row.id)) return list;
      return [...list, investmentRecord(row, payments)].sort((a, b) =>
        a.row.created_at.localeCompare(b.row.created_at),
      );
    }
    case 'investmentPayment.mark': {
      const p = op.payload as OpPayloads['investmentPayment.mark'];
      return change(list, p.investmentId, (x) => [
        x.row,
        x.paymentRows.some((r) => r.id === p.id)
          ? x.paymentRows
          : [
              ...x.paymentRows,
              {
                id: p.id,
                investment_id: p.investmentId,
                user_id: op.uid,
                due_date: p.dueDate,
                paid_on: p.paidOn,
                amount: p.amount,
                created_at: op.createdAt,
                updated_at: op.createdAt,
              },
            ],
      ]);
    }
    case 'investmentPayment.update': {
      const { id, amount, paidOn } = op.payload as OpPayloads['investmentPayment.update'];
      return list.map((x) =>
        x.paymentRows.some((r) => r.id === id)
          ? investmentRecord(
              x.row,
              x.paymentRows.map((r) => (r.id === id ? { ...r, amount, paid_on: paidOn } : r)),
            )
          : x,
      );
    }
    case 'investmentPayment.unmark': {
      const { id } = op.payload as OpPayloads['investmentPayment.unmark'];
      return list.map((x) =>
        x.paymentRows.some((r) => r.id === id)
          ? investmentRecord(
              x.row,
              x.paymentRows.filter((r) => r.id !== id),
            )
          : x,
      );
    }
    default:
      return list;
  }
}

registerOverlay('investments', applyInvestmentOp);
