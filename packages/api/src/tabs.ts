/** Shop credit tabs (v2 §3): tabs, payments to the shop; purchases are spends with tab_id. */
import { tabSummary, type Spend, type Tab, type TabSummary } from '@dft/core';
import { isDuplicateId, withStatus, type DftClient } from './client';
import type { Tables } from './database.types';
import { spendFromRow } from './mappers';

export type TabRow = Tables<'credit_tabs'>;
export type TabPaymentRow = Tables<'tab_payments'>;
/** A purchase on a tab: a spend (expenses row) with tab_id. */
export type TabPurchaseRow = Tables<'expenses'>;
export interface TabRecord extends Tab {
  row: TabRow;
  payments: TabPaymentRow[];
  /** The purchases as stored (the offline overlay rebuilds tabs from them). */
  purchaseRows: TabPurchaseRow[];
  purchases: Spend[];
  /** The purchase made first (earliest created_at, ties by smaller id): the tab form's own. */
  firstPurchase: Spend | null;
  summary: TabSummary;
}

const firstMade = (rows: readonly TabPurchaseRow[]): TabPurchaseRow | undefined =>
  [...rows].sort((a, b) =>
    a.created_at === b.created_at ? (a.id < b.id ? -1 : 1) : a.created_at < b.created_at ? -1 : 1,
  )[0];

const must = <T>(r: { data: T; error: unknown; status?: number }): T => {
  if (r.error) throw withStatus(r);
  return r.data;
};
const money = (n: number) => Math.round(n * 100) / 100;

export function tabsFromRows(
  tabs: readonly TabRow[],
  purchases: readonly TabPurchaseRow[],
  payments: readonly TabPaymentRow[],
): TabRecord[] {
  return tabs.map((t) => {
    const pays = payments.filter((p) => p.tab_id === t.id);
    const mine = purchases.filter((p) => p.tab_id === t.id);
    const first = firstMade(mine);
    return {
      id: t.id,
      shop: t.shop,
      purpose: t.purpose,
      clearBy: t.clear_by,
      openedOn: t.opened_on,
      closed: t.closed_at != null,
      row: t,
      payments: pays,
      purchaseRows: mine,
      purchases: mine.map(spendFromRow),
      firstPurchase: first ? spendFromRow(first) : null,
      summary: tabSummary(
        mine.map((p) => ({
          id: p.id,
          spentOn: p.spent_on,
          amount: Number(p.amount),
          note: p.note,
        })),
        pays.map((p) => ({ id: p.id, paidOn: p.paid_on, amount: Number(p.amount), note: p.note })),
      ),
    };
  });
}

/** All my tabs (open first, newest first) with their purchases and payments. */
export async function fetchTabs(client: DftClient, userId: string): Promise<TabRecord[]> {
  const [t, e, p] = await Promise.all([
    client
      .from('credit_tabs')
      .select('*')
      .eq('user_id', userId)
      .order('opened_on', { ascending: false }),
    client.from('expenses').select('*').eq('user_id', userId).not('tab_id', 'is', null),
    client.from('tab_payments').select('*').eq('user_id', userId).order('paid_on'),
  ]);
  const out = tabsFromRows(must(t) ?? [], must(e) ?? [], must(p) ?? []);
  return out.sort((a, b) => Number(a.closed) - Number(b.closed));
}

export interface TabDraft {
  shop: string;
  purpose: string;
  clearBy: string | null;
}
/** A new tab (`isNew`) or an edit of tab `id`; a repeat of the new one lands once. */
export async function saveTab(
  client: DftClient,
  d: TabDraft,
  id: string,
  isNew: boolean,
  userId?: string,
): Promise<void> {
  const row = {
    shop: d.shop.trim().slice(0, 60),
    purpose: d.purpose.trim() ? d.purpose.trim().slice(0, 80) : null,
    clear_by: d.clearBy || null,
  };
  if (!isNew) return void must(await client.from('credit_tabs').update(row).eq('id', id));
  const r = await client
    .from('credit_tabs')
    .insert({ ...row, id, ...(userId ? { user_id: userId } : {}) });
  if (!isDuplicateId(r.error)) must(r);
}
export async function setTabClosed(client: DftClient, id: string, closed: boolean) {
  must(
    await client
      .from('credit_tabs')
      .update({ closed_at: closed ? new Date().toISOString() : null })
      .eq('id', id),
  );
}
export async function deleteTab(client: DftClient, id: string) {
  must(await client.from('credit_tabs').delete().eq('id', id));
}

export interface TabPaymentDraft {
  tabId: string;
  amount: number;
  date: string;
  mode: 'upi' | 'cash' | 'bank' | 'card' | null;
  note: string;
}
const tabPayRow = (d: Omit<TabPaymentDraft, 'tabId'>) => ({
  amount: money(d.amount),
  paid_on: d.date,
  mode: d.mode,
  note: d.note.trim() ? d.note.trim().slice(0, 120) : null,
});
export async function addTabPayment(
  client: DftClient,
  id: string,
  d: TabPaymentDraft,
  userId?: string,
) {
  const r = await client.from('tab_payments').insert({
    id,
    tab_id: d.tabId,
    ...tabPayRow(d),
    ...(userId ? { user_id: userId } : {}),
  });
  if (!isDuplicateId(r.error)) must(r);
}
export async function deleteTabPayment(client: DftClient, id: string) {
  must(await client.from('tab_payments').delete().eq('id', id));
}
/** Change a payment (no stored totals: a plain update, last write wins). */
export async function updateTabPayment(
  client: DftClient,
  id: string,
  d: Omit<TabPaymentDraft, 'tabId'>,
) {
  must(await client.from('tab_payments').update(tabPayRow(d)).eq('id', id));
}
