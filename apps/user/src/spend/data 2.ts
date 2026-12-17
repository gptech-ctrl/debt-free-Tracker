import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  PRESETS,
  cleanFunds,
  cleanSalaryDay,
  cycleBack,
  presetSplit,
  safeToSpend,
  startOfDay,
  toLocalISODate,
  type Fund,
  type SafeToSpend,
  type Spend,
} from '@dft/core';
import {
  deleteSpend,
  fetchHabits,
  fetchSpends,
  insertSpend,
  saveHabits,
  type BudgetSettings,
  type Habits,
  type SpendInput,
} from '@dft/api';
import { useToast } from '@dft/ui';
import { supabase } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../auth/AuthProvider';
import { useDebts } from '../debts/data';
import { useSavingsSettings } from '../savings/data';
import { errorKey } from '../lib/errors';

const db = () => {
  if (!supabase) throw new Error('Supabase not configured');
  return supabase;
};

/** Cycles of history kept on screen (this one and five before). */
export const HISTORY_CYCLES = 6;

/** Budget numbers the spending screens need, with funds and salary day cleaned. */
export function useSpendBudget() {
  const { data, save } = useSavingsSettings();
  const { profile } = useAuth();
  if (!data) return null;
  const b = data.budget;
  const income = b.income || Math.round((profile?.annualIncome ?? 0) / 12);
  const split = presetSplit(b.preset, b.custom);
  const saveBudget = (patch: Partial<BudgetSettings>) =>
    save({ budget: { ...b, income: b.income, ...patch } });
  return {
    income,
    split: split ?? PRESETS.jars,
    preset: b.preset,
    salaryDay: b.salary_day == null ? null : cleanSalaryDay(b.salary_day),
    funds: cleanFunds(b.funds),
    saveBudget,
  };
}

export function useSpends(salaryDay: number | null) {
  const uid = useAuth().session?.user.id;
  const from = toLocalISODate(cycleBack(startOfDay(), salaryDay, HISTORY_CYCLES - 1).start);
  return useQuery({
    queryKey: ['spends', uid, from],
    queryFn: () => fetchSpends(db(), from),
    enabled: !!uid,
  });
}

/** Safe to spend today, or null while loading or when no income is set. */
export function useSafeToSpend(): (SafeToSpend & { funds: Fund[]; spends: Spend[] }) | null {
  const b = useSpendBudget();
  const { data: debts = [] } = useDebts();
  const { data: spends } = useSpends(b?.salaryDay ?? null);
  if (!b || !spends || !(b.income > 0)) return null;
  return {
    ...safeToSpend({
      income: b.income,
      split: b.split,
      salaryDay: b.salaryDay,
      expenses: spends,
      debts,
      funds: b.funds,
      today: startOfDay(),
    }),
    funds: b.funds,
    spends,
  };
}

export function useSpendActions() {
  const { t } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const uid = useAuth().session?.user.id;
  const refresh = () => qc.invalidateQueries({ queryKey: ['spends', uid] });
  return {
    async add(s: SpendInput): Promise<boolean> {
      try {
        await insertSpend(db(), s);
        await refresh();
        return true;
      } catch (e) {
        toast.show(t(errorKey(e)));
        return false;
      }
    },
    async remove(s: Spend) {
      try {
        await deleteSpend(db(), s.id);
        await refresh();
        toast.show(t('sp_deleted'), {
          action: {
            label: t('undo'),
            onClick: () =>
              void insertSpend(db(), s).then(refresh, (e: unknown) => toast.show(t(errorKey(e)))),
          },
        });
      } catch (e) {
        toast.show(t(errorKey(e)));
      }
    },
  };
}

export function useHabits() {
  const uid = useAuth().session?.user.id;
  const qc = useQueryClient();
  const { t } = useI18n();
  const toast = useToast();
  const key = ['habits', uid];
  const q = useQuery({ queryKey: key, queryFn: () => fetchHabits(db()), enabled: !!uid });
  const save = async (h: Habits) => {
    const prev = qc.getQueryData<Habits>(key);
    qc.setQueryData(key, h);
    try {
      await saveHabits(db(), uid!, h);
    } catch (e) {
      qc.setQueryData(key, prev);
      toast.show(t(errorKey(e)));
    }
  };
  return { data: q.data, save };
}
