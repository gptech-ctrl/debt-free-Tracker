/** Spending log (expenses) and habits (Money Date ticks). */
import { cleanMoneyDates, type MoneyDates, type Spend } from '@dft/core';
import { isDuplicateId, withStatus, type DftClient } from './client';
import type { TablesInsert } from './database.types';
import { spendFromRow } from './mappers';

const must = <T>(r: { data: T; error: unknown; status?: number }): T => {
  if (r.error) throw withStatus(r);
  return r.data;
};

/** Expenses on or after `from` (YYYY-MM-DD), newest first. */
export async function fetchSpends(
  client: DftClient,
  userId: string,
  from: string,
): Promise<Spend[]> {
  // The server sends at most 1000 rows at a time.
  const rows = [];
  for (let at = 0; ; at += 1000) {
    const page =
      must(
        await client
          .from('expenses')
          .select('*')
          .eq('user_id', userId)
          .gte('spent_on', from)
          .order('spent_on', { ascending: false })
          .order('created_at', { ascending: false })
          .order('id')
          .range(at, at + 999),
      ) ?? [];
    rows.push(...page);
    if (page.length < 1000) break;
  }
  return rows.map(spendFromRow);
}

export type SpendInput = Pick<Spend, 'amount' | 'jar' | 'category' | 'spentOn'> & {
  /** Made on the device, so a spend queued offline can be sent twice without a duplicate. */
  id?: string;
  note?: string | null;
  /** Credit card it was paid with; null = savings / bank. */
  paidWith?: string | null;
  /** Shop tab it was bought on; a purchase is on a card or a tab, not both. */
  tabId?: string | null;
  /** Event (report label) it belongs to; null = none. */
  eventId?: string | null;
};

export const toRow = (s: SpendInput): Omit<TablesInsert<'expenses'>, 'user_id'> => ({
  ...(s.id ? { id: s.id } : {}),
  amount: Math.round(s.amount * 100) / 100,
  jar: s.jar,
  category: s.category,
  note: s.note?.trim() ? s.note.trim().slice(0, 120) : null,
  spent_on: s.spentOn,
  paid_with: s.tabId ? null : (s.paidWith ?? null),
  tab_id: s.tabId ?? null,
  event_id: s.eventId ?? null,
});

/** `userId`, when given, is sent too: row security then refuses it under any other account. */
export async function insertSpend(
  client: DftClient,
  s: SpendInput & { id: string },
  userId?: string,
): Promise<Spend> {
  const row0 = userId ? { ...toRow(s), user_id: userId } : toRow(s);
  const r = await client.from('expenses').insert(row0).select('*').single();
  // Already there: an earlier send of this same spend got through.
  if (isDuplicateId(r.error))
    return {
      id: s.id,
      amount: Math.round(s.amount * 100) / 100,
      jar: s.jar,
      category: s.category,
      note: s.note ?? null,
      spentOn: s.spentOn,
      paidWith: s.tabId ? null : (s.paidWith ?? null),
      tabId: s.tabId ?? null,
      eventId: s.eventId ?? null,
    };
  const row = must(r);
  if (!row) throw new Error('Expense not saved');
  return spendFromRow(row);
}

export async function updateSpend(client: DftClient, id: string, s: SpendInput): Promise<void> {
  must(await client.from('expenses').update(toRow(s)).eq('id', id));
}

export async function deleteSpend(client: DftClient, id: string): Promise<void> {
  must(await client.from('expenses').delete().eq('id', id));
}

/** Puts a deleted spend back as it was, even on an event or tab closed since. Safe to repeat. */
export async function undoDeleteSpend(client: DftClient, s: Spend): Promise<void> {
  must(await client.rpc('undo_delete_spend', { p_spend: { ...toRow(s), id: s.id } }));
}

export interface Habits {
  money_dates: MoneyDates;
}

export async function fetchHabits(client: DftClient, userId: string): Promise<Habits> {
  const r = must(
    await client.from('user_settings').select('habits').eq('user_id', userId).maybeSingle(),
  );
  const h = (r?.habits ?? {}) as Record<string, unknown>;
  return { money_dates: cleanMoneyDates(h.money_dates) };
}

export async function saveHabits(client: DftClient, userId: string, h: Habits): Promise<void> {
  must(
    await client
      .from('user_settings')
      .update({ habits: { money_dates: cleanMoneyDates(h.money_dates) } as never })
      .eq('user_id', userId),
  );
}
