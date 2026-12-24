/** Home's two summaries: what is overdue and what is coming up. */
import { daysBetween, type ISODate, parseLocalISODate } from './dates.ts';
import { type Debt, dueInfo, owedDebts } from './debts.ts';
import { type Investment, investmentDueRows } from './investments.ts';

export interface DueItem {
  kind: 'debt' | 'bill' | 'invest';
  id: string;
  /** The investment due key; `id` for debts and bills. */
  key: string;
  name: string;
  date: Date;
  amount: number;
  daysLate: number;
}

export interface DueBoard {
  overdue: DueItem[];
  overdueTotal: number;
  /** The investments among the overdue. */
  invest: { count: number; total: number };
  coming: DueItem[];
}

export function dueBoard({
  debts,
  bills,
  investments,
  today,
  days = 15,
}: {
  debts: readonly Debt[];
  bills: readonly { id: string; name: string; amount: number; due: ISODate }[];
  investments: readonly Investment[];
  today: Date;
  days?: number;
}): DueBoard {
  const items: DueItem[] = [];
  const add = (
    kind: DueItem['kind'],
    id: string,
    name: string,
    date: Date,
    amount: number,
    key = id,
  ) =>
    items.push({
      kind,
      id,
      key,
      name,
      date,
      amount,
      daysLate: Math.max(0, daysBetween(date, today)),
    });
  for (const d of owedDebts(debts)) {
    const i = dueInfo(d, today);
    // A paid monthly debt carries its next due date.
    if (i.status !== 'none') add('debt', d.id, d.name, i.due, i.amount);
  }
  for (const b of bills) add('bill', b.id, b.name, parseLocalISODate(b.due), Number(b.amount) || 0);
  for (const o of investmentDueRows(investments, today, days))
    if (!o.paid)
      add(
        'invest',
        o.investment.id,
        o.investment.name,
        o.date,
        Number(o.investment.amount) || 0,
        o.key,
      );
  const byName = (a: DueItem, b: DueItem) => a.name.localeCompare(b.name);
  const overdue = items
    .filter((x) => x.daysLate > 0)
    .sort((a, b) => b.daysLate - a.daysLate || byName(a, b));
  const coming = items
    .filter((x) => {
      const n = daysBetween(today, x.date);
      return n >= 0 && n <= days;
    })
    .sort((a, b) => a.date.getTime() - b.date.getTime() || byName(a, b));
  const inv = overdue.filter((x) => x.kind === 'invest');
  const sum = (list: DueItem[]) => list.reduce((s, x) => s + x.amount, 0);
  return {
    overdue,
    overdueTotal: sum(overdue),
    invest: { count: inv.length, total: sum(inv) },
    coming,
  };
}
