/** Monthly report: where a month's income went (spent, saved, debts) and what paid for spends. */
import type { ISOMonth } from './dates.ts';
import { isActive, type Debt } from './debts.ts';
import type { Jar, Spend } from './spending.ts';

export interface MonthlyReport {
  month: ISOMonth;
  /** Budget income plus other income received in the month. */
  income: number;
  /** One-off income in the month (e.g. a business profit share). */
  otherIncome: number;
  /** Largest first. */
  otherSources: { source: string; amount: number }[];
  /** Needs and wants. */
  spent: number;
  byJar: Record<Jar, number>;
  /** Largest first. */
  byCategory: { category: string; amount: number }[];
  /** Savings-jar spends plus investment payments. */
  saved: number;
  /** Debt payments made in the month (EMIs, loans …); not card bills, whose spends are in Spent. */
  debtPaid: number;
  leftOver: number;
  /** Spends by what paid for them; id null = savings / bank. Largest first. */
  bySource: { id: string | null; name: string; amount: number }[];
  /** Total owed today on open debts (not counting money lent out). */
  owedNow: number;
}

export function monthlyReport(input: {
  month: ISOMonth;
  income: number;
  spends: readonly Spend[];
  debts: readonly Debt[];
  investmentPaid: number;
  cards: readonly { id: string; name: string }[];
  otherIncome?: readonly { amount: number; source: string; date: string }[];
}): MonthlyReport {
  const other = new Map<string, number>();
  for (const x of input.otherIncome ?? [])
    if (x.date.startsWith(input.month)) other.set(x.source, (other.get(x.source) ?? 0) + x.amount);
  const otherIncome = [...other.values()].reduce((a, v) => a + v, 0);
  const income = input.income + otherIncome;
  const inMonth = input.spends.filter((s) => s.spentOn.startsWith(input.month));
  const byJar: Record<Jar, number> = { needs: 0, wants: 0, savings: 0 };
  const cats = new Map<string, number>();
  const src = new Map<string | null, number>();
  for (const s of inMonth) {
    byJar[s.jar] += s.amount;
    if (s.jar !== 'savings') cats.set(s.category, (cats.get(s.category) ?? 0) + s.amount);
    const card = s.paidWith && input.cards.some((c) => c.id === s.paidWith) ? s.paidWith : null;
    src.set(card, (src.get(card) ?? 0) + s.amount);
  }
  const spent = byJar.needs + byJar.wants;
  const saved = byJar.savings + input.investmentPaid;
  // Card bills repay spends already counted in Spent; money lent coming back is not paid out.
  const debtPaid = input.debts
    .filter((d) => d.type !== 'card' && d.type !== 'lent')
    .flatMap((d) => d.payments ?? [])
    .filter((p) => p.date.startsWith(input.month))
    .reduce((a, p) => a + p.amount, 0);
  return {
    month: input.month,
    income,
    otherIncome,
    otherSources: [...other]
      .map(([source, amount]) => ({ source, amount }))
      .sort((a, b) => b.amount - a.amount),
    spent,
    byJar,
    byCategory: [...cats]
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount),
    saved,
    debtPaid,
    leftOver: income - spent - saved - debtPaid,
    bySource: [...src]
      .map(([id, amount]) => ({
        id,
        name: input.cards.find((c) => c.id === id)?.name ?? '',
        amount,
      }))
      .sort((a, b) => b.amount - a.amount || (a.id === null ? 1 : -1)),
    owedNow: input.debts
      .filter((d) => isActive(d) && d.type !== 'lent')
      .reduce((a, d) => a + d.balance, 0),
  };
}
