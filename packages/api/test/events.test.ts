import { describe, expect, it, vi } from 'vitest';
import type { DftClient } from '../src/client';
import { eventErrorKey, fetchEvents, parseBackup, saveEvent, toRow } from '../src';

/** A chainable stand-in for the query builder: records calls, answers `result`. */
function chain(result: unknown = { data: null, error: null }) {
  const calls: [string, unknown[]][] = [];
  const q: Record<string, unknown> = {};
  for (const m of ['insert', 'update', 'select', 'eq', 'not', 'order', 'single'])
    q[m] = (...a: unknown[]) => {
      calls.push([m, a]);
      return q;
    };
  q.then = (res: (v: unknown) => unknown) => Promise.resolve(result).then(res);
  return { q, calls };
}

const draft = {
  name: '  Asha wedding  ',
  kind: 'wedding' as const,
  startDate: '2026-12-01',
  endDate: null,
  budget: null,
  notes: '  ',
};

describe('events api', () => {
  it('saveEvent trims, and sends empty notes and no budget as null', async () => {
    const { q, calls } = chain({ data: { id: 'e1' }, error: null });
    const client = { from: vi.fn(() => q) } as unknown as DftClient;
    expect(await saveEvent(client, draft)).toBe('e1');
    expect(calls[0]).toEqual([
      'insert',
      [
        {
          name: 'Asha wedding',
          kind: 'wedding',
          start_date: '2026-12-01',
          end_date: null,
          budget: null,
          notes: null,
        },
      ],
    ]);
    const u = chain();
    await saveEvent({ from: () => u.q } as unknown as DftClient, { ...draft, notes: ' hi ' }, 'e9');
    expect(u.calls[0]![1][0]).toMatchObject({ notes: 'hi' });
    expect(u.calls[1]).toEqual(['eq', ['id', 'e9']]);
  });

  it('fetchEvents sums spent and count per event and sorts closed last', async () => {
    const base = { user_id: 'u', created_at: '', updated_at: '', end_date: null, notes: null };
    const events = chain({
      data: [
        {
          ...base,
          id: 'a',
          name: 'A',
          kind: 'other',
          start_date: '2026-12-10',
          budget: 1000,
          closed_at: 'x',
        },
        {
          ...base,
          id: 'b',
          name: 'B',
          kind: 'travel',
          start_date: '2026-11-01',
          budget: null,
          closed_at: null,
        },
        {
          ...base,
          id: 'c',
          name: 'C',
          kind: 'other',
          start_date: '2026-10-01',
          budget: 0,
          closed_at: null,
        },
      ],
      error: null,
    });
    const spends = chain({
      data: [
        { event_id: 'b', amount: 100.1 },
        { event_id: 'b', amount: 200.2 },
        { event_id: 'a', amount: 50 },
      ],
      error: null,
    });
    const client = {
      from: (t: string) => (t === 'spend_events' ? events.q : spends.q),
    } as unknown as DftClient;
    const out = await fetchEvents(client, 'u');
    expect(out.map((e) => e.id)).toEqual(['b', 'c', 'a']);
    expect(out[0]).toMatchObject({ spent: 300.3, count: 2, budget: null, closed: false });
    expect(out[1]).toMatchObject({ spent: 0, count: 0, budget: 0 });
    expect(out[2]).toMatchObject({ spent: 50, count: 1, closed: true });
    expect(spends.calls).toContainEqual(['not', ['event_id', 'is', null]]);
  });

  it('eventErrorKey maps the server hints', () => {
    expect(eventErrorKey({ hint: 'event_limit' })).toBe('evn_err_limit');
    expect(eventErrorKey({ hint: 'event_closed' })).toBe('evn_err_closed');
    expect(eventErrorKey({ hint: 'other' })).toBeNull();
    expect(eventErrorKey(null)).toBeNull();
  });

  it('toRow keeps the event and drops the card when on a tab', () => {
    const s = { amount: 10, jar: 'needs' as const, category: 'x', spentOn: '2026-12-01' };
    expect(toRow({ ...s, paidWith: 'c', tabId: 't', eventId: 'e' })).toMatchObject({
      tab_id: 't',
      paid_with: null,
      event_id: 'e',
    });
    expect(toRow(s).event_id).toBeNull();
  });

  it('parseBackup keeps spend_events when present and omits it otherwise', () => {
    const file = (data: object) =>
      JSON.stringify({ app: 'debt-free-tracker', version: 2, exported_at: 'x', data });
    const base = {
      settings: {},
      debts: [],
      debt_payments: [],
      investments: [],
      investment_payments: [],
      goals: [],
    };
    expect(parseBackup(file({ ...base, spend_events: [{ id: 'e' }] }))!.spend_events).toEqual([
      { id: 'e' },
    ]);
    expect(Object.keys(parseBackup(file(base))!)).not.toContain('spend_events');
  });
});
