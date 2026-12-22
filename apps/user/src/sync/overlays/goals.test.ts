import { describe, expect, it } from 'vitest';
import { goalRecord, type GoalRecord, type GoalRow } from '@dft/api';
import type { Op } from '../store';
import { applyGoalOp } from './goals';

const goalRow = (id: string, over: Partial<GoalRow> = {}): GoalRow => ({
  id,
  user_id: 'a',
  name: 'Goa trip',
  category: 'travel',
  monthly_amount: 5000,
  target_amount: 60000,
  start_month: '2026-10-01',
  already_saved: 0,
  need_by_month: null,
  savings_account: true,
  achieved: false,
  is_sample: false,
  note: null,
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
  label: { area: 'savings', title: 'Goa trip' },
  createdAt: '2026-12-20T10:00:00Z',
  status: 'pending',
  tries: 0,
});
const server: GoalRecord[] = [goalRecord(goalRow('g1'))];
const twice = (o: Op, list = server) => {
  const once = applyGoalOp(list, o);
  expect(applyGoalOp(once, o)).toEqual(once);
  return once;
};

describe('goals overlay', () => {
  it('goal.add shows the new goal with the database defaults, once', () => {
    const row = {
      name: 'Wedding gift',
      monthly_amount: 1000,
      target_amount: 10000,
      start_month: '2026-12-01',
    };
    const out = twice(op('goal.add', { id: 'g2', row }));
    expect(out).toHaveLength(2);
    expect(out[1]).toMatchObject({ id: 'g2', name: 'Wedding gift', cat: 'other', saved: 0 });
    expect(out[1]!.row).toMatchObject({ savings_account: true, achieved: false, note: null });
  });

  it('goal.update changes the row, done included', () => {
    expect(twice(op('goal.update', { id: 'g1', patch: { achieved: true } }))[0]!.done).toBe(true);
  });

  it('delete, then undoDelete puts it back', () => {
    const gone = twice(op('goal.delete', { id: 'g1' }));
    expect(gone).toEqual([]);
    expect(twice(op('goal.undoDelete', { id: 'g1', row: server[0]!.row }), gone)).toEqual(server);
  });
});
