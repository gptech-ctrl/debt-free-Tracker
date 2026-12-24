/** Calendar events for a month (§7.14). */
import { dueOn, monthsBetween, parseDate, toISOMonth, toLocalISODate } from './dates.ts';
import { type Debt, amountDue, isActive, isLump } from './debts.ts';
import { FREQ_STEP, type Investment, investmentSchedule } from './investments.ts';
import { type BillEvery, billDue } from './recurring.ts';

export type CalendarEvent =
  | { kind: 'debt'; debt: Debt; date: Date; amount: number; paid: boolean }
  | { kind: 'renewal'; debt: Debt; date: Date; amount: number }
  | { kind: 'investment'; investment: Investment; date: Date; amount: number; paid: boolean }
  | { kind: 'delivery'; id: string; name: string; project: string; date: Date }
  | { kind: 'bill'; id: string; name: string; date: Date; amount: number; paid: boolean };

/** Rent or a bill from "Rent & bills". */
export interface BillInput {
  id: string;
  name: string;
  amount: number;
  every_months: BillEvery;
  start_date: string;
  paid_count: number;
}

/** A business order to deliver (Business tracker). */
export interface DeliveryInput {
  id: string;
  name: string;
  project: string;
  date: string;
  status: string;
}

/** Events in month m (0-based) of year y. */
export function calendarEvents(
  y: number,
  m: number,
  debts: readonly Debt[],
  investments: readonly Investment[],
  today: Date,
  deliveries: readonly DeliveryInput[] = [],
  bills: readonly BillInput[] = [],
): CalendarEvent[] {
  const ev: CalendarEvent[] = [];
  const month = toISOMonth(new Date(y, m, 1));
  for (const b of bills) {
    for (let k = 0; ; k++) {
      const due = billDue(b.start_date, b.every_months, k);
      if (due.slice(0, 7) > month) break;
      if (due.slice(0, 7) === month)
        ev.push({
          kind: 'bill',
          id: b.id,
          name: b.name,
          date: parseDate(due)!,
          amount: Number(b.amount) || 0,
          paid: k < b.paid_count,
        });
    }
  }
  for (const o of deliveries) {
    if (o.status === 'delivered' || o.status === 'cancelled') continue;
    const dt = parseDate(o.date);
    if (dt && dt.getFullYear() === y && dt.getMonth() === m)
      ev.push({ kind: 'delivery', id: o.id, name: o.name, project: o.project, date: dt });
  }
  for (const d of debts) {
    if (!isActive(d)) continue;
    if (isLump(d.type)) {
      const dt = parseDate(d.dueDate);
      if (dt && dt.getFullYear() === y && dt.getMonth() === m)
        ev.push({ kind: 'debt', debt: d, date: dt, amount: d.balance, paid: false });
    } else if (d.dueDay) {
      const dt = dueOn(y, m, +d.dueDay);
      const ym = toISOMonth(dt);
      const paid = (d.payments ?? []).some((p) => p.date.slice(0, 7) === ym);
      ev.push({ kind: 'debt', debt: d, date: dt, amount: amountDue(d), paid });
    }
    if (d.type === 'gold') {
      const r = parseDate(d.renewalDate);
      if (r && r.getFullYear() === y && r.getMonth() === m)
        ev.push({ kind: 'renewal', debt: d, date: r, amount: d.balance });
    }
  }
  const ms = new Date(y, m, 1);
  const me = new Date(y, m + 1, 0);
  const defaultTrack = new Date(today.getFullYear(), today.getMonth(), 1);
  for (const x of investments) {
    if (x.closed) continue;
    const s = investmentSchedule(x, today);
    if (!s) continue;
    const step = FREQ_STEP[x.freq] || 1;
    const track = parseDate(x.trackFrom) ?? defaultTrack;
    let i = s.once ? 0 : Math.max(0, Math.floor(monthsBetween(s.start, ms) / step) - 1);
    for (let c = 0; c < 4 && i < s.count; c++, i++) {
      const dt = s.payDate(i);
      if (dt > me) break;
      if (s.end && !s.once && dt >= s.end) break;
      if (dt >= ms)
        ev.push({
          kind: 'investment',
          investment: x,
          date: dt,
          amount: +x.amount || 0,
          paid: (x.paid ?? []).includes(toLocalISODate(dt)) || dt < track,
        });
      if (s.once) break;
    }
  }
  return ev;
}
