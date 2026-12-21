import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchSplitGroups } from '@dft/api';
import { supabase } from '../lib/supabase';
import { useAuth } from '../auth/AuthProvider';
import { errorKey } from '../lib/errors';
import type { Key } from '@dft/i18n';

export const splitKey = (uid: string | undefined) => ['split', uid] as const;

/** Groups the user belongs to, kept in sync with other members through Realtime (§7.13). */
export function useSplitGroups() {
  const uid = useAuth().session?.user.id;
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: splitKey(uid),
    queryFn: () => fetchSplitGroups(supabase!, uid!),
    enabled: !!uid && !!supabase,
  });
  useEffect(() => {
    if (!uid || !supabase) return;
    const client = supabase;
    const refresh = () => void qc.invalidateQueries({ queryKey: splitKey(uid) });
    const ch = client.channel(`split:${uid}:${Math.random().toString(36).slice(2)}`);
    for (const table of [
      'split_groups',
      'split_members',
      'split_expenses',
      'split_expense_shares',
      'split_settlements',
    ])
      ch.on('postgres_changes', { event: '*', schema: 'public', table }, refresh);
    ch.subscribe();
    return () => void client.removeChannel(ch);
  }, [uid, qc]);
  return q;
}

export function useRefreshSplit() {
  const uid = useAuth().session?.user.id;
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: splitKey(uid) });
}

/** The message for a failed group write: a view-only group says so. */
export function splitErrorKey(e: unknown): Key {
  if ((e as { hint?: string } | null)?.hint === 'group_locked') return 'split_locked';
  return errorKey(e);
}
