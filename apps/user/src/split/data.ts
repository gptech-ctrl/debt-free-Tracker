import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  fetchSplitGroups,
  type ExpenseDraft,
  type ExpenseRecord,
  type GroupRecord,
  type OpPayloads,
  type SettlementDraft,
  type SettlementRow,
} from '@dft/api';
import { useToast } from '@dft/ui';
import { supabase } from '../lib/supabase';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../lib/i18n';
import { newId } from '../sync/ids';
import { useOverlaid } from '../sync/overlay';
import '../sync/overlays/split';
import type { Base } from '../sync/store';
import { useQueueActions } from '../sync/actions';

export const splitKey = (uid: string | undefined) => ['split', uid] as const;

/** Groups the user belongs to, kept in sync with other members through Realtime (§7.13). */
export function useSplitGroups() {
  const uid = useAuth().session?.user.id;
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: splitKey(uid),
    queryFn: () => fetchSplitGroups(supabase!, uid!),
    enabled: !!uid && !!supabase,
  });
  useEffect(() => {
    if (!uid || !supabase) return;
    const client = supabase;
    const refresh = () => void qc.invalidateQueries({ queryKey: splitKey(uid) });
    const ch = client.channel(`split:${uid}:${Math.random().toString(36).slice(2)}`);
    for (const table of [
      'split_groups',
      'split_members',
      'split_expenses',
      'split_expense_shares',
      'split_settlements',
    ])
      ch.on('postgres_changes', { event: '*', schema: 'public', table }, refresh);
    ch.subscribe();
    return () => void client.removeChannel(ch);
  }, [uid, qc]);
  // Realtime refreshes the cache; the changes still waiting on this phone stay on top.
  return { ...q, data: useOverlaid('split', q.data) };
}

export { startFrom } from '../sync/actions';

const draftOf = (e: ExpenseRecord): ExpenseDraft => ({
  title: e.title,
  amount: Number(e.amount),
  paidBy: e.paid_by,
  date: e.spent_on,
  category: e.category,
  mode: e.mode,
  parts: e.parts,
  note: e.note,
});
const settlementDraft = (s: SettlementRow): SettlementDraft => ({
  from: s.from_member,
  to: s.to_member,
  amount: Number(s.amount),
  date: s.paid_on,
});

/**
 * Every group, expense and payment change shows at once and syncs in the background. Edits carry
 * the version they started from (`start`, from `startOf` when the form opened), so a
 * change someone else made meanwhile shows in "Couldn't sync" instead of being overwritten.
 */
export function useSplitActions() {
  const { t } = useI18n();
  const toast = useToast();
  const { sync, keep, startOf, baseAt } = useQueueActions();
  /** Undo: take the change back if it hasn't been sent, otherwise send the opposite one. */
  const undo = (opId: string, back: () => unknown) => () => void (sync.cancel(opId) || back());
  const label = (title: string, amount?: number) => ({ area: 'split' as const, title, amount });

  const saveExpense = (g: GroupRecord, id: string, draft: ExpenseDraft, base: Base) => {
    const memberIds = g.members.map((m) => m.id);
    return keep(
      'split.expense.save',
      { id, groupId: g.id, memberIds, draft },
      {
        rows: [id],
        base,
        ...(base === null ? { creates: [id] } : {}),
        // Waits on the group, the members and the expense if any of them were made offline.
        needs: [g.id, id, ...memberIds],
        label: label(draft.title.trim(), draft.amount),
      },
    );
  };
  const saveSettlement = (
    g: GroupRecord,
    id: string,
    isNew: boolean,
    draft: SettlementDraft,
    title: string,
    base: Base,
  ) =>
    keep(
      'split.settlement.save',
      { id, isNew, groupId: g.id, draft },
      {
        rows: [id],
        base,
        ...(isNew ? { creates: [id] } : {}),
        needs: [g.id, id, draft.from, draft.to],
        label: label(title, draft.amount),
      },
    );

  return {
    startOf,
    /** A new group (`g` undefined) or an edit of `g`; members leave only when in `removed`. */
    async saveGroup(g: GroupRecord | undefined, p: OpPayloads['split.group.save'], start: Base) {
      const made = p.members.filter((m) => !g?.members.some((x) => x.id === m.id)).map((m) => m.id);
      const op = await keep('split.group.save', p, {
        rows: [p.id],
        base: g ? baseAt(p.id, start, g.row.updated_at) : null,
        creates: g ? made : [p.id, p.ownerMember, ...made],
        needs: g ? [p.id] : [],
        label: label(p.name.trim()),
      });
      if (op) toast.show(t(g ? 'toast_saved' : 'ok_group_added'));
      return !!op;
    },
    async deleteGroup(g: GroupRecord) {
      const op = await keep(
        'split.group.delete',
        { id: g.id },
        {
          rows: [g.id],
          base: startOf(g.id, g.row.updated_at),
          needs: [g.id],
          label: label(g.name),
        },
      );
      if (op) toast.show(t('toast_deleted'));
      return !!op;
    },
    /** A new expense (`e` undefined) or an edit of `e` that started at `start`. */
    async saveExpense(
      g: GroupRecord,
      e: ExpenseRecord | undefined,
      draft: ExpenseDraft,
      start: Base,
    ) {
      const op = e
        ? await saveExpense(g, e.id, draft, baseAt(e.id, start, e.updated_at))
        : await saveExpense(g, newId(), draft, null);
      if (op) toast.show(t('toast_saved'));
      return !!op;
    },
    async deleteExpense(g: GroupRecord, e: ExpenseRecord) {
      const op = await keep(
        'split.expense.delete',
        { id: e.id, groupId: g.id },
        {
          rows: [e.id],
          base: startOf(e.id, e.updated_at),
          needs: [g.id, e.id],
          // An Undo sent after it waits on it: if the delete clashes, the re-save is held too,
          // not sent over someone else's edit.
          creates: [e.id],
          label: label(e.title, Number(e.amount)),
        },
      );
      if (!op) return;
      // Undo after it was sent makes it again, with the same id.
      toast.show(t('toast_deleted'), {
        onUndo: undo(op.id, () => saveExpense(g, e.id, draftOf(e), null)),
      });
    },
    /** A new payment (`s` undefined) or an edit of `s` that started at `start`. */
    async saveSettlement(
      g: GroupRecord,
      s: SettlementRow | undefined,
      draft: SettlementDraft,
      title: string,
      start: Base,
    ) {
      const op = s
        ? await saveSettlement(g, s.id, false, draft, title, baseAt(s.id, start, s.updated_at))
        : await saveSettlement(g, newId(), true, draft, title, null);
      if (op) toast.show(t('toast_saved'));
      return !!op;
    },
    async deleteSettlement(g: GroupRecord, s: SettlementRow, title: string) {
      const op = await keep(
        'split.settlement.delete',
        { id: s.id, groupId: g.id },
        {
          rows: [s.id],
          base: startOf(s.id, s.updated_at),
          needs: [g.id, s.id],
          label: label(title, Number(s.amount)),
        },
      );
      if (!op) return;
      toast.show(t('toast_deleted'), {
        onUndo: undo(op.id, () => saveSettlement(g, s.id, true, settlementDraft(s), title, null)),
      });
    },
  };
}
