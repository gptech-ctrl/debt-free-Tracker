import { useCallback, useMemo } from 'react';
import { formatMoney } from '../lib/money';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toLocalISODate, amountDue, isDebitCard, startOfDay } from '@dft/core';
import {
  fetchDebts,
  fetchPlanSettings,
  paidPreview,
  type DebtPaymentRow,
  type DebtRecord,
  type DebtRow,
  type OpKind,
  type OpPayloads,
  type PlanSettings,
  type TablesInsert,
} from '@dft/api';
import { TOAST_MS, useToast } from '@dft/ui';
import { supabase } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../auth/AuthProvider';
import { errorKey } from '../lib/errors';
import { newId } from '../sync/ids';
import { useOverlaid } from '../sync/overlay';
import '../sync/overlays/debts';
import '../sync/overlays/plan';
import { useSync } from '../sync/SyncProvider';
import { undoPatch } from '../sync/undoPatch';
import { restorable } from './undo';

const db = () => {
  if (!supabase) throw new Error('Supabase not configured');
  return supabase;
};

export const debtsKey = (uid: string | undefined) => ['debts', uid] as const;

/** Every saved row, debit cards included. Only for screens that list or name cards. */
export function useAllDebts() {
  const { session } = useAuth();
  const uid = session?.user.id;
  const q = useQuery({
    queryKey: debtsKey(uid),
    queryFn: () => fetchDebts(db(), uid!),
    enabled: !!uid,
  });
  // With the changes still waiting on this phone shown over it.
  return { ...q, data: useOverlaid('debts', q.data) };
}

/** What the user owes or is owed: a debit card is not a debt. */
export function useDebts() {
  const q = useAllDebts();
  const data = useMemo(() => q.data?.filter((d) => !isDebitCard(d)), [q.data]);
  return { ...q, data };
}

export function usePlanSettings() {
  const { session } = useAuth();
  const uid = session?.user.id;
  const { t } = useI18n();
  const toast = useToast();
  const sync = useSync();
  const q = useQuery({
    queryKey: ['plan', uid],
    queryFn: () => fetchPlanSettings(db(), uid!),
    enabled: !!uid,
  });
  const data = useOverlaid('plan', q.data);
  const save = useCallback(
    (s: PlanSettings) =>
      void sync
        .enqueue(
          'plan.save',
          { userId: uid!, settings: s },
          { rows: [uid!], label: { area: 'debt', title: t('payoff_plan') } },
        )
        .catch((e: unknown) => toast.show(t(errorKey(e)))),
    [sync, uid, t, toast],
  );
  return { settings: data ?? { strategy: 'avalanche' as const, extra: 0 }, save };
}

/** Every change shows at once, syncs in the background, and shows a toast with Undo (§11.2). */
export function useDebtActions() {
  const { t } = useI18n();
  const toast = useToast();
  const sync = useSync();
  const nav = useNavigate();
  /** Kept on this phone and sent in the background; null only if the phone couldn't keep it. */
  const keep = <K extends OpKind>(
    kind: K,
    payload: OpPayloads[K],
    o: Parameters<typeof sync.enqueue>[2],
  ) =>
    sync.enqueue(kind, payload, o).catch((e: unknown) => {
      toast.show(t(errorKey(e)));
      return null;
    });
  const label = (d: { name: string }, amount?: number) => ({
    area: 'debt' as const,
    title: d.name,
    amount,
  });
  /** A change to debt `id`; waits on the debt if it was added offline. */
  const change = <K extends OpKind>(
    kind: K,
    payload: OpPayloads[K],
    d: { id: string; name: string },
  ) => keep(kind, payload, { rows: [d.id], needs: [d.id], label: label(d) });
  /** Undo: take the change back if it hasn't been sent, otherwise send the opposite one. */
  const undo = (opId: string, back: () => unknown) => () => void (sync.cancel(opId) || back());

  return {
    /** `next` names the step after adding (default: see the plan). */
    async add(
      row: Omit<TablesInsert<'debts'>, 'user_id'>,
      next?: (id: string) => { label: string; onClick: () => void },
    ) {
      const id = newId();
      const op = await keep(
        'debt.add',
        { id, row },
        { rows: [id], creates: [id], label: label(row) },
      );
      if (!op) return false;
      const debit = row.card_kind === 'debit';
      // "Card added. Add its current bill now…" only when that is the next step.
      toast.show(t(debit ? 'ok_debit_added' : next ? 'ok_card_added' : 'ok_debt_added'), {
        onUndo: undo(op.id, () => change('debt.delete', { id }, { id, name: row.name })),
        action: debit
          ? undefined
          : (next?.(id) ?? {
              label: t('ok_view_plan'),
              onClick: () => nav('/debts/plan'),
            }),
      });
      return true;
    },
    async edit(d: DebtRecord, patch: Partial<DebtRow>) {
      const before = undoPatch(d.row, patch);
      const op = await change(
        'debt.update',
        { id: d.id, patch },
        { id: d.id, name: patch.name ?? d.name },
      );
      if (!op) return false;
      toast.show(t((patch.card_kind ?? d.cardKind) === 'debit' ? 'toast_saved' : 'ok_debt_saved'), {
        onUndo: undo(op.id, () => change('debt.update', { id: d.id, patch: before }, d)),
      });
      return true;
    },
    /** Shows the payment and the new balance at once; it syncs in the background. */
    async pay(d: DebtRecord, amount: number, date = toLocalISODate(startOfDay())) {
      const id = newId();
      const op = await keep(
        'debtPayment.record',
        { id, debtId: d.id, amount, date },
        // Waits on the debt if it was added offline.
        { rows: [id, d.id], needs: [d.id], label: label(d, amount) },
      );
      if (!op) return false;
      const next = paidPreview(d, amount, date, id);
      toast.show(
        next.row.closed
          ? t('toast_closed')
          : t('ok_paid', { name: d.name, x: formatMoney(next.balance) }),
        {
          onUndo: undo(op.id, () =>
            keep(
              'debtPayment.delete',
              { id },
              { rows: [id, d.id], needs: [d.id], label: label(d, amount) },
            ),
          ),
        },
      );
      return true;
    },
    /** Change a payment's amount and date; the balance follows at once, the server agrees later. */
    async editPayment(d: DebtRecord, p: DebtPaymentRow, amount: number, date: string) {
      const o = { rows: [p.id, d.id], needs: [d.id], label: label(d, amount) };
      // Held while its Undo shows, so Undo only ever takes it back: an edit sent back after it
      // synced could leave the interest and balance off.
      const op = await keep(
        'debtPayment.update',
        { id: p.id, amount, date },
        { ...o, holdMs: TOAST_MS },
      );
      if (!op) return false;
      toast.show(t('toast_saved'), {
        onUndo: () => {
          // Tapped just as the hold ran out: it was sent, so it stays saved.
          if (!sync.cancel(op.id)) toast.show(t('toast_saved'));
        },
      });
      return true;
    },
    /** Take a payment off: what it paid goes back on the balance. */
    async deletePayment(d: DebtRecord, p: DebtPaymentRow) {
      const amount = Number(p.amount);
      const o = { rows: [p.id, d.id], needs: [d.id], label: label(d, amount) };
      // Held on this phone while its Undo shows, so Undo only ever takes it back: recording the
      // payment again after it synced would work its interest out anew on today's balance.
      const op = await keep('debtPayment.delete', { id: p.id }, { ...o, holdMs: TOAST_MS });
      if (!op) return false;
      toast.show(t('toast_deleted'), {
        onUndo: () => {
          // Tapped just as the hold ran out: it was sent, so it stays deleted.
          if (!sync.cancel(op.id)) toast.show(t('toast_deleted'));
        },
      });
      return true;
    },
    markPaid(d: DebtRecord) {
      return this.pay(d, amountDue(d));
    },
    async setClosed(d: DebtRecord, closed: boolean) {
      const op = await change('debt.setClosed', { id: d.id, closed }, d);
      if (!op) return;
      toast.show(t(closed ? 'toast_closed' : 'toast_saved'), {
        onUndo: undo(op.id, () => change('debt.setClosed', { id: d.id, closed: !closed }, d)),
      });
    },
    async remove(d: DebtRecord) {
      const op = await change('debt.delete', { id: d.id }, d);
      if (!op) return;
      toast.show(t('toast_deleted'), {
        onUndo: undo(op.id, () => {
          const back = restorable(d, sync.problems);
          return keep(
            'debt.undoDelete',
            { id: d.id, row: back.row, payments: back.paymentRows },
            { rows: [d.id], needs: [d.id], label: label(d) },
          );
        }),
      });
    },
  };
}
