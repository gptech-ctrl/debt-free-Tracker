/** Spend events (a label that groups spends into a report); a spend links with expenses.event_id. */
import type { EventKind, Spend, SpendEvent } from '@dft/core';
import { isDuplicateId, withStatus, type DftClient } from './client';
import { spendFromRow } from './mappers';

export interface EventRecord extends SpendEvent {
  spent: number;
  count: number;
  /** The spends on it, so a change waiting on the phone is counted once. */
  linked: { id: string; amount: number }[];
}
export interface EventDraft {
  name: string;
  kind: EventKind;
  startDate: string;
  endDate: string | null;
  budget: number | null;
  notes: string;
}

const must = <T>(r: { data: T; error: unknown; status?: number }): T => {
  if (r.error) throw withStatus(r);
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
      .select('id,event_id,amount')
      .eq('user_id', userId)
      .not('event_id', 'is', null),
  ]);
  const linked = new Map<string, { id: string; amount: number }[]>();
  for (const x of (must(ex) ?? []) as { id: string; event_id: string | null; amount: number }[]) {
    if (!x.event_id) continue;
    linked.set(x.event_id, [
      ...(linked.get(x.event_id) ?? []),
      { id: x.id, amount: Number(x.amount) },
    ]);
  }
  const out: EventRecord[] = (must(ev) ?? []).map((r) => {
    const l = linked.get(r.id) ?? [];
    return {
      id: r.id,
      name: r.name,
      kind: r.kind as EventKind,
      startDate: r.start_date,
      endDate: r.end_date,
      budget: r.budget == null ? null : Number(r.budget),
      notes: r.notes,
      closed: r.closed_at != null,
      spent: money(l.reduce((a, x) => a + x.amount, 0)),
      count: l.length,
      linked: l,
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

/** A new event (`isNew`) or an edit of event `id`; a repeat of the new one lands once. */
export async function saveEvent(
  client: DftClient,
  d: EventDraft,
  id: string,
  isNew: boolean,
  userId?: string,
): Promise<void> {
  const row = {
    name: d.name.trim(),
    kind: d.kind,
    start_date: d.startDate,
    end_date: d.endDate || null,
    budget: d.budget ?? null,
    notes: d.notes.trim() ? d.notes.trim() : null,
  };
  if (!isNew) return void must(await client.from('spend_events').update(row).eq('id', id));
  const r = await client
    .from('spend_events')
    .insert({ ...row, id, ...(userId ? { user_id: userId } : {}) });
  if (!isDuplicateId(r.error)) must(r);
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
