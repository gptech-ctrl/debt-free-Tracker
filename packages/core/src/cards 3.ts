/** Credit cards (§11.5). */
import { type Debt, debtRate } from './debts.ts';

export type Level = 'good' | 'caution' | 'high';

/** Usage ≤30% Good, ≤70% Caution, otherwise High. `ratio` is 0–1. */
export function cardUsageLevel(ratio: number): Level {
  return ratio > 0.7 ? 'high' : ratio > 0.3 ? 'caution' : 'good';
}

/** Minimum shown: max(stated minimum, ₹200, 5% of bill), capped at the bill. */
export function cardMinimum(bill: number, statedMin: number | null | undefined): number {
  return Math.min(bill, Math.max(+(statedMin ?? 0) || 0, 200, bill * 0.05));
}

/** Interest if only the minimum is paid: (bill − minimum) × APR ÷ 1200. */
export function minimumOnlyInterest(bill: number, minimum: number, aprPct: number): number {
  return (Math.max(0, bill - minimum) * (aprPct || 0)) / 1200;
}

export interface CardView {
  debt: Debt;
  usage: number;
  level: Level;
  minimum: number;
  interestIfMinimum: number;
}

export interface CardsSummary {
  cards: CardView[];
  totalLimit: number;
  totalBill: number;
  available: number;
  usage: number;
  level: Level;
}

/** Credit-cards page summary over open cards. */
export function cardsSummary(debts: readonly Debt[]): CardsSummary {
  const open = debts.filter((d) => d.type === 'card' && !d.closed);
  const totalLimit = open.reduce((s, d) => s + (+(d.limit ?? 0) || 0), 0);
  const totalBill = open.reduce((s, d) => s + d.balance, 0);
  const usage = totalLimit ? totalBill / totalLimit : 0;
  return {
    cards: open.map((d) => {
      const u = d.balance / (+(d.limit ?? 0) || 1);
      const minimum = cardMinimum(d.balance, d.minDue);
      return {
        debt: d,
        usage: u,
        level: cardUsageLevel(u),
        minimum,
        interestIfMinimum: Math.max(0, d.balance - minimum) * debtRate(d),
      };
    }),
    totalLimit,
    totalBill,
    available: totalLimit - totalBill,
    usage,
    level: cardUsageLevel(usage),
  };
}
