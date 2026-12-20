import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  fetchNotifications,
  fetchReminderSettings,
  markRead,
  saveReminderSettings,
  unreadCount,
  type NotificationRow,
} from '@dft/api';
import { formatMoney, reminderText, type Reminder } from '@dft/core';
import type { Key } from '@dft/i18n';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../lib/i18n';
import { supabase } from '../lib/supabase';

const db = () => supabase!;

/** Unread count for the header bell; checked again every minute and on focus. */
export function useUnread() {
  const uid = useAuth().session?.user.id;
  return useQuery({
    queryKey: ['notifications', uid, 'unread'],
    queryFn: () => unreadCount(db()),
    enabled: !!uid && !!supabase,
    refetchInterval: 60_000,
    staleTime: 15_000,
  });
}

export function useNotifications() {
  const uid = useAuth().session?.user.id;
  return useQuery({
    queryKey: ['notifications', uid, 'list'],
    queryFn: () => fetchNotifications(db()),
    enabled: !!uid && !!supabase,
    staleTime: 0,
  });
}

export function useMarkRead() {
  const uid = useAuth().session?.user.id;
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: readonly number[] | 'all') => markRead(db(), ids),
    onMutate: (ids) => {
      const now = new Date().toISOString();
      qc.setQueryData<NotificationRow[]>(['notifications', uid, 'list'], (rows) =>
        rows?.map((r) =>
          ids === 'all' || ids.includes(r.id) ? { ...r, read_at: r.read_at ?? now } : r,
        ),
      );
      qc.setQueryData<number>(['notifications', uid, 'unread'], (n) =>
        ids === 'all' ? 0 : Math.max(0, (n ?? 0) - ids.length),
      );
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: ['notifications', uid] }),
  });
}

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
        if (s.tz === tz) return;
        const next = { ...s, tz };
        await saveReminderSettings(client, uid, next);
        qc.setQueryData(['reminders', uid], next);
      } catch {
        done.current = false; // try again next time the shell mounts
      }
    })();
  }, [uid, qc]);
}
