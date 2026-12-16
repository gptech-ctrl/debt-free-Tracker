/** Calendar export (.ics) built in the browser (§13.2). */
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

export function icsEvents(
  debts: readonly Debt[],
  investments: readonly Investment[],
  today: Date,
): Event[] {
  const ev: Event[] = [];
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
        rrule: `FREQ=MONTHLY;BYMONTHDAY=${d.dueDay};COUNT=${monthsLeft(d)}`,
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
    const rrule =
      s.once || !step
        ? undefined
        : step === 12
          ? `FREQ=YEARLY;COUNT=${left}`
          : `FREQ=MONTHLY;INTERVAL=${step};COUNT=${left}`;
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
): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Debt-Free Tracker//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];
  for (const e of icsEvents(debts, investments, today)) {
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
