/** Spend events (a label that groups spends into a report); a spend links with expenses.event_id. */
import type { EventKind, Spend, SpendEvent } from '@dft/core';
import type { DftClient } from './client';
import { spendFromRow } from './mappers';

export interface EventRecord extends SpendEvent {
  spent: number;
  count: number;
}
export interface EventDraft {
  name: string;
  kind: EventKind;
  startDate: string;
  endDate: string | null;
  budget: number | null;
  notes: string;
}

const must = <T>(r: { data: T; error: unknown }): T => {
  if (r.error) throw r.error;
  return r.data;
};
const money = (n: number) => Math.round(n * 100) / 100;

/** All my events (open first, newest start first) with what was spent on each and how many spends. */
export async function fetchEvents(client: DftClient, userId: string): Promise<EventRecord[]> {
  const [ev, ex] = await Promise.all([
    client
      .from('spend_events')
      .select('*')
      .eq('user_id', userId)
      .order('start_date', { ascending: false }),
    client
      .from('expenses')
      .select('event_id,amount')
      .eq('user_id', userId)
      .not('event_id', 'is', null),
  ]);
  const totals = new Map<string, { spent: number; count: number }>();
  for (const x of (must(ex) ?? []) as { event_id: string | null; amount: number }[]) {
    if (!x.event_id) continue;
    const t = totals.get(x.event_id) ?? { spent: 0, count: 0 };
    t.spent += Number(x.amount);
    t.count += 1;
    totals.set(x.event_id, t);
  }
  const out: EventRecord[] = (must(ev) ?? []).map((r) => {
    const t = totals.get(r.id);
    return {
      id: r.id,
      name: r.name,
      kind: r.kind as EventKind,
      startDate: r.start_date,
      endDate: r.end_date,
      budget: r.budget == null ? null : Number(r.budget),
      notes: r.notes,
      closed: r.closed_at != null,
      spent: money(t?.spent ?? 0),
      count: t?.count ?? 0,
    };
  });
  return out.sort((a, b) => Number(a.closed) - Number(b.closed));
}

/** Every spend in one event, any date, newest first. */
export async function fetchEventSpends(client: DftClient, eventId: string): Promise<Spend[]> {
  const rows =
    must(
      await client
        .from('expenses')
        .select('*')
        .eq('event_id', eventId)
        .order('spent_on', { ascending: false })
        .order('created_at', { ascending: false }),
    ) ?? [];
  return rows.map(spendFromRow);
}

export async function saveEvent(client: DftClient, d: EventDraft, id?: string): Promise<string> {
  const row = {
    name: d.name.trim(),
    kind: d.kind,
    start_date: d.startDate,
    end_date: d.endDate || null,
    budget: d.budget ?? null,
    notes: d.notes.trim() ? d.notes.trim() : null,
  };
  if (id) {
    must(await client.from('spend_events').update(row).eq('id', id));
    return id;
  }
  const r = must(await client.from('spend_events').insert(row).select('id').single());
  return (r as { id: string }).id;
}
export async function setEventClosed(client: DftClient, id: string, closed: boolean) {
  must(
    await client
      .from('spend_events')
      .update({ closed_at: closed ? new Date().toISOString() : null })
      .eq('id', id),
  );
}
export async function deleteEvent(client: DftClient, id: string) {
  must(await client.from('spend_events').delete().eq('id', id));
}

/** Why an event change was refused, from the server's hint; null = some other reason. */
export function eventErrorKey(e: unknown): 'evn_err_limit' | 'evn_err_closed' | null {
  const hint = (e as { hint?: string } | null)?.hint;
  if (hint === 'event_limit') return 'evn_err_limit';
  if (hint === 'event_closed') return 'evn_err_closed';
  return null;
}
