import { describe, expect, it } from 'vitest';
import type { MonthlyReport } from '@dft/core';
import { reportCsv } from './csv';

const r: MonthlyReport = {
  month: '2026-12',
  income: 30000,
  otherIncome: 0,
  otherSources: [],
  spent: 300,
  byJar: { needs: 100, wants: 200, savings: 0 },
  byCategory: [
    { category: 'fund:a', amount: 100 },
    { category: 'x', amount: 200 },
  ],
  saved: 0,
  debtPaid: 0,
  leftOver: 29700,
  bySource: [{ id: 'c1', name: '@SUM(1+1)', amount: 300 }],
  owedNow: 0,
};

describe('reportCsv', () => {
  it('stops names typed by the user from running as spreadsheet formulas', () => {
    const csv = reportCsv(r, (k) => k, {
      category: (c) => (c === 'x' ? '=HYPERLINK("http://x","Click")' : '+cmd'),
      source: (_id, name) => name,
    });
    const lines = csv.slice(1).trim().split('\n');
    expect(lines).toContain(`rp_cats_h,"'=HYPERLINK(""http://x"",""Click"")",200`);
    expect(lines).toContain(`rp_cats_h,'+cmd,100`);
    expect(lines).toContain(`sp_paid_from,'@SUM(1+1),300`);
    // Numbers, including negative ones, stay numbers.
    expect(lines).toContain('rp_c_summary,rp_left,29700');
    const neg = reportCsv({ ...r, leftOver: -300 }, (k) => k, {
      category: (c) => c,
      source: (_i, n) => n,
    });
    expect(neg).toContain('rp_c_summary,rp_left,-300\n');
  });
  it('lists other income by source, with names guarded like the rest', () => {
    const csv = reportCsv(
      { ...r, otherIncome: 3500, otherSources: [{ source: '=Plum cake', amount: 3500 }] },
      (k) => k,
      { category: (c) => c, source: (_i, n) => n },
    );
    expect(csv).toContain("rp_other,'=Plum cake,3500\n");
  });
});
