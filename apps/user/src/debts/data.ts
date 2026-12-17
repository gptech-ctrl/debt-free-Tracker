import { formatMoney } from '../lib/money';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toLocalISODate, amountDue, startOfDay } from '@dft/core';
import {
  deleteDebt,
  fetchDebts,
  fetchPlanSettings,
  insertDebt,
  paidPreview,
  recordPayment,
  restoreDebt,
  savePlanSettings,
  setClosed,
  undoPayment,
  updateDebt,
  type DebtRecord,
  type DebtRow,
  type PlanSettings,
  type TablesInsert,
} from '@dft/api';
import { useToast } from '@dft/ui';
import { supabase } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../auth/AuthProvider';
import { errorKey } from '../lib/errors';

const db = () => {
  if (!supabase) throw new Error('Supabase not configured');
  return supabase;
};

export const debtsKey = (uid: string | undefined) => ['debts', uid] as const;

export function useDebts() {
  const { session } = useAuth();
  const uid = session?.user.id;
  return useQuery({
    queryKey: debtsKey(uid),
    queryFn: () => fetchDebts(db(), uid!),
    enabled: !!uid,
  });
}

export function usePlanSettings() {
  const { session } = useAuth();
  const uid = session?.user.id;
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['plan', uid],
    queryFn: () => fetchPlanSettings(db(), uid!),
    enabled: !!uid,
  });
  const save = useMutation({
    mutationFn: (s: PlanSettings) => savePlanSettings(db(), uid!, s),
    onMutate: (s) => qc.setQueryData(['plan', uid], s),
  });
  return { settings: q.data ?? { strategy: 'avalanche' as const, extra: 0 }, save: save.mutate };
}

/** Every change shows a toast with Undo for 5 seconds (§11.2). */
export function useDebtActions() {
  const { t } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const { session } = useAuth();
  const key = debtsKey(session?.user.id);
  const nav = useNavigate();
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const fail = (e?: unknown) => toast.show(t(errorKey(e)));

  return {
    /** `next` names the step after adding (default: see the plan). */
    async add(
      row: Omit<TablesInsert<'debts'>, 'user_id'>,
      next?: (id: string) => { label: string; onClick: () => void },
    ) {
      try {
        const created = await insertDebt(db(), row);
        await refresh();
        toast.show(t(row.type === 'card' ? 'ok_card_added' : 'ok_debt_added'), {
          onUndo: () => void deleteDebt(db(), created.id).then(refresh),
          action: next?.(created.id) ?? {
            label: t('ok_view_plan'),
            onClick: () => nav('/debts/plan'),
          },
        });
        return true;
      } catch (e) {
        fail(e);
        return false;
      }
    },
    async edit(d: DebtRecord, patch: Partial<DebtRow>) {
      const before = d.row;
      try {
        await updateDebt(db(), d.id, patch);
        await refresh();
        toast.show(t('ok_debt_saved'), {
          onUndo: () => {
            const { id: _id, user_id: _u, created_at: _c, updated_at: _up, ...rest } = before;
            void updateDebt(db(), d.id, rest).then(refresh);
          },
        });
        return true;
      } catch (e) {
        fail(e);
        return false;
      }
    },
    /**
     * Instant: the screen shows the payment at once and the toast appears straight away;
     * the save runs in the background and is rolled back with a message if it fails.
     */
    async pay(d: DebtRecord, amount: number, date = toLocalISODate(startOfDay())) {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<DebtRecord[]>(key);
      const next = paidPreview(d, amount, date);
      if (prev)
        qc.setQueryData(
          key,
          prev.map((x) => (x.id === d.id ? next : x)),
        );
      const saving = recordPayment(db(), d, amount, date);
      const paidMsg = next.row.closed
        ? t('toast_closed')
        : t('ok_paid', { name: d.name, x: formatMoney(next.balance) });
      toast.show(paidMsg, {
        onUndo: () =>
          void saving
            .then(({ undo }) => undoPayment(db(), undo))
            .catch(() => undefined)
            .then(refresh),
      });
      try {
        await saving;
        void refresh();
        return true;
      } catch (e) {
        if (prev) qc.setQueryData(key, prev);
        fail(e);
        return false;
      }
    },
    markPaid(d: DebtRecord) {
      return this.pay(d, amountDue(d));
    },
    async setClosed(d: DebtRecord, closed: boolean) {
      try {
        await setClosed(db(), d.id, closed);
        await refresh();
        toast.show(t(closed ? 'toast_closed' : 'toast_saved'), {
          onUndo: () => void setClosed(db(), d.id, !closed).then(refresh),
        });
      } catch (e) {
        fail(e);
      }
    },
    async remove(d: DebtRecord) {
      try {
        await deleteDebt(db(), d.id);
        await refresh();
        toast.show(t('toast_deleted'), { onUndo: () => void restoreDebt(db(), d).then(refresh) });
      } catch (e) {
        fail(e);
      }
    },
  };
}
