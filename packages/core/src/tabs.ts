/** Shop credit tabs: things bought on credit from one shop, paid off later in parts. Pure. */
import type { ISODate } from './dates.ts';

export const MAX_OPEN_TABS = 30;

export interface Tab {
  id: string;
  shop: string;
  purpose: string | null;
  clearBy: ISODate | null;
  openedOn: ISODate;
  closed: boolean;
}
export interface TabEntry {
  kind: 'purchase' | 'payment';
  id: string;
  date: ISODate;
  amount: number;
  note: string | null;
}
export interface TabSummary {
  bought: number;
  paid: number;
  /** Bought − paid; below 0 means the shop owes you. */
  due: number;
  /** Purchases and payments, newest first. */
  history: TabEntry[];
}

const paise = (n: number) => Math.round(n * 100);

export function tabSummary(
  purchases: readonly { id: string; spentOn: ISODate; amount: number; note: string | null }[],
  payments: readonly { id: string; paidOn: ISODate; amount: number; note: string | null }[],
): TabSummary {
  const bought = purchases.reduce((a, x) => a + paise(x.amount), 0);
  const paid = payments.reduce((a, x) => a + paise(x.amount), 0);
  const history: TabEntry[] = [
    ...purchases.map((x) => ({
      kind: 'purchase' as const,
      id: x.id,
      date: x.spentOn,
      amount: x.amount,
      note: x.note,
    })),
    ...payments.map((x) => ({
      kind: 'payment' as const,
      id: x.id,
      date: x.paidOn,
      amount: x.amount,
      note: x.note,
    })),
  ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return { bought: bought / 100, paid: paid / 100, due: (bought - paid) / 100, history };
}

/** Open tabs that still have money due (for the Home card and net worth). */
export function openTabsDue(tabs: readonly { closed: boolean; due: number }[]): {
  count: number;
  total: number;
} {
  const live = tabs.filter((t) => !t.closed && t.due > 0);
  return { count: live.length, total: live.reduce((a, t) => a + paise(t.due), 0) / 100 };
}
