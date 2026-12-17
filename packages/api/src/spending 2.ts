/** Spending log (expenses) and habits (Money Date ticks). */
import { cleanMoneyDates, type MoneyDates, type Spend } from '@dft/core';
import type { DftClient } from './client';
import type { TablesInsert } from './database.types';
import { spendFromRow } from './mappers';

const must = <T>(r: { data: T; error: unknown }): T => {
  if (r.error) throw r.error;
  return r.data;
};

/** Expenses on or after `from` (YYYY-MM-DD), newest first. */
export async function fetchSpends(client: DftClient, from: string): Promise<Spend[]> {
  const rows =
    must(
      await client
        .from('expenses')
        .select('*')
        .gte('spent_on', from)
        .order('spent_on', { ascending: false })
        .order('created_at', { ascending: false }),
    ) ?? [];
  return rows.map(spendFromRow);
}

export type SpendInput = Pick<Spend, 'amount' | 'jar' | 'category' | 'spentOn'> & {
  note?: string | null;
};

const toRow = (s: SpendInput): Omit<TablesInsert<'expenses'>, 'user_id'> => ({
  amount: Math.round(s.amount * 100) / 100,
  jar: s.jar,
  category: s.category,
  note: s.note?.trim() ? s.note.trim().slice(0, 120) : null,
  spent_on: s.spentOn,
});

export async function insertSpend(client: DftClient, s: SpendInput): Promise<Spend> {
  const row = must(await client.from('expenses').insert(toRow(s)).select('*').single());
  if (!row) throw new Error('Expense not saved');
  return spendFromRow(row);
}

export async function updateSpend(client: DftClient, id: string, s: SpendInput): Promise<void> {
  must(await client.from('expenses').update(toRow(s)).eq('id', id));
}

export async function deleteSpend(client: DftClient, id: string): Promise<void> {
  must(await client.from('expenses').delete().eq('id', id));
}

export interface Habits {
  money_dates: MoneyDates;
}

export async function fetchHabits(client: DftClient): Promise<Habits> {
  const r = must(await client.from('user_settings').select('habits').maybeSingle());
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
