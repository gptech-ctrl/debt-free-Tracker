import { describe, expect, it } from 'vitest';
import { projectFromRows, type ProjectRows } from '@dft/api';
import { statementProject } from './statementData';

const rows = {
  project: { id: 'p', name: 'Cakes', split_mode: 'equal', rest_mode: 'equal', currency: 'INR' },
  partners: [{ id: 'a', display_name: ' Anu ', share_pct: 100, fixed_fee: 0, user_id: 'u' }],
  products: [],
  expenses: [],
  billPayments: [],
  orders: [
    {
      id: '1234567890',
      customer_name: 'Meera',
      order_date: '2026-12-05',
      delivery_date: null,
      status: 'to_make',
      discount: 100,
      delivery_charge: 50,
    },
    { id: 'abcdefgh', customer_name: 'Ben', order_date: '2026-12-06', status: 'cancelled' },
  ],
  lines: [
    { order_id: '1234567890', name: 'Cake', qty: 2, unit_price: 500, unit_cost: 200, sort: 0 },
  ],
  payments: [],
  payouts: [],
  invoices: [
    { order_id: '1234567890', kind: 'invoice', number: 'INV-1', replaced_by: 'x', created_at: '1' },
    {
      order_id: '1234567890',
      kind: 'invoice',
      number: 'INV-2',
      replaced_by: null,
      created_at: '2',
    },
  ],
  activity: [],
  business: null,
} as unknown as ProjectRows;

describe('statementProject', () => {
  it('takes the live invoice number, else a short id; gross includes delivery', () => {
    const p = statementProject(projectFromRows(rows, 'u'));
    expect(p.partners[0]!.name).toBe('Anu');
    expect(p.orders.map((o) => [o.ref, o.gross, o.total, o.cancelled]).sort()).toEqual([
      ['#abcdef', 0, 0, true],
      ['INV-2', 1050, 950, false],
    ]);
  });
});
