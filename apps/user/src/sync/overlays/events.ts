import type { EventRecord, OpPayloads, SpendInput } from '@dft/api';
import { registerOverlay } from '../overlay';
import type { Op } from '../store';

/** Spent and count from the spends on it. */
const withLinked = (e: EventRecord, linked: EventRecord['linked']): EventRecord => ({
  ...e,
  linked,
  spent: Math.round(linked.reduce((a, x) => a + x.amount * 100, 0)) / 100,
  count: linked.length,
});

/** A spend's place on an event: on the event it names, off every other. */
const place = (list: EventRecord[], id: string, s: SpendInput | null) =>
  list.map((e) => {
    const rest = e.linked.filter((x) => x.id !== id);
    if (s?.eventId === e.id)
      return withLinked(e, [...rest, { id, amount: Math.round(s.amount * 100) / 100 }]);
    return rest.length === e.linked.length ? e : withLinked(e, rest);
  });

/** A waiting event change, or a spend on an event, shown on the events list. Safe to apply again. */
export function applyEventOp(list: EventRecord[], op: Op): EventRecord[] {
  switch (op.kind) {
    case 'event.save': {
      const { id, isNew, draft: d } = op.payload as OpPayloads['event.save'];
      const fields = {
        name: d.name.trim(),
        kind: d.kind,
        startDate: d.startDate,
        endDate: d.endDate || null,
        budget: d.budget ?? null,
        notes: d.notes.trim() || null,
      };
      if (list.some((e) => e.id === id))
        return list.map((e) => (e.id === id ? { ...e, ...fields } : e));
      if (!isNew) return list;
      return [{ id, ...fields, closed: false, spent: 0, count: 0, linked: [] }, ...list];
    }
    case 'event.setClosed': {
      const { id, closed } = op.payload as OpPayloads['event.setClosed'];
      return list.map((e) => (e.id === id ? { ...e, closed } : e));
    }
    case 'event.delete': {
      const { id } = op.payload as OpPayloads['event.delete'];
      return list.filter((e) => e.id !== id);
    }
    case 'bill.pay': {
      const p = op.payload as OpPayloads['bill.pay'];
      if (p.projectId) return list;
      const spend = { ...p, jar: 'needs' as const, category: 'bills', note: p.name };
      return place(list, p.entry, { ...spend, spentOn: p.paidOn });
    }
    case 'bill.unpay':
      return place(list, (op.payload as OpPayloads['bill.unpay']).entry, null);
    case 'spend.add': {
      const { spend } = op.payload as OpPayloads['spend.add'];
      return place(list, spend.id, spend);
    }
    case 'spend.update': {
      const p = op.payload as OpPayloads['spend.update'];
      return place(list, p.id, p.spend);
    }
    case 'spend.undoDelete': {
      const { spend } = op.payload as OpPayloads['spend.undoDelete'];
      return place(list, spend.id, spend);
    }
    case 'spend.delete':
      return place(list, (op.payload as OpPayloads['spend.delete']).id, null);
    default:
      return list;
  }
}

registerOverlay('events', applyEventOp);
