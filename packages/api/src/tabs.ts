/** Shop credit tabs (v2 §3): tabs, payments to the shop; purchases are spends with tab_id. */
import { tabSummary, type Tab, type TabSummary } from '@dft/core';
import type { DftClient } from './client';
import type { Tables } from './database.types';

export type TabRow = Tables<'credit_tabs'>;
export type TabPaymentRow = Tables<'tab_payments'>;
export interface TabPurchaseRow {
  id: string;
  amount: number;
  spent_on: string;
  note: string | null;
  tab_id: string | null;
}
export interface TabRecord extends Tab {
  row: TabRow;
  payments: TabPaymentRow[];
  summary: TabSummary;
}

const must = <T>(r: { data: T; error: unknown }): T => {
  if (r.error) throw r.error;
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
    return {
      id: t.id,
      shop: t.shop,
      purpose: t.purpose,
      clearBy: t.clear_by,
      openedOn: t.opened_on,
      closed: t.closed_at != null,
      row: t,
      payments: pays,
      summary: tabSummary(
        purchases
          .filter((p) => p.tab_id === t.id)
          .map((p) => ({ id: p.id, spentOn: p.spent_on, amount: Number(p.amount), note: p.note })),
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
    client
      .from('expenses')
      .select('id,amount,spent_on,note,tab_id')
      .eq('user_id', userId)
      .not('tab_id', 'is', null),
    client.from('tab_payments').select('*').eq('user_id', userId).order('paid_on'),
  ]);
  const out = tabsFromRows(must(t) ?? [], (must(e) ?? []) as TabPurchaseRow[], must(p) ?? []);
  return out.sort((a, b) => Number(a.closed) - Number(b.closed));
}

export interface TabDraft {
  shop: string;
  purpose: string;
  clearBy: string | null;
}
export async function saveTab(client: DftClient, d: TabDraft, id?: string): Promise<string> {
  const row = {
    shop: d.shop.trim().slice(0, 60),
    purpose: d.purpose.trim() ? d.purpose.trim().slice(0, 80) : null,
    clear_by: d.clearBy || null,
  };
  if (id) {
    must(await client.from('credit_tabs').update(row).eq('id', id));
    return id;
  }
  const r = must(await client.from('credit_tabs').insert(row).select('id').single());
  return (r as { id: string }).id;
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
export async function addTabPayment(client: DftClient, d: TabPaymentDraft) {
  must(
    await client.from('tab_payments').insert({
      tab_id: d.tabId,
      amount: money(d.amount),
      paid_on: d.date,
      mode: d.mode,
      note: d.note.trim() ? d.note.trim().slice(0, 120) : null,
    }),
  );
}
export async function deleteTabPayment(client: DftClient, id: string) {
  must(await client.from('tab_payments').delete().eq('id', id));
}
