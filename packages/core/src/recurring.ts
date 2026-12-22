/** Rent and utility bills to pay (spec 2026-12-26). */
import { addMonthsClamped, parseLocalISODate, toLocalISODate, type ISODate } from './dates.ts';

export type BillKind = 'rent' | 'electricity' | 'water' | 'gas' | 'internet' | 'phone' | 'other';
/** Months between two due dates. */
export type BillEvery = 1 | 2 | 3 | 12;

/** The next due date: the first one plus the periods paid. Past a month's end, its last day. */
export const billDue = (startDate: ISODate, everyMonths: BillEvery, paidCount: number): ISODate =>
  toLocalISODate(addMonthsClamped(parseLocalISODate(startDate), everyMonths * paidCount));
