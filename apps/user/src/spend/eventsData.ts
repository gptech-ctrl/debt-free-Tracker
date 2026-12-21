import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  deleteEvent,
  eventErrorKey,
  fetchEventSpends,
  fetchEvents,
  saveEvent,
  setEventClosed,
  type EventDraft,
  type EventRecord,
} from '@dft/api';
import { formatDayMonth, parseLocalISODate } from '@dft/core';
import { useToast } from '@dft/ui';
import { supabase } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../auth/AuthProvider';
import { errorKey } from '../lib/errors';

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
  return { query, events: query.data ?? [] };
}

/** Open events, for "Event" on a new spend. */
export function useOpenEvents(): EventRecord[] {
  return useEvents().events.filter((e) => !e.closed);
}

/** Every spend linked to one event. */
export function useEventSpends(id: string) {
  const uid = useAuth().session?.user.id;
  return useQuery({
    queryKey: [...eventsKey(uid), 'spends', id],
    queryFn: () => fetchEventSpends(db(), id),
    enabled: !!uid && !!id,
  });
}

export function useEventActions() {
  const { t } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const uid = useAuth().session?.user.id;
  // Wait for the events list (a new event's option must exist before it is picked); the
  // spends refetch (needed after a delete) runs in the background.
  const refresh = async () => {
    void qc.invalidateQueries({ queryKey: ['spends', uid] });
    await qc.invalidateQueries({ queryKey: eventsKey(uid) });
  };
  /** Runs a change; on a refusal says why and answers false. */
  const run = async <T>(fn: () => Promise<T>): Promise<T | false> => {
    try {
      const out = await fn();
      await refresh();
      return out;
    } catch (e) {
      toast.show(t(eventErrorKey(e) ?? errorKey(e)));
      return false;
    }
  };
  return {
    save: (d: EventDraft, id?: string): Promise<string | false> =>
      run(() => saveEvent(db(), d, id)),
    setClosed: async (id: string, closed: boolean): Promise<boolean> =>
      (await run(() => setEventClosed(db(), id, closed))) !== false,
    remove: async (id: string): Promise<boolean> =>
      (await run(() => deleteEvent(db(), id))) !== false,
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
