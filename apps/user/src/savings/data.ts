import { useAccountActions, useAccounts } from '../accounts/data';
import { useQuery } from '@tanstack/react-query';
import { startOfDay, toLocalISODate } from '@dft/core';
import {
  fetchGoals,
  fetchInvestments,
  fetchSavingsSettings,
  type GoalRecord,
  type InvestmentPaymentRow,
  type InvestmentRecord,
  type OpKind,
  type OpPayloads,
  type SavingsSettings,
  withTrackFrom,
} from '@dft/api';
import type { Key } from '@dft/i18n';
import { useToast } from '@dft/ui';
import { supabase } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../auth/AuthProvider';
import { errorKey } from '../lib/errors';
import { newId } from '../sync/ids';
import { useOverlaid } from '../sync/overlay';
import '../sync/overlays/investments';
import '../sync/overlays/goals';
import { takeOverSettingsSave } from '../sync/overlays/savingsSettings';
import { useSync } from '../sync/SyncProvider';
import { undoPatch } from '../sync/undoPatch';

const db = () => {
  if (!supabase) throw new Error('Supabase not configured');
  return supabase;
};

export function useInvestments() {
  const uid = useAuth().session?.user.id;
  const q = useQuery({
    queryKey: ['investments', uid],
    queryFn: () => fetchInvestments(db(), uid!),
    enabled: !!uid,
  });
  // With the changes still waiting on this phone shown over it.
  return { ...q, data: useOverlaid('investments', q.data) };
}

export function useGoals() {
  const uid = useAuth().session?.user.id;
  const q = useQuery({
    queryKey: ['goals', uid],
    queryFn: () => fetchGoals(db(), uid!),
    enabled: !!uid,
  });
  return { ...q, data: useOverlaid('goals', q.data) };
}

const today = () => toLocalISODate(startOfDay());

/** Kept on this phone and sent in the background; null only if the phone couldn't keep it. */
function useKeep() {
  const { t } = useI18n();
  const toast = useToast();
  const sync = useSync();
  const keep = <K extends OpKind>(
    kind: K,
    payload: OpPayloads[K],
    o: Parameters<typeof sync.enqueue>[2],
  ) =>
    sync.enqueue(kind, payload, o).catch((e: unknown) => {
      toast.show(t(errorKey(e)));
      return null;
    });
  /** A change to investment or goal `x`; waits on it if it was added offline. */
  const change = <K extends OpKind>(
    kind: K,
    payload: OpPayloads[K],
    x: { id: string; name: string },
    amount?: number,
  ) =>
    keep(kind, payload, {
      rows: [x.id],
      needs: [x.id],
      label: { area: 'savings', title: x.name, amount },
    });
  /** Undo: take the change back if it hasn't been sent, otherwise send the opposite one. */
  const undo = (opId: string, back: () => unknown) => () => void (sync.cancel(opId) || back());
  return { t, toast, sync, keep, change, undo };
}

/** Mark a tracked investment due paid, with Undo (§11.6). Shows at once; syncs in the background. */
export function useMarkInvestmentPaid() {
  const { t, toast, keep, undo } = useKeep();
  const { defaultFor } = useAccounts();
  const { link } = useAccountActions();
  return async (x: InvestmentRecord, dueKey: string) => {
    const id = newId();
    const o = {
      rows: [id, x.id],
      needs: [x.id],
      label: { area: 'savings' as const, title: x.name, amount: x.amount },
    };
    const op = await keep(
      'investmentPayment.mark',
      { id, investmentId: x.id, dueDate: dueKey, amount: x.amount, paidOn: today() },
      o,
    );
    if (!op) return;
    // One tap, so no picker: it comes out of the default account, if there is one.
    const account = defaultFor(false)?.id;
    if (account) await link('investment_payments', id, account, x.name);
    toast.show(t('toast_paid'), {
      onUndo: undo(op.id, () => keep('investmentPayment.unmark', { id }, o)),
    });
  };
}

// ---------------------------------------------------------------- mutations with Undo (§11.2)
export function useSavingsActions() {
  const { t, toast, sync, keep, change, undo } = useKeep();
  /** Shows `msg` with Undo once `op` is kept; false if the phone couldn't keep it. */
  const done = async (op: Promise<{ id: string } | null>, msg: Key, back: () => unknown) => {
    const o = await op;
    if (!o) return false;
    toast.show(t(msg), { onUndo: undo(o.id, back) });
    return true;
  };
  /** Payments whose mark couldn't sync aren't put back by Undo of a delete. */
  const synced = (x: InvestmentRecord) => {
    const stuck = new Set(sync.problems.flatMap((o) => o.rows));
    return x.paymentRows.filter((p) => !stuck.has(p.id));
  };
  const label = (x: { name: string }, amount: number) => ({
    area: 'savings' as const,
    title: x.name,
    amount,
  });
  return {
    addInvestment: (row: OpPayloads['investment.add']['row']) => {
      const id = newId();
      const x = { id, name: row.name };
      return done(
        keep(
          'investment.add',
          { id, row: withTrackFrom(row, new Date()) },
          { rows: [id], creates: [id], label: { area: 'savings', title: row.name } },
        ),
        'ok_inv_added',
        () => change('investment.delete', { id }, x),
      );
    },
    editInvestment: (x: InvestmentRecord, patch: Partial<InvestmentRecord['row']>) => {
      const before = undoPatch(x.row, patch);
      return done(
        change('investment.update', { id: x.id, patch }, { id: x.id, name: patch.name ?? x.name }),
        'toast_saved',
        () => change('investment.update', { id: x.id, patch: before }, x),
      );
    },
    removeInvestment: (x: InvestmentRecord) =>
      done(change('investment.delete', { id: x.id }, x), 'toast_deleted', () =>
        change('investment.undoDelete', { id: x.id, row: x.row, payments: synced(x) }, x),
      ),
    stopInvestment: (x: InvestmentRecord, stop: boolean) =>
      done(
        change('investment.setStopped', { id: x.id, stopped: stop, today: today() }, x),
        'toast_saved',
        () => change('investment.setStopped', { id: x.id, stopped: !stop, today: today() }, x),
      ),
    /** Change a payment's amount and paid-on date; its due stays. Undo puts the old ones back. */
    editInvestmentPayment: (
      x: InvestmentRecord,
      p: InvestmentPaymentRow,
      amount: number,
      paidOn: string,
    ) => {
      const o = { rows: [p.id, x.id], needs: [x.id], label: label(x, amount) };
      const back = { id: p.id, amount: Number(p.amount ?? x.amount), paidOn: p.paid_on };
      return done(
        keep('investmentPayment.update', { id: p.id, amount, paidOn }, o),
        'toast_saved',
        () => keep('investmentPayment.update', back, o),
      );
    },
    /** Take a payment off (the due is open again). Undo records it again, as it was. */
    deleteInvestmentPayment: (x: InvestmentRecord, p: InvestmentPaymentRow) => {
      const amount = Number(p.amount ?? x.amount);
      const o = { rows: [p.id, x.id], needs: [x.id], label: label(x, amount) };
      return done(keep('investmentPayment.unmark', { id: p.id }, o), 'toast_deleted', () =>
        keep(
          'investmentPayment.mark',
          { id: p.id, investmentId: x.id, dueDate: p.due_date, amount, paidOn: p.paid_on },
          o,
        ),
      );
    },
    addGoal: (row: OpPayloads['goal.add']['row']) => {
      const id = newId();
      const g = { id, name: row.name };
      return done(
        keep(
          'goal.add',
          { id, row },
          { rows: [id], creates: [id], label: { area: 'savings', title: row.name } },
        ),
        'ok_goal_added',
        () => change('goal.delete', { id }, g),
      );
    },
    editGoal: (g: GoalRecord, patch: Partial<GoalRecord['row']>) => {
      const before = undoPatch(g.row, patch);
      return done(
        change('goal.update', { id: g.id, patch }, { id: g.id, name: patch.name ?? g.name }),
        'toast_saved',
        () => change('goal.update', { id: g.id, patch: before }, g),
      );
    },
    removeGoal: (g: GoalRecord) =>
      done(change('goal.delete', { id: g.id }, g), 'toast_deleted', () =>
        change('goal.undoDelete', { id: g.id, row: g.row }, g),
      ),
    setGoalDone: (g: GoalRecord, achieved: boolean) =>
      done(change('goal.update', { id: g.id, patch: { achieved } }, g), 'toast_saved', () =>
        change('goal.update', { id: g.id, patch: { achieved: !achieved } }, g),
      ),
  };
}

/** The screen each saved part belongs to, named as its tab is. */
const PART_LABEL: Record<string, Key> = {
  budget: 'w_budget',
  retirement: 'w_retire',
  npv: 'w_compare',
};

/** Budget, retirement and NPV inputs, saved to user_settings (debounced by callers). */
export function useSavingsSettings() {
  const uid = useAuth().session?.user.id;
  const { t, keep } = useKeep();
  const sync = useSync();
  const q = useQuery({
    queryKey: ['savings-settings', uid],
    queryFn: () => fetchSavingsSettings(db(), uid!),
    enabled: !!uid,
  });
  const data = useOverlaid('savings-settings', q.data);
  const save = (patch: Partial<Omit<SavingsSettings, 'lastTab'>> & { lastTab?: string }) => {
    const { lastTab, ...rest } = patch;
    // The queue as it is now: a save sent since the last render is not taken over again.
    const next = takeOverSettingsSave(sync.list(), uid!, {
      ...rest,
      ...(lastTab ? { last_savings_tab: lastTab } : {}),
    });
    const parts = Object.keys(next.patch).flatMap((k) => (PART_LABEL[k] ? [t(PART_LABEL[k])] : []));
    // Kept first, then the one it takes over is dropped, so the screen never shows neither.
    void keep(
      'savingsSettings.save',
      { userId: uid!, patch: next.patch },
      {
        rows: [uid!],
        label: { area: 'savings', title: parts.join(', ') || t('nav_wealth') },
      },
    ).then((op) => {
      if (op && next.replaces) sync.cancel(next.replaces);
    });
  };
  return { data, save, query: { ...q, data } };
}
