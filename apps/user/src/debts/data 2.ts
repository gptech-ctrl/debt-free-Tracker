import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toLocalISODate, amountDue, startOfDay } from '@dft/core';
import {
  deleteDebt,
  fetchDebts,
  fetchPlanSettings,
  insertDebt,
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

const db = () => {
  if (!supabase) throw new Error('Supabase not configured');
  return supabase;
};

export const debtsKey = (uid: string | undefined) => ['debts', uid] as const;

export function useDebts() {
  const { session } = useAuth();
  const uid = session?.user.id;
  return useQuery({ queryKey: debtsKey(uid), queryFn: () => fetchDebts(db()), enabled: !!uid });
}

export function usePlanSettings() {
  const { session } = useAuth();
  const uid = session?.user.id;
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['plan', uid],
    queryFn: () => fetchPlanSettings(db()),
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
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const fail = () => toast.show(t('err_generic'));

  return {
    async add(row: Omit<TablesInsert<'debts'>, 'user_id'>) {
      try {
        const created = await insertDebt(db(), row);
        await refresh();
        toast.show(t('toast_saved'), {
          onUndo: () => void deleteDebt(db(), created.id).then(refresh),
        });
        return true;
      } catch {
        fail();
        return false;
      }
    },
    async edit(d: DebtRecord, patch: Partial<DebtRow>) {
      const before = d.row;
      try {
        await updateDebt(db(), d.id, patch);
        await refresh();
        toast.show(t('toast_saved'), {
          onUndo: () => {
            const { id: _id, user_id: _u, created_at: _c, updated_at: _up, ...rest } = before;
            void updateDebt(db(), d.id, rest).then(refresh);
          },
        });
        return true;
      } catch {
        fail();
        return false;
      }
    },
    async pay(d: DebtRecord, amount: number, date = toLocalISODate(startOfDay())) {
      try {
        const { result, undo } = await recordPayment(db(), d, amount, date);
        await refresh();
        toast.show(t(result.closed ? 'toast_closed' : 'toast_paid'), {
          onUndo: () => void undoPayment(db(), undo).then(refresh),
        });
        return true;
      } catch {
        fail();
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
      } catch {
        fail();
      }
    },
    async remove(d: DebtRecord) {
      try {
        await deleteDebt(db(), d.id);
        await refresh();
        toast.show(t('toast_deleted'), { onUndo: () => void restoreDebt(db(), d).then(refresh) });
      } catch {
        fail();
      }
    },
  };
}
