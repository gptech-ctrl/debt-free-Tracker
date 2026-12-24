/** The statement's ledger, Excel sheets, CSV and file names (English, like the other reports). */
import {
  cashFlow,
  expenseTax,
  orderPnl,
  toCsv,
  type Basis,
  type Sheet,
  type Span,
  type StatementProject,
} from '@dft/core';
import { t as translate } from '@dft/i18n';
import { statementDoc, type Cell, type Tr } from './statementDoc';

export const english: Tr = (key, vars) => translate('en', key, vars);

const category = (c: string) => english(c === 'sales' ? 'st_sales' : (`bz_c_${c}` as never));
const modeName = (m: string | null) => (!m || m === 'other' ? '' : english(`bz_m_${m}` as never));

const HEAD = [
  'Date',
  'Voucher/Invoice #',
  'Category',
  'Party Name',
  'Mode',
  'Credit/Debit',
  'Amount',
  'Tax/GST',
  'Notes',
];

/** Every transaction behind the figures: accrual by order and bill date, cash by the day paid. */
export function ledgerRows(p: StatementProject, span: Span, basis: Basis): Cell[][] {
  const rows: Cell[][] =
    basis === 'cash'
      ? cashFlow(p, span).entries.map((e) => [
          e.date,
          e.dir === 'in' ? e.ref : '',
          category(e.category),
          e.party,
          modeName(e.mode),
          e.dir === 'in' ? 'Credit' : 'Debit',
          e.amount,
          e.tax || '',
          e.dir === 'in' ? '' : e.ref,
        ])
      : [
          ...p.orders
            .filter((o) => !o.cancelled && o.date >= span.from && o.date <= span.to)
            .map((o) => [
              o.date,
              o.ref,
              category('sales'),
              o.customer,
              '',
              'Credit',
              o.total,
              (p.gstOn && o.invoice?.tax) || '',
              '',
            ]),
          ...p.expenses
            .filter((e) => !e.personal && e.date >= span.from && e.date <= span.to)
            .map((e) => [
              e.date,
              '',
              category(e.category),
              e.supplier.trim() || e.title,
              '',
              'Debit',
              e.amount,
              expenseTax(p, e) || '',
              e.title,
            ]),
        ].sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return [HEAD, ...rows];
}

export function statementSheets(p: StatementProject, span: Span, basis: Basis): Sheet[] {
  const money = (n: number) => String(n);
  const pnl = statementDoc('pnl', p, span, basis, span.to, english, money);
  return [
    {
      name: 'Summary P&L',
      rows: [[pnl.project, pnl.period], ...pnl.tables.flatMap((t) => [[], t.head, ...t.rows])],
    },
    {
      name: 'Order Breakdown',
      rows: [
        [
          'Order / invoice',
          'Date',
          'Client',
          'Revenue',
          'Direct costs',
          'Profit',
          'Margin %',
          'Notes',
          ...(p.gstOn ? ['Taxes'] : []),
        ],
        ...orderPnl(p, span, basis).map((o) => [
          o.ref,
          o.date,
          o.client,
          o.revenue,
          o.direct,
          o.profit,
          o.margin == null ? '' : Math.round(o.margin * 1000) / 10,
          o.missingCost ? 'Item cost missing' : '',
          ...(p.gstOn ? [o.tax] : []),
        ]),
      ],
    },
    { name: 'Raw Transaction Ledger', rows: ledgerRows(p, span, basis) },
  ];
}

export const statementCsv = (p: StatementProject, span: Span, basis: Basis) =>
  toCsv(ledgerRows(p, span, basis));

/** "plum-cakes-pnl-2026-04-01-to-2027-03-31.pdf" */
export function statementName(p: StatementProject, type: string, span: Span, ext: string) {
  const name = p.name
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${name || 'project'}-${type}-${span.from}-to-${span.to}.${ext}`;
}
