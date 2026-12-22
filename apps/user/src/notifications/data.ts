import { useContext, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  fetchNotifications,
  fetchReminderSettings,
  saveReminderSettings,
  unreadCount,
  type NotificationRow,
  type ReminderSettings,
} from '@dft/api';
import { formatMoney, reminderText, type Reminder } from '@dft/core';
import type { Key } from '@dft/i18n';
import { useToast } from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { errorKey } from '../lib/errors';
import { useI18n } from '../lib/i18n';
import { supabase } from '../lib/supabase';
import { OpsContext, useOverlaid } from '../sync/overlay';
import { applyRemindersOp, unreadShown } from '../sync/overlays/settings';
import type { Op } from '../sync/store';
import { useSync } from '../sync/SyncProvider';

const db = () => supabase!;

/** Unread count for the header bell; checked again every minute and on focus. */
export function useUnread() {
  const uid = useAuth().session?.user.id;
  const qc = useQueryClient();
  const ops = useContext(OpsContext);
  const q = useQuery({
    queryKey: ['notifications', uid, 'unread'],
    queryFn: () => unreadCount(db()),
    enabled: !!uid && !!supabase,
    refetchInterval: 60_000,
    staleTime: 15_000,
  });
  // Less what waiting "read" changes took off the inbox as last fetched.
  const rows = qc.getQueryData<NotificationRow[]>(['notifications', uid, 'list']);
  const mine = ops.filter((o) => o.kind.startsWith('notifications.'));
  return { ...q, data: q.data === undefined ? undefined : unreadShown(q.data, rows, mine) };
}

export function useNotifications() {
  const uid = useAuth().session?.user.id;
  const q = useQuery({
    queryKey: ['notifications', uid, 'list'],
    queryFn: () => fetchNotifications(db()),
    enabled: !!uid && !!supabase,
    staleTime: 0,
  });
  return { ...q, data: useOverlaid('notifications', q.data) };
}

/** Mark rows read (or all): shows at once and syncs in the background. */
export function useMarkRead() {
  const { t } = useI18n();
  const toast = useToast();
  const sync = useSync();
  return {
    mutate: (ids: readonly number[] | 'all') =>
      void sync
        .enqueue(
          'notifications.markRead',
          { ids: ids === 'all' ? 'all' : [...ids] },
          {
            rows: ids === 'all' ? [] : ids.map((id) => `notification:${id}`),
            label: { area: 'settings', title: t('nt_title') },
          },
        )
        .catch((e: unknown) => toast.show(t(errorKey(e)))),
  };
}

/** Reminder settings, with a change still waiting on this phone shown over them. */
export function useReminders() {
  const uid = useAuth().session?.user.id;
  const { t } = useI18n();
  const toast = useToast();
  const sync = useSync();
  const q = useQuery({
    queryKey: ['reminders', uid],
    queryFn: () => fetchReminderSettings(db(), uid!),
    enabled: !!uid && !!supabase,
  });
  const data = useOverlaid('reminders', q.data);
  /**
   * Change some settings: the rest as they are now, waiting changes included, so two quick
   * changes never undo each other. Shows at once and syncs in the background; false only if the
   * phone couldn't keep it.
   */
  const save = async (patch: Partial<ReminderSettings>): Promise<boolean> => {
    const now = latest(q.data, sync.list());
    if (!now || !uid) return false;
    try {
      await sync.enqueue(
        'reminders.save',
        { userId: uid, settings: { ...now, ...patch } },
        { rows: [uid], label: { area: 'settings', title: t('dr_rem') } },
      );
      return true;
    } catch (e) {
      toast.show(t(errorKey(e)));
      return false;
    }
  };
  return { data, save, query: { ...q, data } };
}

/** `s` with the waiting reminder changes in `ops` over it. */
const latest = (s: ReminderSettings | undefined, ops: readonly Op[]) =>
  s && ops.reduce(applyRemindersOp, s);

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);

/** A row's text in the app language, built from its kind and vars (spec §5.3). */
export function useNotificationText() {
  const { t } = useI18n();
  const tt = (k: string, v?: Record<string, string | number>) => t(k as Key, v);
  return (row: NotificationRow): { text: string; sub?: string } => {
    const v = (row.vars ?? {}) as Record<string, unknown>;
    if (row.kind === 'biz_activity')
      return {
        text: tt(`bz_a_${str(v.what)}`, {
          who: str(v.who) || t('bz_someone'),
          name: str(v.name),
          title: str(v.title),
          amt: v.amount != null ? formatMoney(num(v.amount)) : '',
        }),
        sub: str(v.project) || undefined,
      };
    const r = {
      kind: str(v.rk) || 'due',
      name: str(v.name),
      amount: num(v.amount),
      days: num(v.days),
    } as Reminder;
    return { text: reminderText(r, tt) };
  };
}

const deviceTz = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
};

/** Once per session: keep reminders.tz in step with this phone, so the server's evening and
 * month-end reminders come at local time even for people who never open Reminders. */
export function useSaveTimeZone() {
  const uid = useAuth().session?.user.id;
  const qc = useQueryClient();
  const sync = useSync();
  const list = useRef(sync.list);
  list.current = sync.list;
  const done = useRef(false);
  useEffect(() => {
    if (!uid || !supabase || done.current) return;
    const tz = deviceTz();
    if (!tz) return;
    done.current = true;
    const client = supabase;
    void (async () => {
      try {
        const s = await qc.fetchQuery({
          queryKey: ['reminders', uid],
          queryFn: () => fetchReminderSettings(client, uid),
        });
        // A change waiting on this phone would write its own copy over this: next time, then.
        if (s.tz === tz || list.current().some((o) => o.kind === 'reminders.save')) return;
        const next = { ...s, tz };
        await saveReminderSettings(client, uid, next);
        qc.setQueryData(['reminders', uid], next);
      } catch {
        done.current = false; // try again next time the shell mounts
      }
    })();
  }, [uid, qc]);
}
