import { describe, expect, it } from 'vitest';
import type { StatementProject } from '@dft/core';
import { ledgerRows, statementCsv, statementSheets } from './statementFiles';
import { statementPages } from './statementLayout';
import { statementDoc } from './statementDoc';

const project: StatementProject = {
  name: 'Cakes',
  rule: { mode: 'equal', restMode: 'equal' },
  partners: [{ id: 'a', name: 'Anu', sharePct: 100, fixedFee: 0 }],
  orders: Array.from({ length: 60 }, (_, i) => ({
    id: `o${i}`,
    ref: `INV-${i}`,
    date: '2026-12-05',
    delivery: null,
    customer: '=cmd',
    cancelled: false,
    gross: 100,
    discount: 0,
    total: 100,
    due: 100,
    lines: [],
  })),
  receipts: [{ orderId: 'o0', date: '2026-12-06', amount: 50, mode: 'upi' }],
  expenses: [
    {
      id: 'e',
      title: 'Flour',
      supplier: 'Mill',
      date: '2026-12-02',
      dueDate: null,
      amount: 30,
      category: 'materials',
      personal: false,
      pays: [],
    },
  ],
};
const span = { from: '2026-04-01', to: '2027-03-31' };

describe('statement files', () => {
  it('ledger: the nine columns, credit and debit, matching the basis', () => {
    const [head, ...rows] = ledgerRows(project, span, 'accrual');
    expect(head).toEqual([
      'Date',
      'Voucher/Invoice #',
      'Category',
      'Party Name',
      'Mode',
      'Credit/Debit',
      'Amount',
      'Tax/GST',
      'Notes',
    ]);
    expect(rows).toHaveLength(61);
    expect(rows[0]).toEqual(['2026-12-02', '', 'Materials', 'Mill', '', 'Debit', 30, '', 'Flour']);
    expect(ledgerRows(project, span, 'cash').slice(1)).toEqual([
      ['2026-12-06', 'INV-0', 'Sales', '=cmd', 'UPI', 'Credit', 50, '', ''],
    ]);
  });
  it('three sheets, and a CSV that keeps a formula-like name inert', () => {
    expect(statementSheets(project, span, 'accrual').map((s) => s.name)).toEqual([
      'Summary P&L',
      'Order Breakdown',
      'Raw Transaction Ledger',
    ]);
    expect(statementCsv(project, span, 'cash')).toContain("'=cmd");
  });
  it('the order sheet says when an item has no cost', () => {
    const p = {
      ...project,
      orders: [
        { ...project.orders[0]!, lines: [{ name: 'Cake', qty: 1, price: 100, cost: null }] },
      ],
    };
    const [head, row] = statementSheets(p, span, 'accrual')[1]!.rows;
    expect(head!.at(-1)).toBe('Notes');
    expect(row!.at(-1)).toBe('Item cost missing');
  });
  it('PDF pages: header row and footer on every page, all rows present', () => {
    const doc = statementDoc('orders', project, span, 'accrual', '2026-12-23', (k) => k, String);
    const pages = statementPages(doc, (s, size) => s.length * size * 0.5, '23 Dec 2026');
    expect(pages.length).toBeGreaterThan(1);
    const texts = pages.map((p) => p.flatMap((o) => (o.t === 'text' ? [o.s] : [])));
    for (const page of texts) {
      expect(page).toContain('Computer-generated statement — no signature required');
      expect(page).toContain('st_client');
    }
    expect(texts.flat().filter((s) => /^INV-\d+$/.test(s))).toHaveLength(60);
  });
});
