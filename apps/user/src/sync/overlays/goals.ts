import { goalRecord, type GoalRecord, type GoalRow, type OpPayloads } from '@dft/api';
import { registerOverlay } from '../overlay';
import type { Op } from '../store';

/** Columns a new goal gets from the database when the insert leaves them out. */
const BLANK = {
  category: 'other' as const,
  already_saved: 0,
  need_by_month: null,
  savings_account: true,
  achieved: false,
  is_sample: false,
  note: null,
};

/** A waiting goal change shown on the goals list. Safe to apply again. */
export function applyGoalOp(list: GoalRecord[], op: Op): GoalRecord[] {
  switch (op.kind) {
    case 'goal.add': {
      const p = op.payload as OpPayloads['goal.add'];
      if (list.some((g) => g.id === p.id)) return list;
      const row = {
        ...BLANK,
        ...p.row,
        id: p.id,
        user_id: op.uid,
        created_at: op.createdAt,
        updated_at: op.createdAt,
      } as GoalRow;
      return [...list, goalRecord(row)];
    }
    case 'goal.update': {
      const { id, patch } = op.payload as OpPayloads['goal.update'];
      return list.map((g) => (g.id === id ? goalRecord({ ...g.row, ...patch }) : g));
    }
    case 'goal.delete': {
      const { id } = op.payload as OpPayloads['goal.delete'];
      return list.filter((g) => g.id !== id);
    }
    case 'goal.undoDelete': {
      const { row } = op.payload as OpPayloads['goal.undoDelete'];
      if (list.some((g) => g.id === row.id)) return list;
      return [...list, goalRecord(row)].sort((a, b) =>
        a.row.created_at.localeCompare(b.row.created_at),
      );
    }
    default:
      return list;
  }
}

registerOverlay('goals', applyGoalOp);
