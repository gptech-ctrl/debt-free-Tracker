// send-reminders (§13.1). Pure request handling; index.ts wires real deps.
//   cron (every 30 minutes, x-cron-secret): users whose local send time has come get their due
//   reminders by web push, once each (notifications_log); expired subscriptions are deleted.
//   test (signed-in user): one test notification to each of the caller's devices.
import {
  budgetFromSettings,
  reminderText,
  remindersDue,
  safeToSpend,
  type Spend,
  type CurrencyCode,
  type Debt,
  type Goal,
  type Investment,
  type Reminder,
} from '../_shared/core/index.ts';

export interface Sub {
  endpoint: string;
  p256dh: string;
  auth: string;
}
export interface Prefs {
  push: boolean;
  days_before: number;
  time: string;
  tz: string;
  goals: boolean;
  /** Habit reminders (missing in older saved settings: payday and Money Date default on). */
  payday?: boolean;
  morning?: boolean;
  money_date?: boolean;
  money_date_day?: number;
}
export interface DueUser {
  userId: string;
  lang: 'en' | 'ml';
  currency: CurrencyCode;
  prefs: Prefs;
  subs: Sub[];
}
export interface Payload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

export interface Deps {
  userFromJwt(jwt: string): Promise<string | null>;
  cronSecret(): string | undefined;
  /** Users with push on and at least one subscription. */
  pushUsers(): Promise<DueUser[]>;
  subsOf(userId: string): Promise<Sub[]>;
  langOf(userId: string): Promise<'en' | 'ml'>;
  loadData(userId: string): Promise<{
    debts: Debt[];
    investments: Investment[];
    goals: Goal[];
    /** user_settings.budget as stored. */
    budget?: unknown;
    /** Expenses from the start of the current salary cycle (for the morning number). */
    spends?: Spend[];
  }>;
  /** Keys already in notifications_log, as `${kind}|${refType}|${refId}|${dueDate}`. */
  sentKeys(userId: string, reminders: Reminder[]): Promise<Set<string>>;
  logSent(userId: string, r: Reminder): Promise<void>;
  /** HTTP status from the push service. */
  sendPush(sub: Sub, payload: Payload): Promise<number>;
  deleteSub(endpoint: string): Promise<void>;
  t(lang: 'en' | 'ml', key: string, vars?: Record<string, string | number>): string;
}

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });

export const logKey = (r: Reminder) => `${r.logKind}|${r.refType}|${r.refId}|${r.dueDate}`;

/** Local wall-clock parts in a time zone. */
export function localParts(now: Date, tz: string): { date: Date; minutes: number } {
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
  return {
    date: new Date(Number(p.year), Number(p.month) - 1, Number(p.day)),
    minutes: Number(p.hour) * 60 + Number(p.minute),
  };
}

/** The user's time zone if it is a real one, else India (users store their own value). */
export function safeTz(tz: unknown): string {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return 'Asia/Kolkata';
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return tz;
  } catch {
    return 'Asia/Kolkata';
  }
}

/** True during the 30 minutes starting at the user's send time. */
export function inSendWindow(now: Date, time: string, tz: string, windowMin = 30): boolean {
  const [h, m] = String(time ?? '')
    .split(':')
    .map(Number);
  const start = (h || 0) * 60 + (m || 0);
  const { minutes } = localParts(now, safeTz(tz));
  return minutes >= start && minutes < start + windowMin;
}

/** Compare secrets without leaking how many leading characters matched. */
export function sameSecret(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** Send to every device; drop expired ones. True if any device accepted it. */
async function pushAll(deps: Deps, subs: Sub[], payload: Payload): Promise<boolean> {
  let ok = false;
  for (const s of subs) {
    const status = await deps.sendPush(s, payload);
    if (status === 404 || status === 410) await deps.deleteSub(s.endpoint);
    else if (status >= 200 && status < 300) ok = true;
  }
  return ok;
}

export async function handle(req: Request, deps: Deps, now = new Date()): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { ok: false });
  const body = (await req.json().catch(() => ({}))) as { mode?: string };

  if (body.mode === 'test') {
    const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    const uid = jwt ? await deps.userFromJwt(jwt) : null;
    if (!uid) return json(401, { ok: false });
    const lang = await deps.langOf(uid);
    const subs = await deps.subsOf(uid);
    const ok = await pushAll(deps, subs, {
      title: deps.t(lang, 'app'),
      body: deps.t(lang, 'rem_test_body'),
      url: '/reminders',
      tag: 'test',
    });
    return json(ok ? 200 : 400, { ok, sent: ok ? subs.length : 0 });
  }

  const secret = deps.cronSecret();
  if (!secret || !sameSecret(req.headers.get('x-cron-secret') ?? '', secret))
    return json(401, { ok: false });

  let users = 0;
  let sent = 0;
  let failed = 0;
  for (const u of await deps.pushUsers()) {
    // One user's bad data must never stop reminders for everyone else.
    try {
      sent += await remindUser(deps, u, now, () => users++);
    } catch (e) {
      failed++;
      console.error('send-reminders: user skipped', u.userId, e instanceof Error ? e.message : e);
    }
  }
  return json(200, { ok: true, users, sent, failed });
}

type PushUser = Awaited<ReturnType<Deps['pushUsers']>>[number];

/** Send one user's due reminders; returns how many were sent. */
async function remindUser(
  deps: Deps,
  u: PushUser,
  now: Date,
  counted: () => void,
): Promise<number> {
  let sent = 0;
  const tz = safeTz(u.prefs.tz);
  if (!u.prefs.push || !u.subs.length || !inSendWindow(now, u.prefs.time, tz)) return 0;
  counted();
  const today = localParts(now, tz).date;
  const data = await deps.loadData(u.userId);
  const b = budgetFromSettings(data.budget);
  const morning =
    u.prefs.morning === true && b.income > 0
      ? safeToSpend({
          income: b.income,
          split: b.split,
          salaryDay: b.salaryDay,
          expenses: data.spends ?? [],
          debts: data.debts,
          funds: b.funds,
          today,
        }).today
      : null;
  const due = remindersDue(
    {
      ...data,
      daysBefore: u.prefs.days_before,
      goalReminders: u.prefs.goals,
      habits: {
        userId: u.userId,
        salaryDay: b.salaryDay,
        payday: u.prefs.payday !== false,
        moneyDate: u.prefs.money_date !== false,
        moneyDateDay: Number(u.prefs.money_date_day ?? 28),
        morning,
      },
    },
    today,
  );
  if (!due.length) return 0;
  const done = await deps.sentKeys(u.userId, due);
  const t = (k: string, v?: Record<string, string | number>) => deps.t(u.lang, k, v);
  for (const r of due) {
    if (done.has(logKey(r))) continue;
    const ok = await pushAll(deps, u.subs, {
      title: t('app'),
      body: reminderText(r, t, u.currency),
      url: r.url,
      tag: logKey(r),
    });
    if (ok) {
      await deps.logSent(u.userId, r);
      sent++;
    }
  }
  return sent;
}
