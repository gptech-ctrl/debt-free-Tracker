import { describe, expect, it } from 'vitest';
import type { Spend } from '@dft/core';
import type { Op } from '../store';
import { applySpendOp, inRange } from './spends';

const spend = (id: string, amount = 120): Spend => ({
  id,
  amount,
  jar: 'wants',
  category: 'tea',
  note: null,
  spentOn: '2026-12-20',
  paidWith: null,
  tabId: null,
  eventId: null,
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
  label: { area: 'spend', title: 'Tea' },
  createdAt: '2026-12-20T00:00:00Z',
  status: 'pending',
  tries: 0,
});

describe('spends overlay', () => {
  const server = [spend('s1', 50)];
  const add = op('spend.add', { spend: spend('n1') });

  it('spend.add appears once', () => {
    const out = applySpendOp(server, add);
    expect(out.map((x) => x.id)).toEqual(['n1', 's1']);
    expect(out[0]).toEqual(spend('n1'));
  });

  it('apply twice equals apply once', () => {
    const once = applySpendOp(server, add);
    expect(applySpendOp(once, add)).toEqual(once);
  });

  it('server row with same id is not doubled', () => {
    const landed = [spend('n1'), ...server];
    expect(applySpendOp(landed, add)).toEqual(landed);
  });

  it('spend.delete hides it', () => {
    expect(applySpendOp(server, op('spend.delete', { id: 's1' }))).toEqual([]);
  });

  it('spend.update replaces fields', () => {
    const { id: _id, ...input } = { ...spend('s1', 150), note: 'chai' };
    const out = applySpendOp(server, op('spend.update', { id: 's1', spend: input }));
    expect(out).toEqual([{ ...spend('s1', 150), note: 'chai' }]);
  });

  it('spend.undoDelete brings it back once', () => {
    const back = op('spend.undoDelete', { spend: spend('s2') });
    const out = applySpendOp(server, back);
    expect(out.map((x) => x.id)).toEqual(['s2', 's1']);
    expect(applySpendOp(out, back)).toEqual(out);
  });

  it('spend.update shows a spend newly in the list once', () => {
    const { id: _id, ...input } = { ...spend('s9'), eventId: 'e1' };
    const upd = op('spend.update', { id: 's9', spend: input });
    const out = applySpendOp(server, upd);
    expect(out.map((x) => x.id)).toEqual(['s9', 's1']);
    expect(applySpendOp(out, upd)).toEqual(out);
  });

  it('tab.delete and event.delete unlink their spends, as the server does', () => {
    const linked = [{ ...spend('s1'), tabId: 't1', eventId: 'e1' }];
    const out = applySpendOp(
      applySpendOp(linked, op('tab.delete', { id: 't1' })),
      op('event.delete', { id: 'e1' }),
    );
    expect(out).toEqual([spend('s1')]);
  });

  it('inRange keeps only what the query would return', () => {
    const s = { ...spend('s1'), eventId: 'e1' };
    expect(inRange(s, { from: '2026-12-20' })).toBe(true);
    expect(inRange(s, { from: '2026-12-21' })).toBe(false);
    expect(inRange(s, { eventId: 'e1' })).toBe(true);
    expect(inRange(s, { eventId: 'e2' })).toBe(false);
  });

  it('other kinds change nothing', () => {
    expect(applySpendOp(server, op('tab.save', {}))).toBe(server);
  });
});
