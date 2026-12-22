/** An event as a CSV and as A4 pages (English, like invoices). Pure. */
import {
  A4,
  eventSummary,
  longDate,
  toCsv,
  wrapText,
  type DrawOp,
  type EventKind,
  type ISODate,
  type Measure,
  type Spend,
  type SpendEvent,
} from '@dft/core';

export interface EventNames {
  /** A category key (or `fund:<id>`) as a label. */
  cat(c: string): string;
  /** '' / `card:<id>` / `tab:<id>` as a label. */
  paid(key: string): string;
}

const KIND_EN: Record<EventKind, string> = {
  medical: 'Medical',
  wedding: 'Wedding',
  travel: 'Travel',
  home_repair: 'Home repair',
  education: 'Education',
  festival: 'Festival',
  other: 'Others',
};
const JAR_EN = { needs: 'Needs', wants: 'Wants', savings: 'Savings' } as const;

const paidKey = (s: Spend): string =>
  s.tabId ? `tab:${s.tabId}` : s.paidWith ? `card:${s.paidWith}` : '';

/** Newest first; same day keeps the given order. */
const newestFirst = (spends: readonly Spend[]) =>
  spends
    .map((s, i) => [s, i] as const)
    .sort((a, b) =>
      a[0].spentOn < b[0].spentOn ? 1 : a[0].spentOn > b[0].spentOn ? -1 : a[1] - b[1],
    )
    .map(([s]) => s);

/** Date, Note, Category, Jar, Paid from, Amount; newest first, then a Total row. */
export function eventCsv(e: SpendEvent, spends: readonly Spend[], names: EventNames): string {
  const mine = newestFirst(spends.filter((s) => s.eventId === e.id));
  const rows: (string | number)[][] = [['Date', 'Note', 'Category', 'Jar', 'Paid from', 'Amount']];
  for (const s of mine)
    rows.push([
      s.spentOn,
      s.note ?? '',
      names.cat(s.category),
      JAR_EN[s.jar],
      names.paid(paidKey(s)),
      s.amount,
    ]);
  rows.push(['Total', '', '', '', '', eventSummary(e, spends).spent]);
  return toCsv(rows);
}

/** "event-goa-trip-2026-12-22.csv" */
export function eventFileName(e: Pick<SpendEvent, 'name'>, ext: 'csv' | 'pdf', today: ISODate) {
  const slug = e.name
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
  return `event-${slug || 'event'}-${today}.${ext}`;
}

export interface EventDoc {
  event: SpendEvent;
  spends: readonly Spend[];
  names: EventNames;
  /** Formats an amount in the user's currency. */
  money: (n: number) => string;
  /** "22 Dec 2026" */
  made: string;
}

const M = 44;
const BOTTOM = A4.h - 40;
const INK = '#14110f';
const MUTE = '#5d5a66';
const LINE = '#e4e4ea';
const SIZE = 8.5;
const ROW = 13;
const num = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const shortDate = (s: string) => longDate(s).replace(/ \d{4}$/, '');

const COLS = [
  { h: 'Date', w: 46 },
  { h: 'Note', w: 195 },
  { h: 'Category', w: 100 },
  { h: 'Paid from', w: 110 },
  { h: 'Amount', w: 60, right: true },
] as const;

export function eventPages(d: EventDoc, measure: Measure): DrawOp[][] {
  const pages: DrawOp[][] = [[]];
  let ops = pages[0]!;
  const text = (x: number, y: number, s: string, o: Partial<Extract<DrawOp, { t: 'text' }>> = {}) =>
    ops.push({ t: 'text', x, y, s, size: SIZE, weight: 400, font: 'sans', color: INK, ...o });
  const line = (y: number, color = LINE) =>
    ops.push({ t: 'line', x1: M, y1: y, x2: A4.w - M, y2: y, color, width: 0.8 });
  const fit = (s: string, w: number) => {
    const first = wrapText(s, w, SIZE, measure)[0] ?? '';
    return first === s ? s : `${first.replace(/\s+$/, '')}…`;
  };
  const e = d.event;
  const sum = eventSummary(e, d.spends);
  const mine = newestFirst(d.spends.filter((s) => s.eventId === e.id));

  // ---------------------------------------------------------------- title, dates, KPIs
  let y = M + 18;
  for (const l of wrapText(e.name, A4.w - 2 * M, 18, measure, 600, 'serif')) {
    text(M, y, l, { size: 18, weight: 600, font: 'serif' });
    y += 22;
  }
  const from = e.startDate;
  const range = e.endDate ? `${longDate(from)} – ${longDate(e.endDate)}` : `From ${longDate(from)}`;
  text(
    M,
    y,
    `${KIND_EN[e.kind]} · ${range} · ${sum.count} ${sum.count === 1 ? 'spend' : 'spends'}`,
    {
      size: 10,
      color: MUTE,
    },
  );
  y += 22;
  const kpis: [string, string][] = [['Spent', d.money(sum.spent)]];
  if (sum.left !== null) {
    kpis.push(['Budget', d.money(e.budget as number)]);
    kpis.push([sum.left < 0 ? 'Over' : 'Left', d.money(Math.abs(sum.left))]);
  } else kpis.push(['Spends', String(sum.count)]);
  const kw = (A4.w - 2 * M - (kpis.length - 1) * 8) / kpis.length;
  kpis.forEach(([k, v], i) => {
    const x = M + i * (kw + 8);
    ops.push({ t: 'rect', x, y, w: kw, h: 44, fill: '#f6f6f8', r: 6 });
    text(x + 8, y + 15, k, { size: 8, color: MUTE });
    text(x + 8, y + 33, v, { size: 11.5, weight: 600 });
  });
  y += 64;

  // ---------------------------------------------------------------- by category | paid from
  const half = (A4.w - 2 * M - 20) / 2;
  const block = (x: number, title: string, rows: [string, number][]) => {
    text(x, y, title, { size: 8, weight: 600, color: MUTE });
    rows.forEach(([k, v], i) => {
      const yy = y + 14 + i * ROW;
      text(x, yy, fit(k, half - 70));
      text(x + half, yy, d.money(v), { align: 'right' });
    });
  };
  const cats: [string, number][] = sum.byCategory.map((c) => [d.names.cat(c.category), c.amount]);
  const paid: [string, number][] = sum.byPaidFrom.map((p) => [d.names.paid(p.key), p.amount]);
  block(M, 'By category', cats);
  block(M + half + 20, 'Paid from', paid);
  y += 14 + Math.max(cats.length, paid.length, 1) * ROW + 14;

  // ---------------------------------------------------------------- spends table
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
    y += 12;
  };
  const newPage = () => {
    ops = [];
    pages.push(ops);
    y = M + 10;
    header();
  };
  header();
  for (const s of mine) {
    if (y + ROW > BOTTOM) newPage();
    const cells = [
      shortDate(s.spentOn),
      fit(s.note || '', COLS[1].w - 8),
      fit(d.names.cat(s.category), COLS[2].w - 6),
      fit(d.names.paid(paidKey(s)), COLS[3].w - 6),
      num.format(s.amount),
    ];
    let x = M;
    cells.forEach((v, i) => {
      const c = COLS[i]!;
      text('right' in c ? x + c.w - 4 : x, y, v, {
        align: 'right' in c ? 'right' : 'left',
        color: i === 0 ? MUTE : INK,
      });
      x += c.w;
    });
    y += ROW - 5;
    line(y);
    y += 5;
  }

  // ---------------------------------------------------------------- total + footnote
  if (y + 40 > BOTTOM) newPage();
  y += 4;
  const sym = d.money(0).replace(/[\d.,\s]/g, '');
  text(M, y, sym ? `Total (${sym})` : 'Total', { weight: 600 });
  text(M + COLS.reduce((a, c) => a + c.w, 0) - 4, y, num.format(sum.spent), {
    weight: 600,
    align: 'right',
  });
  y += 22;
  text(M, y, `Made with Debt-free on ${d.made}.`, { size: 8, color: MUTE });
  return pages;
}
