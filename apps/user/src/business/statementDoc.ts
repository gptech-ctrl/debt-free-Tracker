/** A statement as KPIs and tables: the screen, the PDF and the files all draw this. */
import {
  cashFlow,
  categorySpend,
  gstSummary,
  partnerLedger,
  longDate,
  orderPnl,
  payables,
  projectPnl,
  receivables,
  type Basis,
  type ISODate,
  type Span,
  type StatementProject,
} from '@dft/core';
import type { Key, Vars } from '@dft/i18n';

export const STATEMENTS = [
  'pnl',
  'orders',
  'cash',
  'ar',
  'ap',
  'partners',
  'gst',
  'category',
] as const;
export type Statement = (typeof STATEMENTS)[number];
export type ReportType = 'summary' | Statement;

/** A number is money; anything else is shown as written. */
export type Cell = string | number;
export interface DocTable {
  title: string;
  head: string[];
  rows: Cell[][];
  total?: Cell[];
  /** Per row, what opens under it. */
  details?: string[][];
}
export interface StatementDoc {
  title: string;
  project: string;
  period: string;
  kpis: [string, Cell][];
  tables: DocTable[];
  note?: string;
}
export type Tr = (key: Key, vars?: Vars) => string;

const percent = (r: number | null) => (r == null ? '—' : `${Math.round(r * 1000) / 10}%`);
const add = (list: number[]) => list.reduce((a, x) => a + Math.round(x * 100), 0) / 100;

export function statementDoc(
  type: Statement,
  p: StatementProject,
  span: Span,
  basis: Basis,
  today: ISODate,
  t: Tr,
  money: (n: number) => string,
): StatementDoc {
  const cat = (c: string) => (c === 'sales' ? t('st_sales') : t(`bz_c_${c}` as Key));
  const mode = (m: string) => t(m === 'other' ? 'bz_c_other' : (`bz_m_${m}` as Key));
  const doc = (kpis: StatementDoc['kpis'], tables: DocTable[], period?: string): StatementDoc => ({
    title: t(`st_${type}`),
    project: p.name,
    period:
      period ??
      `${longDate(span.from)} – ${longDate(span.to)} · ${t(basis === 'cash' ? 'st_cash_b' : 'st_accrual_b')}`,
    kpis,
    tables,
  });
  const range = `${longDate(span.from)} – ${longDate(span.to)}`;

  switch (type) {
    case 'pnl': {
      const r = projectPnl(p, span, basis);
      const lines: Cell[][] = [
        [t('st_gross'), r.gross],
        [t('st_discounts'), r.discounts],
        [t('st_net_rev'), r.net],
        ...r.direct.map((c) => [`· ${cat(c.category)}`, c.amount]),
        [t('st_direct_total'), r.directTotal],
        [t('st_gross_profit'), r.grossProfit],
        [t('st_gross_margin'), percent(r.grossMargin)],
        ...r.overheads.map((c) => [`· ${cat(c.category)}`, c.amount]),
        [t('st_over_total'), r.overheadTotal],
        [t('st_net_profit'), r.netProfit],
        [t('st_net_margin'), percent(r.netMargin)],
      ];
      return doc(
        [
          [t('st_net_rev'), r.net],
          [t('st_gross_profit'), r.grossProfit],
          [t('st_net_profit'), r.netProfit],
          [t('st_net_margin'), percent(r.netMargin)],
        ],
        [
          { title: t('st_pnl'), head: [t('st_line'), t('st_amount')], rows: lines },
          {
            title: t('st_split'),
            head: [t('st_partner'), t('st_share')],
            rows: r.split.map((s) => [s.name, s.amount]),
          },
        ],
      );
    }
    case 'orders': {
      const rows = orderPnl(p, span, basis);
      const totals = [
        add(rows.map((r) => r.revenue)),
        add(rows.map((r) => r.direct)),
        add(rows.map((r) => r.profit)),
      ] as const;
      const table: DocTable = {
        title: t('st_orders_n'),
        head: [
          'st_order',
          'st_date',
          'st_client',
          'st_revenue',
          'st_costs',
          ...(p.gstOn ? ['st_taxes'] : []),
          'st_profit',
          'st_margin',
        ].map((k) => t(k as Key)),
        rows: rows.map((r) => [
          r.ref,
          longDate(r.date),
          r.client,
          r.revenue,
          r.direct,
          ...(p.gstOn ? [r.tax] : []),
          r.profit,
          `${percent(r.margin)}${r.missingCost ? ' *' : ''}`,
        ]),
        total: [
          t('st_total'),
          '',
          '',
          totals[0],
          totals[1],
          ...(p.gstOn ? [add(rows.map((r) => r.tax))] : []),
          totals[2],
          '',
        ],
        details: rows.map((r) => [
          ...r.items.map((l) => `${l.name} × ${l.qty}`),
          ...r.receipts.map((x) => t('st_received', { d: longDate(x.date), n: money(x.amount) })),
        ]),
      };
      const out = doc(
        [
          [t('st_orders_n'), String(rows.length)],
          [t('st_revenue'), totals[0]],
          [t('st_costs'), totals[1]],
          [t('st_profit'), totals[2]],
        ],
        [table],
      );
      if (rows.some((r) => r.missingCost)) out.note = t('st_cost_missing');
      return out;
    }
    case 'cash': {
      const r = cashFlow(p, span);
      const modes = [...new Set([...Object.keys(r.inByMode), ...Object.keys(r.outByMode)])];
      return doc(
        [
          [t('st_money_in'), r.in],
          [t('st_money_out'), r.out],
          [t('st_net'), r.net],
        ],
        [
          {
            title: t('st_by_mode'),
            head: [t('st_mode'), t('st_in'), t('st_out')],
            rows: modes.map((m) => [mode(m), r.inByMode[m] ?? 0, r.outByMode[m] ?? 0]),
            total: [t('st_total'), r.in, r.out],
          },
          {
            title: t('st_entries'),
            head: ['st_date', 'st_party', 'st_for', 'st_mode', 'st_in', 'st_out'].map((k) =>
              t(k as Key),
            ),
            rows: r.entries.map((e) => [
              longDate(e.date),
              e.party,
              e.ref,
              mode(e.mode),
              e.dir === 'in' ? e.amount : '',
              e.dir === 'out' ? e.amount : '',
            ]),
          },
        ],
        range,
      );
    }
    case 'ar': {
      const r = receivables(p, today);
      const total = add(r.rows.map((x) => x.due));
      const buckets = ['current', 'd30', 'd60', 'older'] as const;
      return doc(
        [
          [t('st_owed_you'), total],
          [t('st_overdue'), add([total, -r.buckets.current])],
        ],
        [
          {
            title: t('st_by_age'),
            head: [t('st_age'), t('st_amount')],
            rows: buckets.map((b) => [t(`st_${b}`), r.buckets[b]]),
            total: [t('st_total'), total],
          },
          {
            title: t('st_unpaid_orders'),
            head: ['st_order', 'st_client', 'st_delivery_date', 'st_days', 'st_due'].map((k) =>
              t(k as Key),
            ),
            rows: r.rows.map((x) => [
              x.ref,
              x.client,
              longDate(x.date),
              String(Math.max(0, x.days)),
              x.due,
            ]),
          },
        ],
        t('st_asof', { d: longDate(today) }),
      );
    }
    case 'ap': {
      const r = payables(p, span);
      const total = add(r.owed.map((x) => x.left));
      return doc(
        [[t('st_you_owe'), total]],
        [
          {
            title: t('st_to_pay'),
            head: [
              'st_supplier',
              'st_bill',
              'st_date',
              'st_due_date',
              'st_amount',
              'st_paid',
              'st_left',
            ].map((k) => t(k as Key)),
            rows: r.owed.map((x) => [
              x.party,
              x.title,
              longDate(x.date),
              x.dueDate ? longDate(x.dueDate) : '—',
              x.amount,
              x.paid,
              x.left,
            ]),
          },
          {
            title: t('st_vendors'),
            head: ['st_supplier', 'st_billed', 'st_paid', 'st_left'].map((k) => t(k as Key)),
            rows: r.vendors.map((v) => [v.party, v.billed, v.paid, v.left]),
          },
        ],
        range,
      );
    }
    case 'partners': {
      const rows = partnerLedger(p, span, basis);
      const total = (of: (r: (typeof rows)[number]) => number) => add(rows.map(of));
      const sums = [
        total((r) => r.capital),
        total((r) => r.paidExpenses),
        total((r) => r.drawings),
        total((r) => r.profitShare),
      ] as const;
      return doc(
        [
          [t('bz_k_capital'), sums[0]],
          [t('bz_k_drawing'), sums[2]],
        ],
        [
          {
            title: t('st_partners'),
            head: ['st_partner', 'bz_k_capital', 'st_paid_self', 'bz_k_drawing', 'st_share'].map(
              (k) => t(k as Key),
            ),
            rows: rows.map((r) => [r.name, r.capital, r.paidExpenses, r.drawings, r.profitShare]),
            total: [t('st_total'), ...sums],
          },
        ],
      );
    }
    case 'gst': {
      const r = gstSummary(p, span, basis);
      return doc(
        [
          [t('st_output'), r.output],
          [t('st_input'), r.input],
          [t('st_payable'), r.payable],
        ],
        [
          {
            title: t('st_gst'),
            head: ['st_date', 'st_for', 'st_party', 'st_taxable', 'st_out_tax', 'st_in_tax'].map(
              (k) => t(k as Key),
            ),
            rows: r.rows.map((x) => [
              longDate(x.date),
              x.ref,
              x.party,
              x.taxable,
              x.dir === 'output' ? x.tax : '',
              x.dir === 'input' ? x.tax : '',
            ]),
            total: [t('st_total'), '', '', '', r.output, r.input],
          },
        ],
      );
    }
    case 'category': {
      const rows = categorySpend(p, span, basis);
      const total = add(rows.map((r) => r.amount));
      return doc(
        [[t('st_spent'), total]],
        [
          {
            title: t('st_by_category'),
            head: [t('st_category_h'), t('st_amount')],
            rows: rows.map((r) => [cat(r.category), r.amount]),
            total: [t('st_total'), total],
          },
        ],
      );
    }
  }
}
