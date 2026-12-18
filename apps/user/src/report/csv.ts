import type { MonthlyReport } from '@dft/core';
import type { Key } from '@dft/i18n';

const cell = (v: string | number) => {
  // A name starting with = + - @ (or a tab/CR) would run as a formula in a spreadsheet app.
  const s = typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const num = (n: number) => Math.round(n * 100) / 100;

/**
 * The report as CSV: one "Section,Item,Amount" row per figure. Starts with a byte-order mark
 * so spreadsheet apps read ₹ and Malayalam correctly.
 */
export function reportCsv(
  r: MonthlyReport,
  t: (k: Key) => string,
  names: { category: (c: string) => string; source: (id: string | null, name: string) => string },
): string {
  const rows: (string | number)[][] = [[t('rp_c_section'), t('rp_c_item'), t('rp_c_amount')]];
  const sum = t('rp_c_summary');
  rows.push(
    [sum, t('rp_income'), num(r.income)],
    [sum, t('rp_spent'), num(r.spent)],
    [sum, t('rp_saved'), num(r.saved)],
    [sum, t('rp_debt'), num(r.debtPaid)],
    [sum, t('rp_left'), num(r.leftOver)],
    [sum, t('rp_owed'), num(r.owedNow)],
  );
  for (const o of r.otherSources) rows.push([t('rp_other'), o.source, num(o.amount)]);
  for (const c of r.byCategory)
    rows.push([t('rp_cats_h'), names.category(c.category), num(c.amount)]);
  for (const s of r.bySource)
    rows.push([t('sp_paid_from'), names.source(s.id, s.name), num(s.amount)]);
  return '\ufeff' + rows.map((row) => row.map(cell).join(',')).join('\n') + '\n';
}
