import { useQuery } from '@tanstack/react-query';
import { fetchBills, type BillFields, type ProjectRecord, type RecurringBill } from '@dft/api';
import { billDue, startOfDay, toLocalISODate, type BillEvery } from '@dft/core';
import type { Key } from '@dft/i18n';
import { useToast } from '@dft/ui';
import { supabase } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../auth/AuthProvider';
import { useQueueActions } from '../sync/actions';
import { newId } from '../sync/ids';
import { useOverlaid } from '../sync/overlay';
import '../sync/overlays/recurring';
import type { Base } from '../sync/store';

/** A bill with its next due date. */
export type Bill = RecurringBill & { due: string };

/** The name of each frequency. */
export const EVERY: Record<BillEvery, Key> = {
  1: 'fq_monthly',
  2: 'fq_2months',
  3: 'fq_quarterly',
  12: 'fq_yearly',
};

/** The rent and bills of a project, or with null my own; the soonest due first. */
export function useBills(projectId: string | null) {
  const uid = useAuth().session?.user.id;
  const q = useQuery({
    queryKey: ['bills', uid],
    queryFn: () => fetchBills(supabase!),
    enabled: !!uid && !!supabase,
    // Partners change a project's bills, and Realtime doesn't tell.
    refetchOnMount: 'always',
  });
  const data = useOverlaid('bills', q.data)
    ?.filter((b) => b.project_id === projectId)
    .map((b): Bill => ({ ...b, due: billDue(b.start_date, b.every_months, b.paid_count) }))
    .sort((a, b) => a.due.localeCompare(b.due));
  return { ...q, data };
}

/** Changes to my bills, or to those of `project`. Each shows at once and syncs in the background. */
export function useBillActions(project?: ProjectRecord) {
  const { t } = useI18n();
  const toast = useToast();
  const { sync, keep, startOf, baseAt } = useQueueActions();
  const projectId = project?.id ?? null;
  const label = (title: string, amount: number) => ({
    area: project ? ('biz' as const) : ('spend' as const),
    title,
    amount,
  });

  return {
    startOf,
    /** A new bill (`b` undefined), or an edit of `b` that began at `start`. */
    async save(b: Bill | undefined, patch: BillFields, start: Base) {
      const id = b?.id ?? newId();
      const o = { rows: [id], label: label(patch.name, patch.amount) };
      // An event or tab made offline is sent before the bill that names it.
      const linked = [patch.event_id, patch.tab_id].filter((x): x is string => !!x);
      const op = await (b
        ? keep(
            'bill.edit',
            { id, projectId, patch },
            // Partners share a project's bills; of my own the latest change wins.
            { ...o, needs: [id, ...linked], base: project && baseAt(id, start, b.updated_at) },
          )
        : keep(
            'bill.add',
            { bill: { ...patch, id, project_id: projectId } },
            { ...o, creates: [id], needs: project ? [project.id] : linked },
          ));
      if (op) toast.show(t('toast_saved'));
      return !!op;
    },
    async remove(b: Bill) {
      const op = await keep(
        'bill.delete',
        { id: b.id, projectId },
        {
          rows: [b.id],
          needs: [b.id],
          base: project && startOf(b.id, b.updated_at),
          label: label(b.name, b.amount),
        },
      );
      if (op) toast.show(t('toast_deleted'));
      return !!op;
    },
    /** Records the money and moves to the next date; Undo takes both back. */
    async pay(b: Bill, amount: number, paidBy: string) {
      const { id, kind, name, paid_count: paidCount } = b;
      const entry = newId();
      const payId = newId();
      const made = projectId ? [entry, payId] : [entry];
      const pay = {
        id,
        paidCount,
        entry,
        amount,
        kind,
        name,
        paidOn: toLocalISODate(startOfDay()),
        eventId: b.event_id,
        tabId: b.tab_id,
      };
      const op = await keep(
        'bill.pay',
        projectId ? { ...pay, projectId, paidBy, payId } : { ...pay, projectId: null },
        {
          // The bill first (a base is its first row's); what it makes shows the waiting or problem tag.
          rows: [id, ...made],
          creates: made,
          needs: [id, paidBy],
          label: label(name, amount),
        },
      );
      if (!op) return false;
      toast.show(t('toast_paid'), {
        // Not sent yet: take it back. Otherwise send the opposite.
        onUndo: () =>
          void (
            sync.cancel(op.id) ||
            keep(
              'bill.unpay',
              { id, projectId, paidCount, entry, amount: b.amount },
              { rows: [id], needs: [id, entry], label: label(name, amount) },
            )
          ),
      });
      return { entry, payId };
    },
  };
}
