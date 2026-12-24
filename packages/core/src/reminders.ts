/** Which reminders are due today, and their bilingual copy (§13.1). Pure; send-reminders uses it. */
import {
  addMonthsStart,
  daysBetween,
  dueOn,
  parseDate,
  parseLocalISODate,
  toLocalISODate,
  type ISODate,
} from './dates.ts';
import { cleanSalaryDay } from './spending.ts';
import { cleanMoneyDateDay } from './habits.ts';
import { dueInfo, isActive, type Debt } from './debts.ts';
import { cardBillDue } from './cardbills.ts';
import { renewalReminder, type RenewalType } from './garage.ts';
import { investmentDues, type Investment } from './investments.ts';
import { goalSchedule, type Goal } from './goals.ts';
import { formatMoney, type CurrencyCode } from './format.ts';

export type ReminderKind =
  | 'due'
  | 'overdue'
  | 'renewal'
  | 'statement'
  | 'invest'
  | 'goal'
  | 'payday'
  | 'money_date'
  | 'morning'
  | 'evening'
  | 'month_end'
  | 'biz_bill';

export interface Reminder {
  kind: ReminderKind;
  refType: 'debt' | 'investment' | 'goal' | 'user' | 'bill' | 'renewal';
  refId: string;
  /** The date this reminder is about. */
  dueDate: ISODate;
  /** notifications_log.kind: renewals log each of 30/15/7/0 days separately. */
  logKind: string;
  name: string;
  /** Which vehicle document or policy, for a renewal from the Garage. */
  doc?: RenewalType;
  amount: number;
  /** Days until the date (0 today); renewals also 30, 15, 7. */
  days: number;
  /** Screen to open on tap. */
  url: string;
}

export interface ReminderInput {
  debts: readonly Debt[];
  investments: readonly Investment[];
  goals?: readonly Goal[];
  daysBefore: number;
  /** Goal deposits on the 1st (optional, §13.1). */
  goalReminders?: boolean;
  /** Salary-day, Money Date and morning reminders; refId is the user's id. */
  habits?: {
    userId: string;
    salaryDay: number | null;
    payday: boolean;
    moneyDate: boolean;
    moneyDateDay: number;
    /** Safe to spend today, or null when the morning reminder is off or there's no budget. */
    morning: number | null;
  };
  /** Evening "did you spend today?" (only in the 'evening' phase). */
  evening?: { userId: string; loggedToday: boolean; noSpendOn: ISODate | null };
  /** Month-end summary of what is still to clear. */
  monthEnd?: {
    userId: string;
    tabsDue: number;
    tabsCount: number;
    billsDue: number;
    billsCount: number;
    duesUnpaid: number;
    duesCount: number;
  };
  /** Business bills with a due date that aren't fully paid (for linked partners). */
  bizBills?: {
    id: string;
    name: string;
    project: string;
    projectId: string;
    due: ISODate;
    left: number;
  }[];
  /** Vehicle documents and policies with an expiry date. */
  renewals?: { id: string; name: string; doc?: RenewalType; expires: ISODate; url: string }[];
  /** Rent and utility bills to pay, mine and my open projects', with the next due date. */
  recurring?: {
    id: string;
    name: string;
    amount: number;
    due: ISODate;
    project?: { id: string; name: string };
  }[];
}

export const RENEWAL_DAYS = [30, 15, 7, 0] as const;

export function remindersDue(
  input: ReminderInput,
  today: Date,
  phase: 'main' | 'evening' = 'main',
): Reminder[] {
  if (phase === 'evening') {
    const e = input.evening;
    const iso = toLocalISODate(today);
    if (!e || e.loggedToday || e.noSpendOn === iso) return [];
    return [
      {
        kind: 'evening',
        logKind: 'evening',
        refType: 'user',
        refId: e.userId,
        dueDate: iso,
        name: '',
        amount: 0,
        days: 0,
        url: '/spend?add=today',
      },
    ];
  }
  const out: Reminder[] = [];
  const before = Math.max(0, Math.min(3, Math.round(input.daysBefore)));
  const hit = (n: number) => n === before || n === 0;

  for (const d of input.debts) {
    // The day after a card's statement date: ask for this month's bill.
    const bill = cardBillDue(d, today);
    if (bill && daysBetween(parseDate(bill.statementOn)!, today) === 1)
      out.push({
        refType: 'debt' as const,
        refId: d.id,
        name: d.name,
        kind: 'statement',
        logKind: 'statement',
        dueDate: bill.statementOn,
        amount: 0,
        days: 0,
        url: '/debts/cards',
      });
    if (!isActive(d) || d.type === 'lent') continue;
    const i = dueInfo(d, today);
    const base = { refType: 'debt' as const, refId: d.id, name: d.name, url: '/debts' };
    if (i.status === 'upcoming' && hit(i.daysLeft))
      out.push({
        ...base,
        kind: 'due',
        logKind: 'due',
        dueDate: toLocalISODate(i.due),
        amount: i.amount,
        days: i.daysLeft,
      });
    // Only on the first day it becomes overdue.
    if (i.status === 'overdue' && i.daysLate === 1)
      out.push({
        ...base,
        kind: 'overdue',
        logKind: 'overdue',
        dueDate: toLocalISODate(i.due),
        amount: i.amount,
        days: -1,
      });
    const ren = d.type === 'gold' ? parseDate(d.renewalDate) : null;
    if (ren) {
      const n = daysBetween(today, ren);
      if ((RENEWAL_DAYS as readonly number[]).includes(n))
        out.push({
          ...base,
          kind: 'renewal',
          logKind: `renewal_${n}`,
          dueDate: toLocalISODate(ren),
          amount: d.balance,
          days: n,
        });
    }
  }

  const until = new Date(today.getFullYear(), today.getMonth(), today.getDate() + before);
  for (const x of input.investments) {
    if (x.closed) continue;
    for (const due of investmentDues(x, until, today)) {
      const n = daysBetween(today, due.date);
      if (!due.paid && n >= 0 && hit(n))
        out.push({
          kind: 'invest',
          logKind: 'invest',
          refType: 'investment',
          refId: x.id,
          dueDate: due.key,
          name: x.name,
          amount: x.amount,
          days: n,
          url: '/savings/investments',
        });
    }
  }

  if (input.goalReminders && today.getDate() === 1)
    for (const g of input.goals ?? []) {
      if (g.done || !(g.monthly > 0)) continue;
      const q = goalSchedule(g, today);
      if (q.start > today || (q.readyBy && q.readyBy < today)) continue;
      out.push({
        kind: 'goal',
        logKind: 'goal',
        refType: 'goal',
        refId: g.id,
        dueDate: toLocalISODate(addMonthsStart(today, 0)),
        name: g.name,
        amount: g.monthly,
        days: 0,
        url: '/savings/goals',
      });
    }

  const h = input.habits;
  if (h) {
    const iso = toLocalISODate(today);
    const base = { refType: 'user' as const, refId: h.userId, dueDate: iso, name: '', days: 0 };
    if (
      h.payday &&
      h.salaryDay &&
      dueOn(today.getFullYear(), today.getMonth(), cleanSalaryDay(h.salaryDay)).getTime() ===
        today.getTime()
    )
      out.push({ ...base, kind: 'payday', logKind: 'payday', amount: 0, url: '/spend' });
    if (h.moneyDate && today.getDate() === cleanMoneyDateDay(h.moneyDateDay))
      out.push({
        ...base,
        kind: 'money_date',
        logKind: 'money_date',
        amount: 0,
        url: '/money-date',
      });
    if (h.morning != null)
      out.push({ ...base, kind: 'morning', logKind: 'morning', amount: h.morning, url: '/spend' });
  }

  const me = input.monthEnd;
  const last = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  if (me && (today.getDate() === last || today.getDate() === last - 2)) {
    const n = me.tabsCount + me.billsCount + me.duesCount;
    const total = Math.round((me.tabsDue + me.billsDue + me.duesUnpaid) * 100) / 100;
    if (n > 0 && total > 0)
      out.push({
        kind: 'month_end',
        logKind: 'month_end',
        refType: 'user',
        refId: me.userId,
        dueDate: toLocalISODate(today),
        name: '',
        amount: total,
        days: n,
        url: me.tabsCount ? '/spend?show=tabs' : me.billsCount ? '/business' : '/debts',
      });
  }

  for (const b of input.bizBills ?? []) {
    const due = parseDate(b.due);
    if (!due || b.left <= 0) continue;
    const n = daysBetween(today, due);
    if (n < 0 || !hit(n)) continue;
    out.push({
      kind: 'biz_bill',
      // The day-before and on-the-day reminders are logged separately, so both go out.
      logKind: n === 0 ? 'biz_bill_0' : 'biz_bill',
      refType: 'bill',
      refId: b.id,
      dueDate: b.due,
      name: `${b.name} · ${b.project}`,
      amount: b.left,
      days: n,
      url: `/business/${b.projectId}/expenses?show=topay`,
    });
  }

  for (const x of input.renewals ?? []) {
    const state = renewalReminder(x.expires, today);
    if (!state) continue;
    const n = daysBetween(today, parseLocalISODate(x.expires));
    out.push({
      kind: 'renewal',
      // Once overdue it is logged by the day it is sent: one a day.
      logKind: state === 'overdue' ? 'renewal_over' : `renewal_${n}`,
      refType: 'renewal',
      refId: x.id,
      dueDate: state === 'overdue' ? toLocalISODate(today) : x.expires,
      name: x.name,
      doc: x.doc,
      amount: 0,
      days: n,
      url: x.url,
    });
  }

  // "Days before", on the day, then daily for a week; logged by the day it is sent.
  for (const { id, name, amount, due, project } of input.recurring ?? []) {
    const n = daysBetween(today, parseLocalISODate(due));
    if ((n > 0 && n !== before) || n < -7) continue;
    out.push({
      kind: n < 0 ? 'overdue' : 'due',
      logKind: 'due',
      refType: 'bill',
      refId: id,
      dueDate: toLocalISODate(today),
      name: project ? `${name} · ${project.name}` : name,
      amount,
      days: n,
      url: project ? `/business/${project.id}/expenses` : '/bills',
    });
  }
  return out;
}

type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** Notification body, e.g. "Activa scooter loan · ₹3,450 due tomorrow". `t` comes from @dft/i18n. */
export function reminderText(r: Reminder, t: Translate, cur: CurrencyCode = 'INR'): string {
  const name = r.doc ? [r.name, t(`gr_t_${r.doc}`)].filter(Boolean).join(' · ') : r.name;
  const v = { name, x: formatMoney(r.amount, cur), n: r.days };
  switch (r.kind) {
    case 'overdue':
      return t('rem_overdue', v);
    case 'renewal':
      return r.days < 0
        ? t('rem_renew_over', v)
        : r.days === 0
          ? t('rem_renew_today', v)
          : t('rem_renew_in', v);
    case 'goal':
      return t('rem_goal', v);
    case 'statement':
      return t('rem_statement', v);
    case 'payday':
      return t('rem_payday');
    case 'money_date':
      return t('rem_money_date');
    case 'morning':
      return t('rem_morning', v);
    case 'evening':
      return t('rem_evening');
    case 'month_end':
      return t('rem_month_end', v);
    default:
      return r.days === 0
        ? t('rem_due_today', v)
        : r.days === 1
          ? t('rem_due_tomorrow', v)
          : t('rem_due_in', v);
  }
}
