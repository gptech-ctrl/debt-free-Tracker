import { useQuery } from '@tanstack/react-query';
import {
  fetchTabs,
  type OpPayloads,
  type SpendInput,
  type TabDraft,
  type TabPaymentDraft,
  type TabRecord,
} from '@dft/api';
import {
  MAX_OPEN_TABS,
  formatDayMonth,
  fundCategory,
  parseLocalISODate,
  type Fund,
  type Jar,
} from '@dft/core';
import { useToast } from '@dft/ui';
import { supabase } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../auth/AuthProvider';
import { errorKey } from '../lib/errors';
import { newId } from '../sync/ids';
import { useOverlaid } from '../sync/overlay';
import '../sync/overlays/tabs';
import { useSync } from '../sync/SyncProvider';
import { useSpendActions, useSpendBudget } from './data';

const db = () => {
  if (!supabase) throw new Error('Supabase not configured');
  return supabase;
};

export const tabsKey = (uid: string | undefined) => ['tabs', uid] as const;

/** My shop tabs, open first; each with its purchases, payments and bought / paid / due. */
export function useTabs() {
  const uid = useAuth().session?.user.id;
  const q = useQuery({
    queryKey: tabsKey(uid),
    queryFn: () => fetchTabs(db(), uid!),
    enabled: !!uid,
  });
  // With the changes still waiting on this phone shown over it.
  return { ...q, data: useOverlaid('tabs', q.data) };
}

/** Open tabs, for "Paid from" on a new spend. */
export function useOpenTabs(): TabRecord[] {
  const { data } = useTabs();
  return (data ?? []).filter((t) => !t.closed);
}

/** The first purchase as Edit tab leaves it; `under` is a chip value, null = chip not changed. */
export interface FirstPurchaseEdit {
  amount: number;
  spentOn: string;
  under: string | null;
}

/** A "Count it under" chip ('needs' | 'wants' | 'fund:<id>') as a spend's jar and category. */
export function underJar(under: string, funds: readonly Fund[]): { jar: Jar; category: string } {
  const fund = funds.find((f) => fundCategory(f.id) === under);
  return fund
    ? { jar: fund.jar, category: fundCategory(fund.id) }
    : { jar: under === 'wants' ? 'wants' : 'needs', category: 'other' };
}

export function useTabActions() {
  const { t } = useI18n();
  const toast = useToast();
  const sync = useSync();
  const spends = useSpendActions();
  const tabs = useTabs().data ?? [];
  const funds = useSpendBudget()?.funds ?? [];
  const label = (id: string, amount?: number) => ({
    area: 'tab' as const,
    title: tabs.find((x) => x.id === id)?.shop ?? '',
    amount,
  });
  /** Kept on this phone and sent in the background; false only if the phone couldn't keep it. */
  const keep = async <T>(out: T, f: () => Promise<unknown>): Promise<T | false> => {
    try {
      await f();
      return out;
    } catch (e) {
      toast.show(t(errorKey(e)));
      return false;
    }
  };
  /** A change to tab `id`; waits on the tab if it was opened offline. */
  const change = <K extends 'tab.save' | 'tab.setClosed' | 'tab.delete'>(
    kind: K,
    payload: OpPayloads[K],
    id: string,
  ) => keep(true, () => sync.enqueue(kind, payload, { rows: [id], needs: [id], label: label(id) }));
  return {
    /** Opens a tab, with its first purchase as a spend when one is given. Answers the tab id. */
    open: async (d: TabDraft, first: Omit<SpendInput, 'tabId' | 'paidWith'> | null) => {
      if (tabs.filter((x) => !x.closed).length >= MAX_OPEN_TABS) {
        toast.show(t('tab_limit'));
        return false;
      }
      const id = newId();
      const ok = await keep(id, () =>
        sync.enqueue(
          'tab.save',
          { id, isNew: true, draft: d },
          { rows: [id], creates: [id], label: { area: 'tab', title: d.shop.trim() } },
        ),
      );
      // The purchase waits on the tab (spend.add needs it).
      if (ok && first) await spends.add({ ...first, tabId: id, paidWith: null });
      return ok;
    },
    /**
     * Saves the tab, then its first purchase: that spend's amount and date (and jar/category only
     * when a chip was tapped; its note and event stay), or a new one when the tab has none.
     */
    edit: async (id: string, d: TabDraft, first: FirstPurchaseEdit | null) => {
      const ok = await change('tab.save', { id, isNew: false, draft: d }, id);
      if (!ok || !first) return ok;
      const had = tabs.find((x) => x.id === id)?.firstPurchase;
      if (!had)
        return spends.add({
          ...underJar(first.under ?? 'needs', funds),
          amount: first.amount,
          spentOn: first.spentOn,
          note: d.purpose.trim() || t('tab_first_note'),
          tabId: id,
          paidWith: null,
        });
      const moved = first.under != null ? underJar(first.under, funds) : had;
      if (
        had.amount === first.amount &&
        had.spentOn === first.spentOn &&
        had.jar === moved.jar &&
        had.category === moved.category
      )
        return ok;
      return spends.update(had.id, {
        amount: first.amount,
        spentOn: first.spentOn,
        jar: moved.jar,
        category: moved.category,
        note: had.note ?? null,
        eventId: had.eventId ?? null,
        tabId: id,
        paidWith: null,
      });
    },
    pay: (d: TabPaymentDraft) => {
      const id = newId();
      return keep(true, () =>
        sync.enqueue(
          'tabPayment.add',
          { id, draft: d },
          { rows: [id], needs: [d.tabId], label: label(d.tabId, d.amount) },
        ),
      );
    },
    /** Changes payment `id` (amount, date, mode, note); the tab's totals follow. */
    editPayment: (id: string, d: TabPaymentDraft) => {
      const { tabId, ...draft } = d;
      return keep(true, () =>
        sync.enqueue(
          'tabPayment.update',
          { id, draft },
          { rows: [id], needs: [tabId], label: label(tabId, d.amount) },
        ),
      );
    },
    removePayment: (id: string) => {
      const tab = tabs.find((x) => x.payments.some((p) => p.id === id));
      return keep(true, () =>
        sync.enqueue(
          'tabPayment.delete',
          { id },
          { rows: [id], needs: tab ? [tab.id] : [], label: label(tab?.id ?? '') },
        ),
      );
    },
    setClosed: (id: string, closed: boolean) => change('tab.setClosed', { id, closed }, id),
    remove: (id: string) => change('tab.delete', { id }, id),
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
