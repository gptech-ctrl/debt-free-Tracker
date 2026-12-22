import { describe, expect, it } from 'vitest';
import type { EventRecord } from '@dft/api';
import type { Op } from '../store';
import { applyEventOp } from './events';

const ev = (id: string, over: Partial<EventRecord> = {}): EventRecord => ({
  id,
  name: 'Goa trip',
  kind: 'travel',
  startDate: '2026-12-12',
  endDate: null,
  budget: 40000,
  notes: null,
  closed: false,
  spent: 300,
  count: 1,
  linked: [{ id: 's1', amount: 300 }],
  ...over,
});
let seq = 0;
const op = (kind: string, payload: unknown): Op => ({
  id: `op${++seq}`,
  uid: 'a',
  seq,
  kind,
  payload,
  base: null,
  rows: [],
  creates: [],
  needs: [],
  label: { area: 'event', title: 'Goa trip' },
  createdAt: '2026-12-20T10:00:00Z',
  status: 'pending',
  tries: 0,
});
const spend = (id: string, amount: number, eventId: string | null) => ({
  id,
  amount,
  jar: 'wants' as const,
  category: 'fun',
  note: null,
  spentOn: '2026-12-20',
  paidWith: null,
  tabId: null,
  eventId,
});
const draft = {
  name: ' Cousin wedding ',
  kind: 'wedding' as const,
  startDate: '2026-12-20',
  endDate: null,
  budget: null,
  notes: '',
};
const server = [ev('e1')];
const twice = (o: Op, list = server) => {
  const once = applyEventOp(list, o);
  expect(applyEventOp(once, o)).toEqual(once);
  return once;
};

describe('events overlay', () => {
  it('event.save new shows first, empty, idempotently', () => {
    const out = twice(op('event.save', { id: 'n1', isNew: true, draft }));
    expect(out.map((x) => x.id)).toEqual(['n1', 'e1']);
    expect(out[0]).toEqual({
      id: 'n1',
      name: 'Cousin wedding',
      kind: 'wedding',
      startDate: '2026-12-20',
      endDate: null,
      budget: null,
      notes: null,
      closed: false,
      spent: 0,
      count: 0,
      linked: [],
    });
  });

  it('event.save edit keeps what was spent', () => {
    const out = twice(op('event.save', { id: 'e1', isNew: false, draft }));
    expect(out[0]).toMatchObject({ name: 'Cousin wedding', spent: 300, count: 1 });
  });

  it('event.setClosed closes', () => {
    expect(twice(op('event.setClosed', { id: 'e1', closed: true }))[0]!.closed).toBe(true);
  });

  it('event.delete removes it', () => {
    expect(twice(op('event.delete', { id: 'e1' }))).toEqual([]);
  });

  it('a spend on an event created offline counts once', () => {
    const made = applyEventOp(server, op('event.save', { id: 'n1', isNew: true, draft }));
    const out = twice(op('spend.add', { spend: spend('s2', 450.5, 'n1') }), made);
    expect(out[0]).toMatchObject({ spent: 450.5, count: 1 });
  });

  it('spend update, delete and undo move the totals, idempotently', () => {
    const { id: _id, ...input } = spend('s1', 500, 'e1');
    expect(twice(op('spend.update', { id: 's1', spend: input }))[0]).toMatchObject({
      spent: 500,
      count: 1,
    });
    expect(twice(op('spend.delete', { id: 's1' }))[0]).toMatchObject({ spent: 0, count: 0 });
    const off = applyEventOp(server, op('spend.delete', { id: 's1' }));
    expect(twice(op('spend.undoDelete', { spend: spend('s1', 300, 'e1') }), off)).toEqual(server);
  });

  it('other kinds change nothing', () => {
    expect(applyEventOp(server, op('tab.save', {}))).toBe(server);
  });
});
