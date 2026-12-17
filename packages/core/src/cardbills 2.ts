/** Credit card statements: when to ask for this month's bill, and what was logged on the card. */
import { dueOn, toLocalISODate, type ISODate } from './dates.ts';
import type { Debt } from './debts.ts';
import type { Spend } from './spending.ts';

/** The card's statement date in a given month (31 = the month's last day in shorter months). */
const statementIn = (y: number, m: number, day: number) => dueOn(y, m, day);

/**
 * The statement whose bill the user still has to enter, from the day after the statement date,
 * or null. `from` is the first day that statement covers (the day after the previous one).
 * Card spends never change the balance; entering this bill does.
 */
export function cardBillDue(
  card: Debt,
  today: Date,
): { statementOn: ISODate; from: ISODate } | null {
  if (card.type !== 'card' || card.closed || !card.statementDay) return null;
  const day = card.statementDay;
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  let y = yesterday.getFullYear();
  let m = yesterday.getMonth();
  if (statementIn(y, m, day) > yesterday) m -= 1;
  const s = statementIn(y, m, day);
  y = s.getFullYear();
  m = s.getMonth();
  const prev = statementIn(y, m - 1, day);
  const statementOn = toLocalISODate(s);
  if (card.lastBillOn && card.lastBillOn >= statementOn) return null;
  if (card.createdAt && card.createdAt > statementOn) return null;
  const from = toLocalISODate(new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + 1));
  return { statementOn, from };
}

/** Spends logged on a card between two dates, both included. */
export function cardSpendTotal(
  spends: readonly Spend[],
  cardId: string,
  from: ISODate,
  to: ISODate,
): number {
  return spends
    .filter((s) => s.paidWith === cardId && s.spentOn >= from && s.spentOn <= to)
    .reduce((a, s) => a + s.amount, 0);
}
