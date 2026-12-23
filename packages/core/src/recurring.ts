/** Rent and utility bills to pay (spec 2026-12-26). */
import { addMonthsClamped, parseLocalISODate, toLocalISODate, type ISODate } from './dates.ts';
import type { Spend } from './spending.ts';

export type BillKind = 'rent' | 'electricity' | 'water' | 'gas' | 'internet' | 'phone' | 'other';
/** Months between two due dates. */
export type BillEvery = 1 | 2 | 3 | 12;

/** The next due date: the first one plus the periods paid. Past a month's end, its last day. */
export const billDue = (startDate: ISODate, everyMonths: BillEvery, paidCount: number): ISODate =>
  toLocalISODate(addMonthsClamped(parseLocalISODate(startDate), everyMonths * paidCount));

export interface UnpaidBill {
  id: string;
  kind: BillKind;
  name: string;
  amount: number;
  every_months: BillEvery;
  start_date: ISODate;
  paid_count: number;
}

/**
 * Each unpaid due date from `from` up to `to` (not included), as the Needs spend it will become.
 * Worked out, never stored: once paid, the date leaves this list and its saved spend takes over.
 * A new date or frequency starts the count again, so while nothing is paid a month that already has
 * this bill's payment in `saved` is left out.
 */
export function billSpends(
  bills: readonly UnpaidBill[],
  from: Date,
  to: Date,
  saved: readonly Spend[] = [],
): Spend[] {
  const first = toLocalISODate(from);
  const end = toLocalISODate(to);
  return bills.flatMap((b) => {
    const out: Spend[] = [];
    const category = b.kind === 'rent' ? 'rent' : 'bills';
    const covered = new Set(
      b.paid_count
        ? []
        : saved
            .filter((s) => s.category === category && s.note === b.name)
            .map((s) => s.spentOn.slice(0, 7)),
    );
    for (let n = b.paid_count; ; n++) {
      const due = billDue(b.start_date, b.every_months, n);
      if (due >= end) return out;
      if (due >= first && !covered.has(due.slice(0, 7)))
        out.push({
          id: `bill:${b.id}:${n}`,
          amount: Number(b.amount) || 0,
          jar: 'needs',
          category,
          spentOn: due,
        });
    }
  });
}
