/**
 * Local-calendar date helpers (§4, §11.1). All dates are local midnight; never use
 * toISOString() for a calendar date, since date-only strings parse as UTC.
 */

/** A date string in the form YYYY-MM-DD. */
export type ISODate = string;
/** A month string in the form YYYY-MM. */
export type ISOMonth = string;

const pad = (n: number): string => String(n).padStart(2, '0');

/** Local midnight of the given date (defaults to now). */
export function startOfDay(d: Date = new Date()): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Format as YYYY-MM-DD in local time. */
export function toLocalISODate(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Format as YYYY-MM in local time. */
export function toISOMonth(d: Date): ISOMonth {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

/** Parse YYYY-MM-DD as a local date. Throws on malformed input. */
export function parseLocalISODate(s: string): Date {
  const d = parseDate(s);
  if (!d) throw new Error(`Invalid date: ${s}`);
  return d;
}

/** Parse YYYY-MM-DD as a local date, or null if missing/malformed. */
export function parseDate(s: string | null | undefined): Date | null {
  if (!s) return null;
  const [y, m, d] = String(s).split('-').map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
}

/** Parse YYYY-MM (or YYYY-MM-DD) as the first of that month, or null. */
export function parseMonth(s: string | null | undefined): Date | null {
  if (!s) return null;
  const [y, m] = String(s).split('-').map(Number);
  return y && m ? new Date(y, m - 1, 1) : null;
}

/** Days in month (m is 0-based). */
export function daysInMonth(y: number, m: number): number {
  return new Date(y, m + 1, 0).getDate();
}

/** Clamped due date: month (y, m) with day min(day, daysInMonth). m may overflow. */
export function dueOn(y: number, m: number, day: number): Date {
  const first = new Date(y, m, 1);
  const fy = first.getFullYear();
  const fm = first.getMonth();
  return new Date(fy, fm, Math.min(day, daysInMonth(fy, fm)));
}

/** First day of the month n months after d's month. */
export function addMonthsStart(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

/** Same day-of-month n months later, clamped to that month's length. */
export function addMonthsClamped(d: Date, n: number): Date {
  return dueOn(d.getFullYear(), d.getMonth() + n, d.getDate());
}

/** Whole calendar months from a to b (b − a). */
export function monthsBetween(a: Date, b: Date): number {
  return (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
}

/** Whole days from a to b (b − a), rounded to absorb DST shifts. */
export function daysBetween(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / 864e5);
}

/** Fractional years from a to b. */
export function yearsBetween(a: Date, b: Date): number {
  return (b.getTime() - a.getTime()) / (365.25 * 864e5);
}

export function sameMonth(a: Date | null | undefined, b: Date | null | undefined): boolean {
  return !!a && !!b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

/** Completed years of age on `today` for a date of birth. */
export function ageOn(dob: string | null | undefined, today: Date): number | null {
  const d = parseDate(dob);
  if (!d) return null;
  let a = today.getFullYear() - d.getFullYear();
  if (
    today.getMonth() < d.getMonth() ||
    (today.getMonth() === d.getMonth() && today.getDate() < d.getDate())
  )
    a--;
  return a;
}
