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
  eventErrorKey,
  fetchHabits,
  fetchSpends,
  insertSpend,
  isNetworkError,
  saveHabits,
  undoDeleteSpend,
  updateSpend,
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
import { tabErrorKey } from './tabsData';
import { newSpendId, outbox, useOutbox, type Queued } from '../lib/outbox';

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
    queryFn: () => fetchSpends(db(), uid!, from),
    enabled: !!uid,
  });
}

/** A spend on screen: from the server, or still waiting on this phone to be sent. */
export type ShownSpend = Spend & { queued?: Queued };

/** Safe to spend today, or null while loading or when no income is set. Counts queued spends too. */
export function useSafeToSpend(): (SafeToSpend & { funds: Fund[]; spends: ShownSpend[] }) | null {
  const b = useSpendBudget();
  const { data: debts = [] } = useDebts();
  const { data: sent } = useSpends(b?.salaryDay ?? null);
  const queued = useOutbox(useAuth().session?.user.id);
  if (!b || !sent || !(b.income > 0)) return null;
  // A queued spend that already reached the server (answer lost) is shown once.
  const have = new Set(sent.map((x) => x.id));
  const spends: ShownSpend[] = [
    ...queued.filter((q) => !have.has(q.id)).map((q) => ({ ...q, queued: q })),
    ...sent,
  ];
  return {
    ...safeToSpend({
      income: b.income,
      split: b.split,
      salaryDay: b.salaryDay,
      // One the server turned down isn't spent: shown in the list, left out of the totals.
      expenses: spends.filter((x) => !x.queued?.failed),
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
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['spends', uid] }),
      qc.invalidateQueries({ queryKey: ['tabs', uid] }),
      qc.invalidateQueries({ queryKey: ['events', uid] }),
    ]);
  return {
    /**
     * Save a spend. Offline (or when the connection drops mid-send) it is kept on this phone and
     * sent later: 'queued'. A refusal from the server shows why: false.
     */
    async add(input: SpendInput): Promise<boolean | 'queued'> {
      const s = { ...input, id: input.id ?? newSpendId() };
      const keep = () => {
        if (!uid) return false;
        outbox.add(uid, s);
        return 'queued' as const;
      };
      if (typeof navigator !== 'undefined' && !navigator.onLine) return keep();
      try {
        await insertSpend(db(), s);
        await refresh();
        return true;
      } catch (e) {
        if (isNetworkError(e)) return keep();
        toast.show(t(eventErrorKey(e) ?? tabErrorKey(e)));
        return false;
      }
    },
    /** Change a saved spend. Needs the internet: offline it says so and answers false. */
    async update(id: string, input: SpendInput): Promise<boolean> {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        toast.show(t('off_blocked'));
        return false;
      }
      try {
        await updateSpend(db(), id, input);
        await refresh();
        return true;
      } catch (e) {
        toast.show(t(eventErrorKey(e) ?? tabErrorKey(e)));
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
              void undoDeleteSpend(db(), s).then(refresh, (e: unknown) =>
                toast.show(t(errorKey(e))),
              ),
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
  const q = useQuery({ queryKey: key, queryFn: () => fetchHabits(db(), uid!), enabled: !!uid });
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
  return { data: q.data, save, query: q };
}
