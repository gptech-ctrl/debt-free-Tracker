import { describe, expect, it } from 'vitest';
import { tabsFromRows, type TabRecord, type TabRow } from '@dft/api';
import type { Op } from '../store';
import { applyTabOp } from './tabs';

const tabRow = (id: string, over: Partial<TabRow> = {}): TabRow => ({
  id,
  user_id: 'a',
  shop: 'Ravi Paints',
  purpose: null,
  clear_by: null,
  opened_on: '2026-12-01',
  closed_at: null,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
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
  label: { area: 'tab', title: 'Ravi Paints' },
  createdAt: '2026-12-20T10:00:00Z',
  status: 'pending',
  tries: 0,
});
const spend = (id: string, amount: number, tabId: string | null) => ({
  id,
  amount,
  jar: 'needs' as const,
  category: 'other',
  note: 'Paint',
  spentOn: '2026-12-20',
  paidWith: null,
  tabId,
  eventId: null,
});
const draft = { shop: ' Lakshmi Stores ', purpose: '', clearBy: null };
const pay = (id: string, tabId: string, amount = 500) =>
  op('tabPayment.add', {
    id,
    draft: { tabId, amount, date: '2026-12-20', mode: 'upi', note: '' },
  });
const server: TabRecord[] = tabsFromRows(
  [tabRow('t1')],
  [
    {
      id: 'p1',
      user_id: 'a',
      amount: 1000,
      jar: 'needs',
      category: 'other',
      note: null,
      spent_on: '2026-12-02',
      paid_with: null,
      tab_id: 't1',
      event_id: null,
      split_expense_id: null,
      created_at: '2026-12-02T00:00:00Z',
      updated_at: '2026-12-02T00:00:00Z',
    },
  ],
  [],
);
const run = (ops: Op[], list = server) => ops.reduce(applyTabOp, list);
const twice = (o: Op, list = server) => {
  const once = applyTabOp(list, o);
  expect(applyTabOp(once, o)).toEqual(once);
  return once;
};

describe('tabs overlay', () => {
  it('tab.save new then tabPayment.add shows paid', () => {
    const out = run([
      op('tab.save', { id: 'n1', isNew: true, draft }),
      op('spend.add', { spend: spend('s1', 1200, 'n1') }),
      pay('y1', 'n1'),
    ]);
    const tab = out.find((x) => x.id === 'n1')!;
    expect(tab).toMatchObject({ shop: 'Lakshmi Stores', purpose: null, closed: false });
    expect(tab.openedOn).toBe('2026-12-20');
    expect(tab.summary).toMatchObject({ bought: 1200, paid: 500, due: 700 });
    expect(out.map((x) => x.id)).toEqual(['n1', 't1']);
  });

  it('tab.save is idempotent, new or edit', () => {
    expect(twice(op('tab.save', { id: 'n1', isNew: true, draft })).length).toBe(2);
    const edit = twice(op('tab.save', { id: 't1', isNew: false, draft }));
    expect(edit[0]).toMatchObject({ id: 't1', shop: 'Lakshmi Stores' });
    expect(edit[0]!.summary.bought).toBe(1000);
  });

  it('tab.setClosed closes and reopens, idempotently', () => {
    const closed = twice(op('tab.setClosed', { id: 't1', closed: true }));
    expect(closed[0]!.closed).toBe(true);
    expect(twice(op('tab.setClosed', { id: 't1', closed: false }), closed)[0]!.closed).toBe(false);
  });

  it('tab.delete removes it and its payments', () => {
    const withPay = run([pay('y1', 't1')]);
    expect(twice(op('tab.delete', { id: 't1' }), withPay)).toEqual([]);
  });

  it('tabPayment.add counts once; tabPayment.delete takes it off', () => {
    const paid = twice(pay('y1', 't1'));
    expect(paid[0]!.summary).toMatchObject({ paid: 500, due: 500 });
    expect(paid[0]!.payments[0]).toMatchObject({ id: 'y1', mode: 'upi', note: null });
    const off = twice(op('tabPayment.delete', { id: 'y1' }), paid);
    expect(off[0]!.summary).toMatchObject({ paid: 0, due: 1000 });
  });

  it('tabPayment.update changes the payment in place, idempotently', () => {
    const paid = twice(pay('y1', 't1'));
    const edit = op('tabPayment.update', {
      id: 'y1',
      draft: { amount: 800, date: '2026-12-21', mode: 'cash', note: ' Part ' },
    });
    const shown = twice(edit, paid);
    expect(shown[0]!.payments[0]).toMatchObject({
      id: 'y1',
      amount: 800,
      paid_on: '2026-12-21',
      mode: 'cash',
      note: 'Part',
    });
    expect(shown[0]!.summary).toMatchObject({ paid: 800, due: 200 });
  });

  it('an edited purchase stays the first purchase', () => {
    const added = twice(op('spend.add', { spend: spend('s1', 200, 't1') }));
    expect(added[0]!.firstPurchase).toMatchObject({ id: 'p1' });
    const { id: _id, ...input } = spend('p1', 1500, 't1');
    const edited = twice(op('spend.update', { id: 'p1', spend: input }), added);
    expect(edited[0]!.firstPurchase).toMatchObject({ id: 'p1', amount: 1500 });
    expect(edited[0]!.summary.bought).toBe(1700);
  });

  it('a payment to a tab not in the list is not shown', () => {
    expect(twice(pay('y1', 'gone'))).toEqual(server);
  });

  it('spend ops move purchases on and off tabs, idempotently', () => {
    const added = twice(op('spend.add', { spend: spend('s1', 200, 't1') }));
    expect(added[0]!.summary.bought).toBe(1200);
    const { id: _id, ...input } = spend('s1', 300, null);
    const moved = twice(op('spend.update', { id: 's1', spend: input }), added);
    expect(moved[0]!.summary.bought).toBe(1000);
    const back = twice(op('spend.undoDelete', { spend: spend('s2', 50, 't1') }));
    expect(back[0]!.summary.bought).toBe(1050);
    expect(twice(op('spend.delete', { id: 'p1' }))[0]!.summary.bought).toBe(0);
  });

  it('other kinds change nothing', () => {
    expect(applyTabOp(server, op('event.save', {}))).toBe(server);
  });
});
