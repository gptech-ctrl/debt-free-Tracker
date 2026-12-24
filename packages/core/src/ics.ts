/** Calendar export (.ics) built in the browser (§13.2). */
import type { BillInput } from './calendar.ts';
import { billDue } from './recurring.ts';
import { amort } from './loans.ts';
import { dueOn, parseDate, type ISODate } from './dates.ts';
import { debtRate, dueInfo, isActive, isLump, type Debt } from './debts.ts';
import { FREQ_STEP, investmentSchedule, type Investment } from './investments.ts';

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
const esc = (s: string) =>
  s
    .replace(/\\/g, '\\\\')
    .replace(/[,;]/g, (m) => `\\${m}`)
    .replace(/\n/g, '\\n');
const nextDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);

/** Alarm "days before" days ahead at 09:00, relative to an all-day event's midnight start. */
export function alarmTrigger(daysBefore: number): string {
  return daysBefore <= 0 ? 'PT9H' : `-P${daysBefore - 1}DT15H`;
}

interface Event {
  uid: string;
  start: Date;
  summary: string;
  rrule?: string;
}

/** Months a recurring debt still runs: loans by amortisation, chitties by months left, else 24. */
function monthsLeft(d: Debt): number {
  if (d.type === 'chitty' && d.totalMonths) return Math.max(1, d.totalMonths - (d.monthsPaid ?? 0));
  if (d.type === 'loan' && (d.emi ?? 0) > 0) {
    const m = amort(d.balance, debtRate(d), d.emi ?? 0).months;
    if (Number.isFinite(m)) return Math.max(1, m);
  }
  return 24;
}

/** A day 29 to 31 as a rule that uses the month's last day when it is shorter (a plain
 * BYMONTHDAY=31 skips those months altogether). */
const lastOr = (day: number) =>
  `BYMONTHDAY=${Array.from({ length: day - 27 }, (_, i) => 28 + i).join(',')};BYSETPOS=-1`;

export function icsEvents(
  debts: readonly Debt[],
  investments: readonly Investment[],
  today: Date,
  bills: readonly BillInput[] = [],
): Event[] {
  const ev: Event[] = [];
  for (const b of bills) {
    const next = billDue(b.start_date, b.every_months, b.paid_count);
    const day = parseDate(b.start_date)!.getDate();
    ev.push({
      uid: `bill-${b.id}`,
      start: parseDate(next)!,
      summary: b.name,
      rrule:
        day > 28
          ? `FREQ=MONTHLY;INTERVAL=${b.every_months};${lastOr(day)};COUNT=24`
          : `FREQ=MONTHLY;INTERVAL=${b.every_months};COUNT=24`,
    });
  }
  for (const d of debts) {
    if (!isActive(d) || d.type === 'lent') continue;
    if (isLump(d.type)) {
      const due = parseDate(d.dueDate);
      if (due) ev.push({ uid: `debt-${d.id}`, start: due, summary: d.name });
    } else if (d.dueDay) {
      const i = dueInfo(d, today);
      const start =
        i.status === 'none' ? dueOn(today.getFullYear(), today.getMonth(), d.dueDay) : i.due;
      ev.push({
        uid: `debt-${d.id}`,
        start,
        summary: d.name,
        rrule: `FREQ=MONTHLY;${d.dueDay > 28 ? lastOr(d.dueDay) : `BYMONTHDAY=${d.dueDay}`};COUNT=${monthsLeft(d)}`,
      });
    }
    const ren = d.type === 'gold' ? parseDate(d.renewalDate) : null;
    if (ren && ren >= today) ev.push({ uid: `renewal-${d.id}`, start: ren, summary: d.name });
  }
  for (const x of investments) {
    const s = x.closed ? null : investmentSchedule(x, today);
    if (!s?.next) continue;
    const step = FREQ_STEP[x.freq] ?? 0;
    const left = s.ongoing ? 24 : Math.max(1, s.count - s.paidCount);
    const day = parseDate(x.startDate)?.getDate() ?? s.next.getDate();
    const rrule =
      s.once || !step
        ? undefined
        : step === 12
          ? `FREQ=YEARLY;COUNT=${left}`
          : `FREQ=MONTHLY;INTERVAL=${step};${day > 28 ? `${lastOr(day)};` : ''}COUNT=${left}`;
    ev.push({ uid: `investment-${x.id}`, start: s.next, summary: x.name, rrule });
  }
  return ev;
}

/** The whole VCALENDAR text, CRLF line endings. UIDs are stable, so re-importing updates events. */
export function buildIcs(
  debts: readonly Debt[],
  investments: readonly Investment[],
  daysBefore: number,
  today: Date,
  stamp: ISODate = '20260101',
  bills: readonly BillInput[] = [],
): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Debt-Free Tracker//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];
  for (const e of icsEvents(debts, investments, today, bills)) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}@debt-free-tracker`,
      `DTSTAMP:${stamp.replace(/-/g, '')}T000000Z`,
      `DTSTART;VALUE=DATE:${ymd(e.start)}`,
      `DTEND;VALUE=DATE:${ymd(nextDay(e.start))}`,
      `SUMMARY:${esc(e.summary)}`,
      ...(e.rrule ? [`RRULE:${e.rrule}`] : []),
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${esc(e.summary)}`,
      `TRIGGER;RELATED=START:${alarmTrigger(daysBefore)}`,
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}
