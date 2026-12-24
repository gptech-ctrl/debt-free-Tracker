/** The business report as A4 pages of draw operations (English, like invoices). Pure. */
import {
  A4,
  longDate,
  wrapText,
  type BizReport,
  type DrawOp,
  type Measure,
  type Period,
} from '@dft/core';

export interface ReportDoc {
  report: BizReport;
  period: Period;
  /** The picked people, or null for all partners. */
  names: readonly string[] | null;
  /** "20 Dec 2026" */
  made: string;
}

const M = 44;
const BOTTOM = A4.h - 40;
const INK = '#0a1233';
const MUTE = '#5d5a66';
const LINE = '#e4e4ea';
const SIZE = 8.5;
const LH = 11;
const num = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const shortDate = (s: string) => longDate(s).replace(/ \d{4}$/, '');

// Project, Dates, Status, Partners, then money columns (right aligned).
const COLS = [
  { h: 'Project', w: 122 },
  { h: 'Dates', w: 66 },
  { h: 'Status', w: 44 },
  { h: 'Partners', w: 83 },
  { h: 'Income', w: 48, right: true },
  { h: 'Expense', w: 48, right: true },
  { h: 'Profit', w: 48, right: true },
  { h: 'To pay', w: 48, right: true },
] as const;

export function reportPages(
  d: ReportDoc,
  measure: Measure,
  money: (n: number) => string,
): DrawOp[][] {
  const pages: DrawOp[][] = [[]];
  let ops = pages[0]!;
  const text = (x: number, y: number, s: string, o: Partial<Extract<DrawOp, { t: 'text' }>> = {}) =>
    ops.push({ t: 'text', x, y, s, size: SIZE, weight: 400, font: 'sans', color: INK, ...o });
  const line = (y: number, color = LINE) =>
    ops.push({ t: 'line', x1: M, y1: y, x2: A4.w - M, y2: y, color, width: 0.8 });
  const r = d.report;
  const who = d.names?.join(', ');

  // ---------------------------------------------------------------- title, period, KPIs
  let y = M + 18;
  const title = who ? `Partner statement: ${who}` : 'Business report: all partners';
  for (const l of wrapText(title, A4.w - 2 * M, 18, measure, 600, 'serif')) {
    text(M, y, l, { size: 18, weight: 600, font: 'serif' });
    y += 22;
  }
  text(M, y, `${d.period.label} · ${longDate(d.period.from)} – ${longDate(d.period.to)}`, {
    size: 10,
    color: MUTE,
  });
  y += 22;
  const kpis: [string, string][] = [
    ['Projects', String(r.totals.projects)],
    ['Received', money(r.totals.income)],
    ['Expenses', money(r.totals.expense)],
    ['Profit', money(r.totals.profit)],
  ];
  if (r.totals.gst) kpis.push(['GST to pay', money(r.totals.gst)]);
  if (r.totals.share != null) kpis.push([`${who}'s share`, money(r.totals.share)]);
  const kw = (A4.w - 2 * M - (kpis.length - 1) * 8) / kpis.length;
  kpis.forEach(([k, v], i) => {
    const x = M + i * (kw + 8);
    ops.push({ t: 'rect', x, y, w: kw, h: 44, fill: '#f6f6f8', r: 6 });
    text(x + 8, y + 15, wrapText(k, kw - 16, 8, measure)[0] ?? k, { size: 8, color: MUTE });
    text(x + 8, y + 33, v, { size: 11.5, weight: 600 });
  });
  y += 64;

  // ---------------------------------------------------------------- table
  const header = () => {
    let x = M;
    for (const c of COLS) {
      text('right' in c ? x + c.w - 4 : x, y, c.h, {
        size: 8,
        weight: 600,
        color: MUTE,
        align: 'right' in c ? 'right' : 'left',
      });
      x += c.w;
    }
    y += 6;
    line(y, INK);
    y += 13;
  };
  const newPage = () => {
    ops = [];
    pages.push(ops);
    y = M + 10;
    header();
  };
  header();
  for (const row of r.rows) {
    const cells = [
      wrapText(row.name, COLS[0].w - 6, SIZE, measure),
      [`${shortDate(row.from)} – ${row.to ? shortDate(row.to) : ''}`],
      [row.status === 'settled' ? 'Settled' : 'Active'],
      wrapText(row.partners.join(', '), COLS[3].w - 6, SIZE, measure),
      [num.format(row.income)],
      [num.format(row.expense)],
      [num.format(row.profit)],
      [num.format(row.toPay)],
    ];
    const h = Math.max(...cells.map((c) => c.length)) * LH + 7;
    if (y + h > BOTTOM) newPage();
    let x = M;
    cells.forEach((lines, i) => {
      const c = COLS[i]!;
      lines.forEach((l, j) =>
        text('right' in c ? x + c.w - 4 : x, y + j * LH, l, {
          align: 'right' in c ? 'right' : 'left',
          color: i === 1 || i === 2 ? MUTE : INK,
        }),
      );
      x += c.w;
    });
    y += h - LH;
    line(y);
    y += LH + 2;
  }

  // ---------------------------------------------------------------- total + footnote
  const sym = money(0).replace(/[\d.,\s]/g, '');
  const note = [
    'Profit = money received − all expenses (including bills still to pay).',
    `Made with Debt-free on ${d.made}.`,
    d.names ? 'Other projects are not included.' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const noteLines = wrapText(note, A4.w - 2 * M, 8, measure);
  if (y + 20 + noteLines.length * 11 + 20 > BOTTOM) newPage();
  const tot = [r.totals.income, r.totals.expense, r.totals.profit, r.totals.toPay];
  text(M, y, sym ? `Total (${sym})` : 'Total', { weight: 600 });
  let x = M + COLS.slice(0, 4).reduce((a, c) => a + c.w, 0);
  tot.forEach((v, i) => {
    const w = COLS[4 + i]!.w;
    text(x + w - 4, y, num.format(v), { weight: 600, align: 'right' });
    x += w;
  });
  y += 24;
  for (const l of noteLines) {
    text(M, y, l, { size: 8, color: MUTE });
    y += 11;
  }
  return pages;
}
