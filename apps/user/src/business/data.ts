import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchIncomes, fetchProjects, type ProjectRecord } from '@dft/api';
import type { Key } from '@dft/i18n';
import { supabase } from '../lib/supabase';
import { useAuth } from '../auth/AuthProvider';
import { errorKey } from '../lib/errors';

export const bizKey = (uid: string | undefined) => ['business', uid] as const;

const TABLES = [
  'bpt_projects',
  'bpt_partners',
  'bpt_products',
  'bpt_expenses',
  'bpt_expense_payments',
  'bpt_orders',
  'bpt_order_lines',
  'bpt_payments',
  'bpt_payouts',
  'bpt_invoices',
  'bpt_business',
  'bpt_activity',
];

/** The user's business projects, kept in sync with partners through Realtime (spec §6.7). */
export function useProjects(opts: { live?: boolean; enabled?: boolean } = {}) {
  const live = opts.live ?? true;
  const on = opts.enabled ?? true;
  const uid = useAuth().session?.user.id;
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: bizKey(uid),
    queryFn: () => fetchProjects(supabase!, uid!),
    enabled: on && !!uid && !!supabase,
    // Partners change these too: the live screen always checks for news when it opens.
    refetchOnMount: live ? 'always' : true,
  });
  useEffect(() => {
    if (!on || !live || !uid || !supabase) return;
    const client = supabase;
    const refresh = () => void qc.invalidateQueries({ queryKey: bizKey(uid) });
    const ch = client.channel(`business:${uid}:${Math.random().toString(36).slice(2)}`);
    for (const table of TABLES)
      ch.on('postgres_changes', { event: '*', schema: 'public', table }, refresh);
    ch.subscribe();
    return () => void client.removeChannel(ch);
  }, [on, live, uid, qc]);
  return q;
}

export function useRefreshBiz() {
  const uid = useAuth().session?.user.id;
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: bizKey(uid) });
}

/** The message for a failed business write: closed project and taken number get their own. */
export function bizErrorKey(e: unknown): Key {
  const hint = (e as { hint?: string } | null)?.hint;
  if (hint === 'project_closed') return 'bz_closed_banner';
  if (hint === 'project_locked') return 'bz_locked_banner';
  if (hint === 'number_taken') return 'bz_number_taken';
  if (hint === 'overpaid') return 'bl_overpaid';
  if (hint === 'below_paid') return 'bl_below_paid';
  return errorKey(e);
}

/** Display name of a partner: "Anu (you)" for the signed-in user. */
export function partnerName(p: ProjectRecord, id: string, you: (name: string) => string): string {
  const m = p.partners.find((x) => x.id === id);
  if (!m) return '?';
  return m.id === p.me ? you(m.display_name) : m.display_name;
}

export const incomesKey = (uid: string | undefined) => ['incomes', uid] as const;

/** One-off income rows (a business profit share added to income, §6.6). */
export function useIncomes(enabled = true) {
  const uid = useAuth().session?.user.id;
  return useQuery({
    queryKey: incomesKey(uid),
    queryFn: () => fetchIncomes(supabase!),
    enabled: enabled && !!uid && !!supabase,
    // Small, and the report and Settle up must agree right after a change.
    refetchOnMount: 'always',
  });
}
