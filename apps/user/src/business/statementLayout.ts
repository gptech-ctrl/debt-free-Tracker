/** A statement as A4 pages of draw operations (English, like invoices). Pure. */
import { A4, wrapText, type DrawOp, type Measure } from '@dft/core';
import type { Cell, DocTable, StatementDoc } from './statementDoc';

const M = 40;
const BOTTOM = A4.h - 52;
const INK = '#0a1233';
const MUTE = '#5d5a66';
const LINE = '#e4e4ea';
const SIZE = 8.5;
const LH = 11;
const GAP = 8;
const num = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

/** Columns as wide as their longest cell, shrunk to the page; wide text wraps. */
function widths(t: DocTable, measure: Measure, show: (c: Cell) => string): number[] {
  const rows = [t.head, ...t.rows, ...(t.total ? [t.total] : [])];
  const natural = t.head.map((_, i) =>
    Math.max(...rows.map((r) => measure(show(r[i] ?? ''), SIZE, 600, 'sans'))),
  );
  const room = A4.w - 2 * M - GAP * (t.head.length - 1);
  const total = natural.reduce((a, x) => a + x, 0);
  // Short columns keep their width; the rest share what is left.
  const fair = room / t.head.length;
  const kept = natural.reduce((a, x) => a + (x <= fair ? x : 0), 0);
  return natural.map((x) =>
    total <= room
      ? x + (room - total) / t.head.length
      : x <= fair
        ? x
        : (x / (total - kept)) * (room - kept),
  );
}

export function statementPages(
  d: StatementDoc,
  measure: Measure,
  made: string,
  money: (n: number) => string = (n) => num.format(n),
): DrawOp[][] {
  const show = (c: Cell) => (typeof c === 'number' ? money(c) : c);
  const pages: DrawOp[][] = [[]];
  let ops = pages[0]!;
  let y = M + 10;
  const text = (
    x: number,
    at: number,
    s: string,
    o: Partial<Extract<DrawOp, { t: 'text' }>> = {},
  ) =>
    ops.push({ t: 'text', x, y: at, s, size: SIZE, weight: 400, font: 'sans', color: INK, ...o });
  const line = (at: number, color = LINE) =>
    ops.push({ t: 'line', x1: M, y1: at, x2: A4.w - M, y2: at, color, width: 0.8 });
  const newPage = () => {
    ops = [];
    pages.push(ops);
    y = M + 10;
  };
  const lines = (s: string, width: number, size = SIZE, weight: 400 | 600 = 400) =>
    wrapText(s, width, size, measure, weight, 'sans');

  text(M, y, 'Debt-Free Tracker', { size: 10, weight: 600, color: MUTE });
  y += 22;
  text(M, y, d.title, { size: 18, weight: 600, font: 'serif' });
  y += 18;
  for (const l of lines(`${d.project} · ${d.period}`, A4.w - 2 * M, 10)) {
    text(M, y, l, { size: 10, color: MUTE });
    y += 14;
  }
  y += 6;
  const kw = (A4.w - 2 * M - (d.kpis.length - 1) * GAP) / d.kpis.length;
  d.kpis.forEach(([name, value], i) => {
    const x = M + i * (kw + GAP);
    ops.push({ t: 'rect', x, y, w: kw, h: 44, fill: '#f6f6f8', r: 6 });
    text(x + 8, y + 16, lines(name, kw - 16, 8)[0] ?? name, { size: 8, color: MUTE });
    text(x + 8, y + 33, show(value), { size: 12, weight: 600 });
  });
  y += 62;

  for (const t of d.tables) {
    const w = widths(t, measure, show);
    const xs = w.map((_, i) => M + w.slice(0, i).reduce((a, x) => a + x + GAP, 0));
    const right = t.head.map((_, i) => t.rows.some((r) => typeof r[i] === 'number'));
    const rowLines = (r: Cell[], weight: 400 | 600) =>
      r.map((c, i) => lines(show(c), w[i]!, SIZE, weight));
    const draw = (cells: string[][], weight: 400 | 600, color = INK) => {
      cells.forEach((c, i) =>
        c.forEach((s, n) =>
          text(right[i] ? xs[i]! + w[i]! : xs[i]!, y + n * LH, s, {
            weight,
            color,
            ...(right[i] ? { align: 'right' as const } : {}),
          }),
        ),
      );
      y += Math.max(1, ...cells.map((c) => c.length)) * LH;
      line(y - 6);
      y += 6;
    };
    const header = () => draw(rowLines(t.head, 600), 600, MUTE);
    if (y + 60 > BOTTOM) newPage();
    text(M, y, t.title, { size: 12, weight: 600 });
    y += 18;
    if (!t.rows.length) {
      text(M, y, 'Nothing in this period', { color: MUTE });
      y += 24;
      continue;
    }
    header();
    for (const [r, weight] of [
      ...t.rows.map((r) => [r, 400] as const),
      ...(t.total ? [[t.total, 600] as const] : []),
    ]) {
      const cells = rowLines(r, weight);
      if (y + Math.max(1, ...cells.map((c) => c.length)) * LH > BOTTOM) {
        newPage();
        header();
      }
      draw(cells, weight);
    }
    y += 14;
  }
  if (d.note) text(M, Math.min(y, BOTTOM), d.note, { color: MUTE });
  pages.forEach((page, i) => {
    ops = page;
    text(M, A4.h - 26, 'Computer-generated statement — no signature required', { color: MUTE });
    text(A4.w - M, A4.h - 26, `${made} · ${i + 1}/${pages.length}`, {
      color: MUTE,
      align: 'right',
    });
  });
  return pages;
}
