import { useContext } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchEventSpends, fetchEvents, type EventDraft, type EventRecord } from '@dft/api';
import { MAX_OPEN_EVENTS, formatDayMonth, parseLocalISODate } from '@dft/core';
import { useToast } from '@dft/ui';
import { supabase } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../auth/AuthProvider';
import { errorKey } from '../lib/errors';
import { newId } from '../sync/ids';
import { OpsContext, useOverlaid } from '../sync/overlay';
import '../sync/overlays/events';
import { useOverlaidSpends } from '../sync/overlays/spends';
import { useSync } from '../sync/SyncProvider';

const db = () => {
  if (!supabase) throw new Error('Supabase not configured');
  return supabase;
};

export const eventsKey = (uid: string | undefined) => ['events', uid] as const;

/** My events, open first; each with what was spent on it and how many spends. */
export function useEvents() {
  const uid = useAuth().session?.user.id;
  const query = useQuery({
    queryKey: eventsKey(uid),
    queryFn: () => fetchEvents(db(), uid!),
    enabled: !!uid,
  });
  // With the changes still waiting on this phone shown over it.
  return { query, events: useOverlaid('events', query.data) ?? [] };
}

/** Open events, for "Event" on a new spend. */
export function useOpenEvents(): EventRecord[] {
  return useEvents().events.filter((e) => !e.closed);
}

/** Every spend linked to one event. */
export function useEventSpends(id: string) {
  const uid = useAuth().session?.user.id;
  // An event made on this phone and not synced yet has no spends on the server to wait for.
  const madeHere = useContext(OpsContext).some((op) => op.creates.includes(id));
  const q = useQuery({
    queryKey: [...eventsKey(uid), 'spends', id],
    queryFn: () => fetchEventSpends(db(), id),
    enabled: !!uid && !!id,
    placeholderData: madeHere ? [] : undefined,
  });
  return { ...q, data: useOverlaidSpends(q.data, { eventId: id }) };
}

export function useEventActions() {
  const { t } = useI18n();
  const toast = useToast();
  const sync = useSync();
  const { events } = useEvents();
  const label = (title: string) => ({ area: 'event' as const, title });
  const name = (id: string) => events.find((e) => e.id === id)?.name ?? '';
  /** Up to 50 open: says so and answers true when there is no room for one more. */
  const full = () => {
    if (events.filter((e) => !e.closed).length < MAX_OPEN_EVENTS) return false;
    toast.show(t('evn_err_limit'));
    return true;
  };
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
    save: async (d: EventDraft, id?: string): Promise<string | false> => {
      if (!id && full()) return false;
      const eid = id ?? newId();
      const o = id ? { needs: [eid] } : { creates: [eid] };
      const ok = await keep(() =>
        sync.enqueue(
          'event.save',
          { id: eid, isNew: !id, draft: d },
          { rows: [eid], ...o, label: label(d.name.trim()) },
        ),
      );
      return ok ? eid : false;
    },
    setClosed: async (id: string, closed: boolean): Promise<boolean> => {
      if (!closed && full()) return false;
      return keep(() =>
        sync.enqueue(
          'event.setClosed',
          { id, closed },
          { rows: [id], needs: [id], label: label(name(id)) },
        ),
      );
    },
    remove: (id: string): Promise<boolean> =>
      keep(() =>
        sync.enqueue('event.delete', { id }, { rows: [id], needs: [id], label: label(name(id)) }),
      ),
  };
}

/** "12 – 16 Dec · 9 spends", or "From 2 Dec · 6 spends". */
export function useEventLine() {
  const { t, lang } = useI18n();
  const day = (s: string) => formatDayMonth(parseLocalISODate(s), lang);
  return (e: EventRecord) =>
    [
      e.endDate
        ? t('evn_line_range', { a: day(e.startDate), b: day(e.endDate) })
        : t('evn_line_from', { a: day(e.startDate) }),
      e.count === 1 ? t('evn_n_spend') : t('evn_n_spends', { n: e.count }),
    ].join(' · ');
}
