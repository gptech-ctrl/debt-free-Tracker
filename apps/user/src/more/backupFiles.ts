import type { Sheet } from '@dft/core';

type Data = Record<string, unknown>;
const isRow = (x: unknown): x is Data => typeof x === 'object' && x !== null && !Array.isArray(x);
const rowsOf = (x: unknown): Data[] => (Array.isArray(x) ? x.filter(isRow) : []);

const cell = (v: unknown): string | number =>
  typeof v === 'number'
    ? v
    : v == null
      ? ''
      : typeof v === 'object'
        ? JSON.stringify(v)
        : String(v);

/** One Excel sheet per section of a backup that has rows. */
export function backupSheets(data: Data): Sheet[] {
  return Object.entries(data).flatMap(([name, value]) => {
    const rows = rowsOf(value);
    if (!rows.length) return [];
    const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    return [
      { name: name.slice(0, 31), rows: [cols, ...rows.map((r) => cols.map((c) => cell(r[c])))] },
    ];
  });
}

export interface PreviewLine {
  section: string;
  count: number;
  restored: boolean;
}

/** What is in the file: what a restore puts back, then what it leaves alone. */
export function previewBackup(data: Data, userId: string): PreviewLine[] {
  const projects = rowsOf(data.business);
  const mine = projects.filter((p) => {
    const partners = rowsOf(p.partners);
    return (
      partners.some((m) => m.user_id === userId && m.role === 'owner') &&
      !partners.some((m) => m.user_id && m.user_id !== userId)
    );
  });
  const personal = Object.entries(data)
    .filter(([k]) => !['business', 'split_groups', 'notifications', 'profile'].includes(k))
    .map(([section, v]) => ({ section, count: rowsOf(v).length, restored: true }));
  return [
    ...personal,
    { section: 'business', count: mine.length, restored: true },
    { section: 'shared_business', count: projects.length - mine.length, restored: false },
    { section: 'split_groups', count: rowsOf(data.split_groups).length, restored: false },
  ].filter((x) => x.count > 0);
}
