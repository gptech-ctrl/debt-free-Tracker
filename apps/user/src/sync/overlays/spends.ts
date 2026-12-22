import type { Spend } from '@dft/core';
import type { OpPayloads, SpendInput } from '@dft/api';
import { useMemo } from 'react';
import { registerOverlay, useOverlaid } from '../overlay';
import type { Op } from '../store';

const toSpend = (id: string, s: SpendInput): Spend => ({
  id,
  amount: Math.round(s.amount * 100) / 100,
  jar: s.jar,
  category: s.category,
  note: s.note ?? null,
  spentOn: s.spentOn,
  paidWith: s.tabId ? null : (s.paidWith ?? null),
  tabId: s.tabId ?? null,
  eventId: s.eventId ?? null,
});

/** Put `s` in place of the row with its id, or first if it isn't there. */
const upsert = (list: Spend[], s: Spend) =>
  list.some((x) => x.id === s.id) ? list.map((x) => (x.id === s.id ? s : x)) : [s, ...list];

/** A waiting spend change shown on the spends list. Safe to apply again. */
export function applySpendOp(list: Spend[], op: Op): Spend[] {
  switch (op.kind) {
    case 'spend.add': {
      const { spend } = op.payload as OpPayloads['spend.add'];
      return upsert(list, toSpend(spend.id, spend));
    }
    case 'spend.update': {
      const p = op.payload as OpPayloads['spend.update'];
      return upsert(list, toSpend(p.id, p.spend));
    }
    case 'spend.delete': {
      const { id } = op.payload as OpPayloads['spend.delete'];
      return list.filter((x) => x.id !== id);
    }
    case 'bill.pay': {
      const p = op.payload as OpPayloads['bill.pay'];
      if (p.projectId) return list;
      const category = p.kind === 'rent' ? 'rent' : 'bills';
      return upsert(
        list,
        toSpend(p.entry, { ...p, jar: 'needs', category, note: p.name, spentOn: p.paidOn }),
      );
    }
    case 'bill.unpay': {
      const { entry } = op.payload as OpPayloads['bill.unpay'];
      return list.filter((x) => x.id !== entry);
    }
    case 'spend.undoDelete':
      return upsert(list, (op.payload as OpPayloads['spend.undoDelete']).spend);
    // The server unlinks a deleted tab's or event's spends.
    case 'tab.delete': {
      const { id } = op.payload as OpPayloads['tab.delete'];
      return list.map((x) => (x.tabId === id ? { ...x, tabId: null } : x));
    }
    case 'event.delete': {
      const { id } = op.payload as OpPayloads['event.delete'];
      return list.map((x) => (x.eventId === id ? { ...x, eventId: null } : x));
    }
    default:
      return list;
  }
}

registerOverlay('spends', applySpendOp);

/** Which spends a query returns: from a date on, or those on one event. */
export interface SpendRange {
  from?: string;
  eventId?: string;
}
export const inRange = (s: Spend, r: SpendRange) =>
  (r.from === undefined || s.spentOn >= r.from) &&
  (r.eventId === undefined || s.eventId === r.eventId);

/** A spends query with waiting changes shown, only where the server would show them. */
export function useOverlaidSpends(data: Spend[] | undefined, range: SpendRange) {
  const all = useOverlaid('spends', data);
  const { from, eventId } = range;
  return useMemo(() => all?.filter((s) => inRange(s, { from, eventId })), [all, from, eventId]);
}
