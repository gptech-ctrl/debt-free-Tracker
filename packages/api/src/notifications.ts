/** The bell inbox (v2 §5): rows written by the server; read, mark read, delete. */
import { withStatus, type DftClient } from './client';
import type { Tables } from './database.types';

export type NotificationRow = Tables<'app_notifications'>;

const must = <T>(r: { data: T; error: unknown; status?: number }): T => {
  if (r.error) throw withStatus(r);
  return r.data;
};

export async function fetchNotifications(
  client: DftClient,
  limit = 50,
): Promise<NotificationRow[]> {
  return (
    must(
      await client
        .from('app_notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit),
    ) ?? []
  );
}

export async function unreadCount(client: DftClient): Promise<number> {
  const r = await client
    .from('app_notifications')
    .select('id', { count: 'exact', head: true })
    .is('read_at', null);
  if (r.error) throw r.error;
  return r.count ?? 0;
}

export async function markRead(client: DftClient, ids: readonly number[] | 'all') {
  const q = client.from('app_notifications').update({ read_at: new Date().toISOString() });
  must(await (ids === 'all' ? q.is('read_at', null) : q.in('id', [...ids]).is('read_at', null)));
}

export async function deleteNotification(client: DftClient, id: number) {
  must(await client.from('app_notifications').delete().eq('id', id));
}
