import type { AccountData, OpPayloads } from '@dft/api';
import { isBusinessKind } from '@dft/core';
import { registerOverlay } from '../overlay';
import type { Op } from '../store';

/** Waiting account changes shown over the accounts. Safe to apply again. */
export function applyAccountOp(d: AccountData, op: Op): AccountData {
  const at = { created_at: op.createdAt, updated_at: op.createdAt };
  switch (op.kind) {
    case 'account.save': {
      const { id, draft } = op.payload as OpPayloads['account.save'];
      const old = d.accounts.find((a) => a.id === id);
      const row = { ...at, user_id: op.uid, ...old, ...draft, id };
      // As the server does: one default among personal, one per project's business accounts.
      const rest = d.accounts.map((a) =>
        draft.is_default &&
        a.id !== id &&
        isBusinessKind(a.kind) === isBusinessKind(draft.kind) &&
        a.project_id === draft.project_id
          ? { ...a, is_default: false }
          : a,
      );
      return {
        ...d,
        accounts: old ? rest.map((a) => (a.id === id ? row : a)) : [...rest, row],
      };
    }
    case 'asset.save': {
      const { id, draft } = op.payload as OpPayloads['asset.save'];
      const old = d.assets.find((a) => a.id === id);
      const row = { ...at, user_id: op.uid, ...old, ...draft, id };
      return {
        ...d,
        assets: old ? d.assets.map((a) => (a.id === id ? row : a)) : [...d.assets, row],
      };
    }
    case 'asset.delete': {
      const { id } = op.payload as OpPayloads['asset.delete'];
      return { ...d, assets: d.assets.filter((a) => a.id !== id) };
    }
    case 'account.delete': {
      const { id } = op.payload as OpPayloads['account.delete'];
      return {
        ...d,
        accounts: d.accounts.filter((a) => a.id !== id),
        // The other side of a transfer stays, as on the server.
        moves: d.moves
          .map((m) => ({
            ...m,
            from_id: m.from_id === id ? null : m.from_id,
            to_id: m.to_id === id ? null : m.to_id,
          }))
          .filter((m) => m.from_id || m.to_id),
        links: d.links.filter((l) => l.account_id !== id),
        movements: d.movements.filter((m) => m.account_id !== id),
        incomes: d.incomes,
      };
    }
    case 'move.save':
    case 'move.delete': {
      const { id } = op.payload as OpPayloads['move.delete'];
      const moves = d.moves.filter((m) => m.id !== id);
      const movements = d.movements.filter((m) => m.ref !== id);
      if (op.kind === 'move.delete') return { ...d, moves, movements };
      const { draft } = op.payload as OpPayloads['move.save'];
      const side = (account_id: string | null, amount: number) =>
        account_id ? [{ account_id, amount, moved_on: draft.moved_on, ref: id }] : [];
      return {
        ...d,
        moves: [...moves, { ...at, user_id: op.uid, ...draft, id }],
        movements: [
          ...movements,
          ...side(draft.from_id, -draft.amount),
          ...side(draft.to_id, draft.amount),
        ],
      };
    }
    case 'income.add': {
      const { income, accountId } = op.payload as OpPayloads['income.add'];
      const movements = d.movements.filter((m) => m.ref !== income.id);
      return {
        ...d,
        incomes: [...d.incomes.filter((i) => i.id !== income.id), income],
        movements: accountId
          ? [
              ...movements,
              {
                account_id: accountId,
                amount: income.amount,
                moved_on: income.received_on,
                ref: income.id,
              },
            ]
          : movements,
      };
    }
    case 'income.delete': {
      const { id } = op.payload as OpPayloads['income.delete'];
      return {
        ...d,
        incomes: d.incomes.filter((i) => i.id !== id),
        movements: d.movements.filter((m) => m.ref !== id),
      };
    }
    case 'link.set': {
      // The amount is the entry's: balances include it once it has synced.
      const { source, sourceId, accountId } = op.payload as OpPayloads['link.set'];
      const links = d.links.filter((l) => !(l.source === source && l.source_id === sourceId));
      return {
        ...d,
        links: accountId
          ? [...links, { source, source_id: sourceId, account_id: accountId }]
          : links,
      };
    }
    default:
      return d;
  }
}

registerOverlay('accounts', applyAccountOp);
