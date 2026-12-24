import { useState } from 'react';
import { useOpenCards } from '../spend/paidFrom';
import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  fetchAccounts,
  type Account,
  type Asset,
  type AssetDraft,
  type AccountDraft,
  type LinkSource,
  type MoneyIn,
  type MoveDraft,
} from '@dft/api';
import { balances, isBusinessKind, netWorth, openTabsDue, startOfDay } from '@dft/core';
import { useDebts } from '../debts/data';
import { useGarage } from '../garage/data';
import { useGoals, useInvestments } from '../savings/data';
import { useTabs } from '../spend/tabsData';
import { useAuth } from '../auth/AuthProvider';
import { supabase } from '../lib/supabase';
import { useQueueActions } from '../sync/actions';
import { newId } from '../sync/ids';
import { useOverlaid } from '../sync/overlay';
import '../sync/overlays/accounts';

/** My accounts with their balances. */
export function useAccounts() {
  const uid = useAuth().session?.user.id;
  const q = useQuery({
    queryKey: ['accounts', uid],
    queryFn: () => fetchAccounts(supabase!),
    enabled: !!uid && !!supabase,
    // Entries made on other screens or phones move balances.
    refetchOnMount: 'always',
  });
  const data = useOverlaid('accounts', q.data);
  const balance = useMemo(() => (data ? balances(data.accounts, data.movements) : {}), [data]);
  const open = useMemo(() => (data?.accounts ?? []).filter((a) => !a.closed), [data]);
  /** The default open account for personal entries, or for a project's (else any business one). */
  const defaultFor = useCallback(
    (business: boolean, projectId: string | null = null) => {
      const mine = open.filter((a) => isBusinessKind(a.kind) === business && a.is_default);
      return (
        mine.find((a) => a.project_id === projectId) ?? mine.find((a) => a.project_id === null)
      );
    },
    [open],
  );
  return { ...q, data, open, balance, defaultFor };
}

export function useAccountActions() {
  const { keep } = useQueueActions();
  const label = (title: string, amount?: number) => ({
    area: 'accounts' as const,
    title,
    amount,
  });
  return {
    async save(a: Account | undefined, draft: AccountDraft) {
      const id = a?.id ?? newId();
      return !!(await keep(
        'account.save',
        { id, draft },
        {
          rows: [id],
          creates: a ? [] : [id],
          needs: [...(a ? [id] : []), ...(draft.project_id ? [draft.project_id] : [])],
          label: label(draft.name),
        },
      ));
    },
    async saveAsset(a: Asset | undefined, draft: AssetDraft) {
      const id = a?.id ?? newId();
      return !!(await keep(
        'asset.save',
        { id, draft },
        { rows: [id], creates: a ? [] : [id], needs: a ? [id] : [], label: label(draft.name) },
      ));
    },
    async removeAsset(a: Asset) {
      return !!(await keep(
        'asset.delete',
        { id: a.id },
        { rows: [a.id], needs: [a.id], label: label(a.name) },
      ));
    },
    /** Money received, and the account it landed in. */
    async moneyIn(i: Omit<MoneyIn, 'id'>, accountId: string | null) {
      const income = { ...i, id: newId() };
      const op = await keep(
        'income.add',
        { income, accountId },
        {
          rows: [income.id],
          creates: [income.id],
          needs: accountId ? [accountId] : [],
          label: label(i.source, i.amount),
        },
      );
      if (op && accountId) await this.link('incomes', income.id, accountId, i.source);
      return !!op;
    },
    async removeIncome(i: MoneyIn) {
      return !!(await keep(
        'income.delete',
        { id: i.id },
        { rows: [i.id], needs: [i.id], label: label(i.source, i.amount) },
      ));
    },
    async remove(a: Account) {
      return !!(await keep(
        'account.delete',
        { id: a.id },
        { rows: [a.id], needs: [a.id], label: label(a.name) },
      ));
    },
    async move(draft: MoveDraft, title: string) {
      const id = newId();
      const ends = [draft.from_id, draft.to_id].filter((x): x is string => !!x);
      return !!(await keep(
        'move.save',
        { id, draft },
        { rows: [id], creates: [id], needs: ends, label: label(title, draft.amount) },
      ));
    },
    async removeMove(id: string, title: string, amount: number) {
      return !!(await keep(
        'move.delete',
        { id },
        { rows: [id], needs: [id], label: label(title, amount) },
      ));
    },
    /** Which account entry `sourceId` used; queued after the entry and the account themselves. */
    async link(source: LinkSource, sourceId: string, accountId: string | null, title: string) {
      return !!(await keep(
        'link.set',
        { source, sourceId, accountId },
        {
          rows: [sourceId],
          needs: accountId ? [sourceId, accountId] : [sourceId],
          label: label(title),
        },
      ));
    },
  };
}

/**
 * The account a money form uses. A new entry starts on the default account; an edit (`sourceId`)
 * on the account it already has. `save` writes the choice once the entry is kept.
 */
export function useAccountPick(business: boolean, projectId: string | null, sourceId?: string) {
  const { open, data, defaultFor } = useAccounts();
  const acts = useAccountActions();
  const was = sourceId
    ? (data?.links.find((l) => l.source_id === sourceId)?.account_id ?? '')
    : null;
  const [chosen, set] = useState<string | null>(null);
  const value = chosen ?? was ?? defaultFor(business, projectId)?.id ?? '';
  /** `uses` false: this entry isn't my money (a partner paid), so it keeps no account. */
  const save = async (source: LinkSource, id: string, title: string, uses = true) => {
    const next = uses ? value : '';
    if (next !== (was ?? '')) await acts.link(source, id, next || null, title);
  };
  // A closed account stays a choice on the entry that used it.
  const kept = data?.accounts.filter((x) => x.closed && x.id === was) ?? [];
  return { value, set, save, open: [...open, ...kept] };
}

/** Account balances and manual assets, for the net worth sum. */
export function useNetWorthInputs() {
  const { data, balance } = useAccounts();
  return useMemo(
    () => ({
      accounts: (data?.accounts ?? []).map((a) => ({ kind: a.kind, balance: balance[a.id] ?? 0 })),
      assets: data?.assets ?? [],
    }),
    [data, balance],
  );
}

/** Net worth from everything the user has entered. */
export function useNetWorth(includeBusiness: boolean, includeVehicles: boolean) {
  const { accounts, assets } = useNetWorthInputs();
  const { data: debts = [] } = useDebts();
  const { data: investments = [] } = useInvestments();
  const { data: goals = [] } = useGoals();
  const { data: tabs } = useTabs();
  const tabsDue = openTabsDue(
    (tabs ?? []).map((x) => ({ closed: x.closed, due: x.summary.due })),
  ).total;
  const vehicles = useGarage().data?.vehicles ?? [];
  const resale = includeVehicles ? vehicles.reduce((s, v) => s + Number(v.resale ?? 0), 0) : 0;
  return netWorth(
    { debts, investments, goals, assets, accounts, tabsDue, resale, includeBusiness },
    startOfDay(),
  );
}

/** Open cards that have something to pay. */
export const useOwedCards = () =>
  useOpenCards().filter((c) => c.cardKind !== 'debit' && c.balance > 0);

/** A transfer needs two places: two accounts, or an account and a card to pay. */
export function useCanTransfer() {
  const { open } = useAccounts();
  const cards = useOwedCards();
  return open.length > 1 || (open.length === 1 && cards.length > 0);
}
