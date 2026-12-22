/** Events: a label that groups spends into one report (a trip, a wedding). Pure. */
import type { ISODate } from './dates.ts';
import type { Jar, Spend } from './spending.ts';

export const EVENT_KINDS = [
  'medical',
  'wedding',
  'travel',
  'home_repair',
  'education',
  'festival',
  'other',
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

/** Open events a person can keep at once (the server refuses more). */
export const MAX_OPEN_EVENTS = 50;

export interface SpendEvent {
  id: string;
  name: string;
  kind: EventKind;
  startDate: ISODate;
  endDate: ISODate | null;
  /** Null or 0 = no budget. */
  budget: number | null;
  notes: string | null;
  closed: boolean;
}

export interface EventSummary {
  spent: number;
  count: number;
  /** Budget − spent; null when there is no budget. */
  left: number | null;
  level: 'good' | 'caution' | 'high' | null;
  /** Spent ÷ budget; null when there is no budget. */
  ratio: number | null;
  byCategory: { jar: Jar; category: string; amount: number }[];
  /**
   * '' = savings / bank, `card:<id>` = a credit card, `tab:<id>` = a shop tab.
   * A spend with a tab counts under the tab.
   */
  byPaidFrom: { key: string; amount: number }[];
  first: ISODate | null;
  last: ISODate | null;
}

const paise = (n: number) => Math.round(n * 100);

/** Budget bar colour: good below 85% of budget, caution from 85% up to 100%, high above. */
export function budgetLevel(ratio: number): 'good' | 'caution' | 'high' {
  if (ratio > 1) return 'high';
  return ratio >= 0.85 ? 'caution' : 'good';
}

const paidFromKey = (e: Spend): string =>
  e.tabId ? `tab:${e.tabId}` : e.paidWith ? `card:${e.paidWith}` : '';

/** Totals for one event. Only spends whose `eventId` is this event are counted. */
export function eventSummary(e: SpendEvent, spends: readonly Spend[]): EventSummary {
  let spent = 0;
  let count = 0;
  let first: ISODate | null = null;
  let last: ISODate | null = null;
  const cats = new Map<string, { jar: Jar; category: string; amount: number }>();
  const paid = new Map<string, number>();
  for (const s of spends) {
    if (s.eventId !== e.id) continue;
    const amt = Math.max(0, +s.amount || 0);
    spent += paise(amt);
    count++;
    if (first === null || s.spentOn < first) first = s.spentOn;
    if (last === null || s.spentOn > last) last = s.spentOn;
    const ck = `${s.jar}|${s.category}`;
    const c = cats.get(ck) ?? { jar: s.jar, category: s.category, amount: 0 };
    c.amount += paise(amt);
    cats.set(ck, c);
    const pk = paidFromKey(s);
    paid.set(pk, (paid.get(pk) ?? 0) + paise(amt));
  }
  const hasBudget = e.budget != null && e.budget > 0;
  const budgetP = hasBudget ? paise(e.budget as number) : 0;
  const ratio = hasBudget ? spent / budgetP : null;
  return {
    spent: spent / 100,
    count,
    left: hasBudget ? (budgetP - spent) / 100 : null,
    level: ratio === null ? null : budgetLevel(ratio),
    ratio,
    byCategory: [...cats.values()]
      .map((c) => ({ ...c, amount: c.amount / 100 }))
      .sort((a, b) => b.amount - a.amount),
    byPaidFrom: [...paid.entries()]
      .map(([key, p]) => ({ key, amount: p / 100 }))
      .sort((a, b) => b.amount - a.amount),
    first,
    last,
  };
}
