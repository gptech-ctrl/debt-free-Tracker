import { useQuery, useQueryClient } from '@tanstack/react-query';
import { startOfDay, toLocalISODate } from '@dft/core';
import {
  deleteGoal,
  deleteInvestment,
  fetchGoals,
  fetchInvestments,
  fetchSavingsSettings,
  insertGoal,
  insertInvestment,
  markInvestmentPaid,
  restoreGoal,
  restoreInvestment,
  saveSavingsSettings,
  setInvestmentStopped,
  unmarkInvestmentPaid,
  updateGoal,
  updateInvestment,
  type GoalRecord,
  type InvestmentRecord,
  type SavingsSettings,
} from '@dft/api';
import type { Key } from '@dft/i18n';
import { useToast } from '@dft/ui';
import { supabase } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../auth/AuthProvider';
import { errorKey } from '../lib/errors';

const db = () => {
  if (!supabase) throw new Error('Supabase not configured');
  return supabase;
};

export function useInvestments() {
  const uid = useAuth().session?.user.id;
  return useQuery({
    queryKey: ['investments', uid],
    queryFn: () => fetchInvestments(db(), uid!),
    enabled: !!uid,
  });
}

export function useGoals() {
  const uid = useAuth().session?.user.id;
  return useQuery({
    queryKey: ['goals', uid],
    queryFn: () => fetchGoals(db(), uid!),
    enabled: !!uid,
  });
}

/** Mark a tracked investment due paid, with Undo (§11.6). */
export function useMarkInvestmentPaid() {
  const { t } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const uid = useAuth().session?.user.id;
  const refresh = () => qc.invalidateQueries({ queryKey: ['investments', uid] });
  return async (x: InvestmentRecord, dueKey: string) => {
    try {
      const id = await markInvestmentPaid(
        db(),
        x.id,
        dueKey,
        x.amount,
        toLocalISODate(startOfDay()),
      );
      await refresh();
      toast.show(t('toast_paid'), {
        onUndo: () => void unmarkInvestmentPaid(db(), id).then(refresh),
      });
    } catch (e) {
      toast.show(t(errorKey(e)));
    }
  };
}

// ---------------------------------------------------------------- mutations with Undo (§11.2)
export function useSavingsActions() {
  const { t } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const uid = useAuth().session?.user.id;
  const refresh = (k: 'investments' | 'goals') => qc.invalidateQueries({ queryKey: [k, uid] });
  const run = async (
    k: 'investments' | 'goals',
    fn: () => Promise<unknown>,
    msg: Key,
    undo?: () => Promise<unknown>,
  ) => {
    try {
      await fn();
      await refresh(k);
      toast.show(t(msg), undo ? { onUndo: () => void undo().then(() => refresh(k)) } : undefined);
      return true;
    } catch (e) {
      toast.show(t(errorKey(e)));
      return false;
    }
  };
  const today = () => toLocalISODate(startOfDay());
  const strip = <R extends { id: string; user_id: string; created_at: string; updated_at: string }>(
    r: R,
  ) => {
    const { id: _i, user_id: _u, created_at: _c, updated_at: _p, ...rest } = r;
    return rest;
  };
  return {
    addInvestment: (row: Parameters<typeof insertInvestment>[1]) => {
      let id = '';
      return run(
        'investments',
        async () => (id = (await insertInvestment(db(), row)).id),
        'ok_inv_added',
        () => deleteInvestment(db(), id),
      );
    },
    editInvestment: (x: InvestmentRecord, row: Partial<InvestmentRecord['row']>) =>
      run(
        'investments',
        () => updateInvestment(db(), x.id, row),
        'toast_saved',
        () => updateInvestment(db(), x.id, strip(x.row)),
      ),
    removeInvestment: (x: InvestmentRecord) =>
      run(
        'investments',
        () => deleteInvestment(db(), x.id),
        'toast_deleted',
        () => restoreInvestment(db(), x),
      ),
    stopInvestment: (x: InvestmentRecord, stop: boolean) =>
      run(
        'investments',
        () => setInvestmentStopped(db(), x.id, stop, today()),
        'toast_saved',
        () => setInvestmentStopped(db(), x.id, !stop, today()),
      ),
    addGoal: (row: Parameters<typeof insertGoal>[1]) => {
      let id = '';
      return run(
        'goals',
        async () => (id = (await insertGoal(db(), row)).id),
        'ok_goal_added',
        () => deleteGoal(db(), id),
      );
    },
    editGoal: (g: GoalRecord, row: Partial<GoalRecord['row']>) =>
      run(
        'goals',
        () => updateGoal(db(), g.id, row),
        'toast_saved',
        () => updateGoal(db(), g.id, strip(g.row)),
      ),
    removeGoal: (g: GoalRecord) =>
      run(
        'goals',
        () => deleteGoal(db(), g.id),
        'toast_deleted',
        () => restoreGoal(db(), g),
      ),
    setGoalDone: (g: GoalRecord, done: boolean) =>
      run(
        'goals',
        () => updateGoal(db(), g.id, { achieved: done }),
        'toast_saved',
        () => updateGoal(db(), g.id, { achieved: !done }),
      ),
  };
}

/** Budget, retirement and NPV inputs, saved to user_settings (debounced by callers). */
export function useSavingsSettings() {
  const uid = useAuth().session?.user.id;
  const qc = useQueryClient();
  const { t } = useI18n();
  const toast = useToast();
  const key = ['savings-settings', uid];
  const q = useQuery({
    queryKey: key,
    queryFn: () => fetchSavingsSettings(db(), uid!),
    enabled: !!uid,
  });
  const save = (patch: Partial<Omit<SavingsSettings, 'lastTab'>> & { lastTab?: string }) => {
    const prev = qc.getQueryData<SavingsSettings>(key);
    if (prev) qc.setQueryData(key, { ...prev, ...patch });
    const { lastTab, ...rest } = patch;
    void saveSavingsSettings(db(), uid!, {
      ...rest,
      ...(lastTab ? { last_savings_tab: lastTab } : {}),
    }).catch((e: unknown) => {
      // Put back what is really saved, and say why the change didn't stick.
      void qc.invalidateQueries({ queryKey: key });
      toast.show(t(errorKey(e)));
    });
  };
  return { data: q.data, save, query: q };
}
