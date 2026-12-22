import { describe, expect, it } from 'vitest';
import { splitGroupsFromRows, type ExpenseDraft, type GroupRecord } from '@dft/api';
import type { Op } from '../store';
import { applySplitOp } from './split';

const at = '2026-12-01T00:00:00Z';
const member = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  group_id: 'g1',
  user_id: null as string | null,
  display_name: id,
  invite_email: null,
  invite_phone: null,
  role: 'member',
  joined_at: null,
  created_at: at,
  updated_at: at,
  ...over,
});
const server: GroupRecord[] = splitGroupsFromRows(
  {
    groups: [
      {
        id: 'g1',
        name: 'Goa trip',
        created_by: 'a',
        is_sample: false,
        created_at: at,
        updated_at: at,
        locked_at: null,
      },
    ],
    members: [member('m1', { user_id: 'a', role: 'owner' }), member('m2'), member('m3')],
    expenses: [
      {
        id: 'e1',
        group_id: 'g1',
        title: 'Hotel',
        amount: 3000,
        paid_by: 'm1',
        spent_on: '2026-12-02',
        category: 'stay',
        mode: 'equal',
        note: null,
        created_by: 'a',
        created_at: at,
        updated_at: at,
      },
    ],
    shares: ['m1', 'm2', 'm3'].map((m) => ({
      expense_id: 'e1',
      member_id: m,
      value: 1,
      share_amount: 1000,
      created_at: at,
      updated_at: at,
    })),
    settlements: [],
  },
  'a',
);

let seq = 0;
const op = (kind: string, payload: unknown, o: Partial<Op> = {}): Op => ({
  id: `op${++seq}`,
  uid: 'a',
  seq,
  kind,
  payload,
  base: null,
  rows: [],
  creates: [],
  needs: [],
  label: { area: 'split', title: 'x' },
  createdAt: '2026-12-20T10:00:00Z',
  status: 'pending',
  tries: 0,
  ...o,
});
const draft = (over: Partial<ExpenseDraft> = {}): ExpenseDraft => ({
  title: ' Dinner ',
  amount: 900,
  paidBy: 'm1',
  date: '2026-12-20',
  category: 'food',
  mode: 'equal',
  parts: { m1: 1, m2: 1, m3: 1 },
  ...over,
});
const twice = (o: Op, list = server) => {
  const once = applySplitOp(list, o);
  expect(applySplitOp(once, o)).toEqual(once);
  return once;
};

describe('split overlay', () => {
  it('group created offline shows with me as owner (ownerMember id)', () => {
    const o = op(
      'split.group.save',
      {
        id: 'g2',
        name: ' Flat 4B ',
        ownerMember: 'm9',
        members: [{ id: 'm10', name: 'Arjun', invite: '' }],
        removed: [],
      },
      { creates: ['g2', 'm9', 'm10'] },
    );
    const g = twice(o).find((x) => x.id === 'g2')!;
    expect(g).toMatchObject({ name: 'Flat 4B', me: 'm9', isOwner: true, locked: false });
    expect(g.members.map((m) => [m.id, m.role, m.user_id])).toEqual([
      ['m9', 'owner', 'a'],
      ['m10', 'member', null],
    ]);
  });

  it('an edit of a group not on the list does not bring it back', () => {
    const o = op('split.group.save', {
      id: 'gone',
      name: 'Old',
      ownerMember: 'm0',
      members: [],
      removed: [],
    });
    expect(applySplitOp(server, o)).toEqual(server);
  });

  it('a group edit renames, adds and removes members, keeping the version it started from', () => {
    const o = op('split.group.save', {
      id: 'g1',
      name: 'Goa 2027',
      ownerMember: 'm1',
      members: [
        { id: 'm2', name: 'Ravi', invite: 'ravi@example.com' },
        { id: 'm4', name: 'Anu', invite: '' },
      ],
      removed: ['m3'],
    });
    const g = twice(o)[0]!;
    expect(g.name).toBe('Goa 2027');
    expect(g.row.updated_at).toBe(at);
    expect(g.members.map((m) => [m.id, m.display_name])).toEqual([
      ['m1', 'm1'],
      ['m2', 'Ravi'],
      ['m4', 'Anu'],
    ]);
    expect(g.members[1]!.invite_email).toBe('ravi@example.com');
  });

  it('expense shares are applied once', () => {
    const o = op('split.expense.save', {
      id: 'e2',
      groupId: 'g1',
      memberIds: ['m1', 'm2', 'm3'],
      draft: draft(),
    });
    const g = twice(o)[0]!;
    const e = g.expenses.find((x) => x.id === 'e2')!;
    expect(e).toMatchObject({ title: 'Dinner', amount: 900, paid_by: 'm1', note: null });
    expect(e.shares).toHaveLength(3);
    expect(e.parts).toEqual({ m1: 1, m2: 1, m3: 1 });
    // I paid 3,900 and owe 1,300 of it.
    expect(g.balances.m1).toBe(2600);
  });

  it('an expense edit replaces its shares and keeps its version', () => {
    const o = op('split.expense.save', {
      id: 'e1',
      groupId: 'g1',
      memberIds: ['m1', 'm2', 'm3'],
      draft: draft({ title: 'Resort', amount: 2000, parts: { m1: 1, m2: 1, m3: 0 } }),
    });
    const e = twice(o)[0]!.expenses[0]!;
    expect(e).toMatchObject({ title: 'Resort', amount: 2000, updated_at: at });
    expect(e.shares.map((s) => [s.member_id, s.share_amount])).toEqual([
      ['m1', 1000],
      ['m2', 1000],
    ]);
  });

  it('an expense note shows, and stays when the edit carries none', () => {
    const save = (over: Partial<ExpenseDraft>) =>
      op('split.expense.save', { id: 'e1', groupId: 'g1', memberIds: ['m1'], draft: draft(over) });
    const noted = twice(save({ note: ' For Amma ' }));
    expect(noted[0]!.expenses[0]!.note).toBe('For Amma');
    expect(twice(save({}), noted)[0]!.expenses[0]!.note).toBe('For Amma');
    expect(twice(save({ note: null }), noted)[0]!.expenses[0]!.note).toBeNull();
  });

  it('deletes an expense, and a payment is added, edited and deleted', () => {
    const del = op('split.expense.delete', { id: 'e1', groupId: 'g1' });
    expect(twice(del)[0]!.expenses).toEqual([]);
    const add = op('split.settlement.save', {
      id: 's1',
      isNew: true,
      groupId: 'g1',
      draft: { from: 'm2', to: 'm1', amount: 500, date: '2026-12-20' },
    });
    const withPay = twice(add);
    expect(withPay[0]!.settlements).toMatchObject([{ id: 's1', amount: 500, from_member: 'm2' }]);
    expect(withPay[0]!.balances.m2).toBe(-500);
    const edit = op('split.settlement.save', {
      id: 's1',
      isNew: false,
      groupId: 'g1',
      draft: { from: 'm2', to: 'm1', amount: 800, date: '2026-12-21' },
    });
    expect(twice(edit, withPay)[0]!.settlements[0]).toMatchObject({ amount: 800 });
    const gone = op('split.settlement.delete', { id: 's1', groupId: 'g1' });
    expect(twice(gone, withPay)[0]!.settlements).toEqual([]);
  });

  it('deletes a group', () => {
    expect(twice(op('split.group.delete', { id: 'g1' }))).toEqual([]);
  });
});
