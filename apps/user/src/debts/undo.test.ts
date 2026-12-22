import { describe, expect, it } from 'vitest';
import { debtRecord, type DebtPaymentRow, type DebtRow } from '@dft/api';
import type { Op } from '../sync/store';
import { restorable } from './undo';

const row = { id: 'd1', name: 'Simpl', balance: 10000, closed: false, notes: null } as DebtRow;
const pay = (id: string) =>
  ({
    id,
    debt_id: 'd1',
    amount: 100,
    principal_part: 100,
    paid_on: '2026-12-01',
  }) as DebtPaymentRow;
const op = (id: string, status: Op['status']) =>
  ({ id: `op-${id}`, rows: [id, 'd1'], status }) as Op;

describe('debt undo', () => {
  it('Undo after a delete leaves out payments that could not sync, and their effect', () => {
    const d = debtRecord(row, [pay('p1'), pay('p2'), pay('p3'), pay('p4')]);
    const ops = [
      op('p2', 'refused'),
      op('p3', 'conflict'),
      op('p4', 'blocked'),
      op('p1', 'pending'),
    ];
    const back = restorable(d, ops);
    expect(back.paymentRows.map((p) => p.id)).toEqual(['p1']);
    expect(back.balance).toBe(10300);
    expect(restorable(d, [op('p1', 'pending')])).toBe(d);
  });
});
