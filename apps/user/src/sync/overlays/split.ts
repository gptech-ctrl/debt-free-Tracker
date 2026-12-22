import {
  expenseRow,
  expenseShareRows,
  groupMemberRows,
  splitGroupsFromRows,
  type GroupRecord,
  type OpPayloads,
  type SplitTableRows,
} from '@dft/api';
import { registerOverlay } from '../overlay';
import type { Op } from '../store';

/** The list back as the server's rows, so a change is applied the way the server would. */
const toRows = (list: GroupRecord[]): SplitTableRows => ({
  groups: list.map((g) => g.row),
  members: list.flatMap((g) => g.members),
  expenses: list.flatMap((g) => g.expenses.map(({ shares: _s, parts: _p, ...e }) => e)),
  shares: list.flatMap((g) => g.expenses.flatMap((e) => e.shares)),
  settlements: list.flatMap((g) => g.settlements),
});

const stamps = (op: Op) => ({ created_at: op.createdAt, updated_at: op.createdAt });

function apply(r: SplitTableRows, op: Op): SplitTableRows {
  const has = (id: string) => r.groups.some((g) => g.id === id);
  switch (op.kind) {
    case 'split.group.save': {
      const p = op.payload as OpPayloads['split.group.save'];
      let { groups, members } = r;
      if (!has(p.id)) {
        // Only the op that makes the group brings it in; an edit of a group gone stays gone.
        if (!op.creates.includes(p.id)) return r;
        groups = [
          ...groups,
          {
            id: p.id,
            name: '',
            created_by: op.uid,
            is_sample: false,
            locked_at: null,
            ...stamps(op),
          },
        ];
        members = [
          ...members,
          {
            id: p.ownerMember,
            group_id: p.id,
            user_id: op.uid,
            display_name: '',
            invite_email: null,
            invite_phone: null,
            role: 'owner',
            joined_at: op.createdAt,
            ...stamps(op),
          },
        ];
      }
      // As the server does: only the owner renames and removes; joined members stay as they are.
      const owner = members.some(
        (m) => m.group_id === p.id && m.user_id === op.uid && m.role === 'owner',
      );
      if (owner) {
        groups = groups.map((g) => (g.id === p.id ? { ...g, name: p.name.trim() } : g));
        members = members.filter(
          (m) => m.group_id !== p.id || m.role === 'owner' || !p.removed.includes(m.id),
        );
      }
      for (const x of groupMemberRows(p.members)) {
        const m = members.find((y) => y.id === x.id);
        if (!m)
          members = [
            ...members,
            { ...x, group_id: p.id, user_id: null, role: 'member', joined_at: null, ...stamps(op) },
          ];
        else if (m.group_id === p.id && !m.user_id)
          members = members.map((y) => (y.id === x.id ? { ...y, ...x } : y));
      }
      return { ...r, groups, members };
    }
    case 'split.group.delete': {
      const { id } = op.payload as OpPayloads['split.group.delete'];
      return { ...r, groups: r.groups.filter((g) => g.id !== id) };
    }
    case 'split.expense.save': {
      const p = op.payload as OpPayloads['split.expense.save'];
      if (!has(p.groupId)) return r;
      const fields = expenseRow(p.draft);
      const old = r.expenses.find((e) => e.id === p.id);
      if (old && old.group_id !== p.groupId) return r;
      const expenses = old
        ? r.expenses.map((e) => (e.id === p.id ? { ...e, ...fields } : e))
        : [
            ...r.expenses,
            {
              id: p.id,
              group_id: p.groupId,
              note: null,
              ...fields,
              created_by: op.uid,
              ...stamps(op),
            },
          ];
      const shares = [
        ...r.shares.filter((s) => s.expense_id !== p.id),
        ...expenseShareRows(p).map((s) => ({ expense_id: p.id, ...s, ...stamps(op) })),
      ];
      return { ...r, expenses, shares };
    }
    case 'split.expense.delete': {
      const { id } = op.payload as OpPayloads['split.expense.delete'];
      return {
        ...r,
        expenses: r.expenses.filter((e) => e.id !== id),
        shares: r.shares.filter((s) => s.expense_id !== id),
      };
    }
    case 'split.settlement.save': {
      const p = op.payload as OpPayloads['split.settlement.save'];
      if (!has(p.groupId)) return r;
      const d = p.draft;
      const fields = { from_member: d.from, to_member: d.to, amount: d.amount, paid_on: d.date };
      const old = r.settlements.find((s) => s.id === p.id);
      if (!old && !p.isNew) return r;
      const settlements = old
        ? r.settlements.map((s) => (s.id === p.id ? { ...s, ...fields } : s))
        : [
            ...r.settlements,
            { id: p.id, group_id: p.groupId, ...fields, created_by: op.uid, ...stamps(op) },
          ];
      return { ...r, settlements };
    }
    case 'split.settlement.delete': {
      const { id } = op.payload as OpPayloads['split.settlement.delete'];
      return { ...r, settlements: r.settlements.filter((s) => s.id !== id) };
    }
    default:
      return r;
  }
}

/** A waiting group, expense or payment change shown on the groups. Safe to apply again. */
export function applySplitOp(list: GroupRecord[], op: Op): GroupRecord[] {
  return op.kind.startsWith('split.') ? splitGroupsFromRows(apply(toRows(list), op), op.uid) : list;
}

registerOverlay('split', applySplitOp);
