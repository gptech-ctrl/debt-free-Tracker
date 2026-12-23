import { useQuery } from '@tanstack/react-query';
import {
  PRESETS,
  cleanFunds,
  cleanSalaryDay,
  billSpends,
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
  fetchHabits,
  fetchSpends,
  type BudgetChange,
  type Habits,
  type SpendInput,
} from '@dft/api';
import { useToast } from '@dft/ui';
import { useBills } from '../bills/data';
import { supabase } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../auth/AuthProvider';
import { useDebts } from '../debts/data';
import { useSavingsSettings } from '../savings/data';
import { errorKey } from '../lib/errors';
import { newId } from '../sync/ids';
import { useOverlaid } from '../sync/overlay';
import '../sync/overlays/settings'; // how waiting Money Date changes show
import { useOverlaidSpends } from '../sync/overlays/spends';
import { useSync } from '../sync/SyncProvider';
import { useCategoryName } from './categories';

const db = () => {
  if (!supabase) throw new Error('Supabase not configured');
  return supabase;
};

/** Cycles of history kept on screen (this one and five before). */
export const HISTORY_CYCLES = 6;

/** Budget numbers the spending screens need, with funds and salary day cleaned. */
export function useSpendBudget() {
  const { data } = useSavingsSettings();
  const { profile, session } = useAuth();
  const sync = useSync();
  const { t } = useI18n();
  const toast = useToast();
  if (!data) return null;
  const b = data.budget;
  const income = b.income || Math.round((profile?.annualIncome ?? 0) / 12);
  const split = presetSplit(b.preset, b.custom);
  /** Kept on this phone and sent in the background: the server's budget with only this change. */
  const change = (c: BudgetChange, title: string) =>
    void sync
      .enqueue(
        'budget.save',
        { userId: session!.user.id, ...c },
        { rows: [session!.user.id], label: { area: 'spend', title } },
      )
      .catch((e: unknown) => toast.show(t(errorKey(e))));
  /** Set the salary day. */
  const saveBudget = (set: NonNullable<BudgetChange['set']>) => change({ set }, t('sp_salary_h'));
  /** Add or change one fund (by its id); null removes it. Other funds are left as they are. */
  const saveFund = (id: string, value: Fund | null, name: string) =>
    change({ fund: { id, value } }, name);
  return {
    income,
    split: split ?? PRESETS.jars,
    preset: b.preset,
    salaryDay: b.salary_day == null ? null : cleanSalaryDay(b.salary_day),
    funds: cleanFunds(b.funds),
    saveBudget,
    saveFund,
  };
}

export function useSpends(salaryDay: number | null, cycles = HISTORY_CYCLES, on = true) {
  const uid = useAuth().session?.user.id;
  const from = toLocalISODate(cycleBack(startOfDay(), salaryDay, cycles - 1).start);
  const q = useQuery({
    queryKey: ['spends', uid, from],
    queryFn: () => fetchSpends(db(), uid!, from),
    enabled: on && !!uid,
  });
  // With the changes still waiting on this phone shown over it.
  return { ...q, data: useOverlaidSpends(q.data, { from }) };
}

/** Safe to spend today, or null while loading or when no income is set. Counts waiting spends too. */
export function useSafeToSpend(): (SafeToSpend & { funds: Fund[]; spends: Spend[] }) | null {
  const b = useSpendBudget();
  const { data: debts = [] } = useDebts();
  const { data: spends } = useSpends(b?.salaryDay ?? null);
  const { data: bills = [] } = useBills(null);
  if (!b || !spends || !(b.income > 0)) return null;
  // Unpaid since last salary month; older ones are left out, so a wrong first date can't zero it.
  const last = cycleBack(startOfDay(), b.salaryDay, 1);
  const now = cycleBack(startOfDay(), b.salaryDay, 0);
  const billsDue = billSpends(bills, last.start, now.end, spends).reduce((a, x) => a + x.amount, 0);
  return {
    ...safeToSpend({
      income: b.income,
      split: b.split,
      salaryDay: b.salaryDay,
      expenses: spends,
      debts,
      funds: b.funds,
      billsDue,
      today: startOfDay(),
    }),
    funds: b.funds,
    spends,
  };
}

export function useSpendActions() {
  const { t } = useI18n();
  const toast = useToast();
  const sync = useSync();
  const catName = useCategoryName(useSpendBudget()?.funds ?? []);
  const label = (s: SpendInput) => ({
    area: 'spend' as const,
    title: s.note?.trim() || catName(s.category),
    amount: s.amount,
  });
  // A tab or event made offline goes first; if it can't sync, the spend waits on it.
  const needs = (s: SpendInput) => [s.tabId, s.eventId].filter((x): x is string => !!x);
  /** Kept on this phone and sent in the background; false only if the phone couldn't keep it. */
  const keep = async (f: () => Promise<unknown>): Promise<boolean> => {
    try {
      await f();
      return true;
    } catch (e) {
      toast.show(t(errorKey(e)));
      return false;
    }
  };
  return {
    /** Save a spend. It shows at once and syncs in the background. */
    add: (input: SpendInput) =>
      keep(() => {
        const spend = { ...input, id: input.id ?? newId() };
        return sync.enqueue(
          'spend.add',
          { spend },
          { rows: [spend.id], needs: needs(spend), label: label(spend) },
        );
      }),
    /** Change a spend. It shows at once and syncs in the background. */
    update: (id: string, input: SpendInput) =>
      keep(() =>
        sync.enqueue(
          'spend.update',
          { id, spend: input },
          { rows: [id], needs: needs(input), label: label(input) },
        ),
      ),
    async remove(s: Spend) {
      const op = await sync
        .enqueue('spend.delete', { id: s.id }, { rows: [s.id], label: label(s) })
        .catch((e: unknown) => void toast.show(t(errorKey(e))));
      if (!op) return;
      toast.show(t('sp_deleted'), {
        action: {
          label: t('undo'),
          // Not sent yet: take it back. Otherwise put the spend back.
          onClick: () =>
            void (
              sync.cancel(op.id) ||
              keep(() =>
                sync.enqueue('spend.undoDelete', { spend: s }, { rows: [s.id], label: label(s) }),
              )
            ),
        },
      });
    },
  };
}

export function useHabits() {
  const uid = useAuth().session?.user.id;
  const { t } = useI18n();
  const toast = useToast();
  const sync = useSync();
  const q = useQuery({
    queryKey: ['habits', uid],
    queryFn: () => fetchHabits(db(), uid!),
    enabled: !!uid,
  });
  const data = useOverlaid('habits', q.data);
  /** Shows at once and syncs in the background. */
  const save = async (h: Habits) => {
    await sync
      .enqueue(
        'habits.save',
        { userId: uid!, habits: h },
        { rows: [uid!], label: { area: 'settings', title: t('md_h') } },
      )
      .catch((e: unknown) => toast.show(t(errorKey(e))));
  };
  return { data, save, query: { ...q, data } };
}
