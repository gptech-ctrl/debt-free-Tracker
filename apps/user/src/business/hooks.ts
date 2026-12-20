import { createContext, useContext } from 'react';
import type { ActivityRow, ProjectRecord } from '@dft/api';
import type { Key } from '@dft/i18n';
import { useToast } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { formatMoney } from '../lib/money';
import { bizErrorKey, useRefreshBiz } from './data';

export type BizSheet =
  | { k: 'project'; id?: string }
  | { k: 'expense'; p: string; id?: string }
  | { k: 'billPay'; p: string; id: string }
  | { k: 'product'; p: string; id?: string }
  | { k: 'order'; p: string; id?: string }
  | { k: 'payment'; p: string; order: string; id?: string }
  | { k: 'payout'; p: string; id?: string; pre?: { from: string; to: string; amount: number } }
  | { k: 'close'; p: string }
  | null;

interface Ctx {
  open: (s: BizSheet) => void;
  close: () => void;
}
export const C = createContext<Ctx | null>(null);
export function useBizSheets(): Ctx {
  const v = useContext(C);
  if (!v) throw new Error('useBizSheets outside BizSheetsProvider');
  return v;
}

/** Runs a write, refreshes, and shows a toast; false when it failed. */
export function useBizRun() {
  const { t } = useI18n();
  const toast = useToast();
  const refresh = useRefreshBiz();
  return async (fn: () => Promise<unknown>, msg: Key = 'toast_saved') => {
    try {
      await fn();
      await refresh();
      toast.show(t(msg));
      return true;
    } catch (e) {
      toast.show(t(bizErrorKey(e)));
      return false;
    }
  };
}

export function useYou() {
  const { t } = useI18n();
  return (name: string) => t('bz_you_owner', { name });
}

export function useActivityText() {
  const { t } = useI18n();
  return (p: ProjectRecord, a: ActivityRow) => {
    const d = (a.detail ?? {}) as Record<string, unknown>;
    const actor = p.partners.find((m) => m.user_id === a.actor);
    const who = actor ? (actor.id === p.me ? t('you') : actor.display_name) : t('bz_someone');
    const s = (k: string) => (typeof d[k] === 'string' ? (d[k] as string) : '');
    const key = `bz_a_${a.kind}` as Key;
    return t(key, {
      who,
      title: s('title'),
      name: s('name'),
      from: s('from'),
      to: s('to'),
      number: s('number') || t('bz_no_number'),
      amt: d.amount != null ? formatMoney(Number(d.amount)) : '',
      status: s('status') ? t(`bz_s_${s('status')}` as Key) : '',
    });
  };
}
