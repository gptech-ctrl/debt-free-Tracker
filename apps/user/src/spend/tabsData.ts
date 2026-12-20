import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addTabPayment,
  deleteTab,
  deleteTabPayment,
  fetchTabs,
  insertSpend,
  saveTab,
  setTabClosed,
  type SpendInput,
  type TabDraft,
  type TabPaymentDraft,
  type TabRecord,
} from '@dft/api';
import { formatDayMonth, parseLocalISODate } from '@dft/core';
import { useToast } from '@dft/ui';
import { supabase } from '../lib/supabase';
import type { Key } from '@dft/i18n';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../auth/AuthProvider';
import { errorKey } from '../lib/errors';
import { newSpendId } from '../lib/outbox';

const db = () => {
  if (!supabase) throw new Error('Supabase not configured');
  return supabase;
};

export const tabsKey = (uid: string | undefined) => ['tabs', uid] as const;

/** Why a tab change was refused, in words: the server's hint first, else the usual reasons. */
export function tabErrorKey(e: unknown): Key {
  const hint = (e as { hint?: string } | null)?.hint;
  if (hint === 'tab_limit') return 'tab_limit';
  if (hint === 'tab_closed') return 'tab_closed_err';
  return errorKey(e);
}

/** My shop tabs, open first; each with its purchases, payments and bought / paid / due. */
export function useTabs() {
  const uid = useAuth().session?.user.id;
  return useQuery({
    queryKey: tabsKey(uid),
    queryFn: () => fetchTabs(db(), uid!),
    enabled: !!uid,
  });
}

/** Open tabs, for "Paid from" on a new spend. */
export function useOpenTabs(): TabRecord[] {
  const { data } = useTabs();
  return (data ?? []).filter((t) => !t.closed);
}

export function useTabActions() {
  const { t } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const uid = useAuth().session?.user.id;
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: tabsKey(uid) }),
      qc.invalidateQueries({ queryKey: ['spends', uid] }),
    ]);
  /** Runs a change; on a refusal says why and answers false. */
  const run = async <T>(fn: () => Promise<T>): Promise<T | false> => {
    try {
      const out = await fn();
      await refresh();
      return out;
    } catch (e) {
      toast.show(t(tabErrorKey(e)));
      return false;
    }
  };
  return {
    /** Opens a tab, with its first purchase as a spend when one is given. Answers the tab id. */
    open: (d: TabDraft, first: Omit<SpendInput, 'tabId' | 'paidWith'> | null) =>
      run(async () => {
        const id = await saveTab(db(), d);
        if (first)
          await insertSpend(db(), { ...first, id: newSpendId(), tabId: id, paidWith: null });
        return id;
      }),
    edit: (id: string, d: TabDraft) => run(() => saveTab(db(), d, id)),
    pay: (d: TabPaymentDraft) => run(() => addTabPayment(db(), d)),
    removePayment: (id: string) => run(() => deleteTabPayment(db(), id)),
    setClosed: (id: string, closed: boolean) => run(() => setTabClosed(db(), id, closed)),
    remove: (id: string) => run(() => deleteTab(db(), id)),
  };
}

/** "Home painting · since 28 Nov · clear by 15 Jan" */
export function useTabLine() {
  const { t, lang } = useI18n();
  const day = (s: string) => formatDayMonth(parseLocalISODate(s), lang);
  return (x: TabRecord) =>
    [
      x.purpose,
      t('tab_since', { d: day(x.openedOn) }),
      x.clearBy ? t('tab_clear_by_d', { d: day(x.clearBy) }) : null,
    ]
      .filter(Boolean)
      .join(' · ');
}
