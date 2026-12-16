import { beforeAll, describe, expect, it, vi } from 'vitest';
import { loadLang, t as translate } from '@dft/i18n';
import type { Debt } from '@dft/core';
import {
  handle,
  inSendWindow,
  type Deps,
  type DueUser,
} from '../../../../supabase/functions/send-reminders/handler';

beforeAll(() => loadLang('ml'));

const cron = (secret = 's3cret') =>
  new Request('https://x/functions/v1/send-reminders', {
    method: 'POST',
    headers: { 'x-cron-secret': secret, 'content-type': 'application/json' },
    body: '{}',
  });
// 08:10 IST on 7 Dec 2026.
const now = new Date('2026-12-07T02:40:00Z');
const loan: Debt = {
  id: '00000000-0000-4000-8000-0000000000d1',
  type: 'loan',
  name: 'Activa scooter loan',
  balance: 40000,
  rate: 11,
  emi: 3450,
  dueDay: 8,
};
const user = (over: Partial<DueUser['prefs']> = {}, lang: 'en' | 'ml' = 'en'): DueUser => ({
  userId: 'u1',
  lang,
  currency: 'INR',
  prefs: { push: true, days_before: 1, time: '08:00', tz: 'Asia/Kolkata', goals: false, ...over },
  subs: [
    { endpoint: 'https://push/a', p256dh: 'k', auth: 'a' },
    { endpoint: 'https://push/gone', p256dh: 'k', auth: 'a' },
  ],
});

function deps(users: DueUser[], sent = new Set<string>()) {
  const pushes: { endpoint: string; body: string }[] = [];
  const d: Deps = {
    userFromJwt: async (j) => (j === 'jwt' ? 'u1' : null),
    cronSecret: () => 's3cret',
    pushUsers: async () => users,
    subsOf: async () => users[0]?.subs ?? [],
    langOf: async () => 'en',
    loadData: async () => ({ debts: [loan], investments: [], goals: [] }),
    sentKeys: async () => sent,
    logSent: vi.fn(async () => {}),
    sendPush: async (s, p) => {
      pushes.push({ endpoint: s.endpoint, body: p.body });
      return s.endpoint.endsWith('gone') ? 410 : 201;
    },
    deleteSub: vi.fn(async () => {}),
    t: (lang, key, vars) => translate(lang, key as never, vars),
  };
  return { d, pushes };
}

describe('send-reminders', () => {
  it('needs the cron secret', async () => {
    expect((await handle(cron('wrong'), deps([]).d, now)).status).toBe(401);
    expect((await handle(cron('s3cret-and-more'), deps([]).d, now)).status).toBe(401);
    expect((await handle(cron(''), deps([]).d, now)).status).toBe(401);
  });
  it('a bad time zone saved by one user does not stop reminders for others', async () => {
    const bad = { ...user({ tz: 'Not/AZone' }), userId: 'u-bad' };
    const { d, pushes } = deps([bad, user()]);
    const r = await handle(cron(), d, now);
    expect(r.status).toBe(200);
    // The bad zone falls back to India, so both users get their reminder.
    expect(await r.json()).toEqual({ ok: true, users: 2, sent: 2, failed: 0 });
    expect(pushes.filter((p) => p.endpoint === 'https://push/a')).toHaveLength(2);
  });
  it('one user failing is skipped and counted, the rest still run', async () => {
    const { d, pushes } = deps([{ ...user(), userId: 'boom' }, user()]);
    const load = d.loadData;
    d.loadData = async (id) => {
      if (id === 'boom') throw new Error('bad row');
      return load(id);
    };
    const r = await handle(cron(), d, now);
    expect(await r.json()).toEqual({ ok: true, users: 2, sent: 1, failed: 1 });
    expect(pushes.filter((p) => p.endpoint === 'https://push/a')).toHaveLength(1);
  });
  it('sends due reminders once, in the user language, and drops expired devices', async () => {
    const { d, pushes } = deps([user()]);
    const r = await handle(cron(), d, now);
    expect(await r.json()).toEqual({ ok: true, users: 1, sent: 1, failed: 0 });
    expect(pushes[0]).toEqual({
      endpoint: 'https://push/a',
      body: 'Activa scooter loan · ₹3,450 due tomorrow',
    });
    expect(d.deleteSub).toHaveBeenCalledWith('https://push/gone');
    expect(d.logSent).toHaveBeenCalledTimes(1);
  });
  it('skips reminders already in the log', async () => {
    const key = `due|debt|${loan.id}|2026-12-08`;
    const { d, pushes } = deps([user()], new Set([key]));
    await handle(cron(), d, now);
    expect(pushes).toHaveLength(0);
  });
  it('waits for the user send time', async () => {
    const { d, pushes } = deps([user({ time: '20:00' })]);
    expect(await (await handle(cron(), d, now)).json()).toEqual({
      ok: true,
      users: 0,
      sent: 0,
      failed: 0,
    });
    expect(pushes).toHaveLength(0);
  });
  it('writes Malayalam copy for Malayalam users', async () => {
    const { d, pushes } = deps([user({}, 'ml')]);
    await handle(cron(), d, now);
    expect(pushes[0]!.body).toContain('നാളെ');
  });
  it('sends a test notification to the caller', async () => {
    const { d, pushes } = deps([user()]);
    const req = new Request('https://x', {
      method: 'POST',
      headers: { authorization: 'Bearer jwt' },
      body: '{"mode":"test"}',
    });
    expect((await handle(req, d, now)).status).toBe(200);
    expect(pushes[0]!.body).toBe('Notifications are working.');
  });
  it('salary day, Money Date and the morning safe-to-spend number', async () => {
    const { d, pushes } = deps([user({ morning: true, money_date_day: 7 })]);
    d.loadData = async () => ({
      debts: [loan],
      investments: [],
      goals: [],
      budget: { income: 30000, preset: 'jars', salary_day: 7 },
      spends: [{ id: 's1', amount: 500, jar: 'wants', category: 'tea', spentOn: '2026-12-07' }],
    });
    const r = await handle(cron(), d, now);
    const bodies = pushes.filter((p) => p.endpoint === 'https://push/a').map((p) => p.body);
    // Cycle 7 Dec – 6 Jan: 31 days. Needs + Wants 24,000 − EMI 3,450 − spent 500 = 20,050.
    expect(bodies).toEqual([
      'Activa scooter loan · ₹3,450 due tomorrow',
      "Salary day: pay your EMIs and the extra first, then spend what's left.",
      'Money Date today: 15 minutes to check your numbers.',
      `You can spend ₹${Math.floor(20050 / 31).toLocaleString('en-IN')} today.`,
    ]);
    expect((await r.json()).sent).toBe(4);
  });
  it('habit reminders stay off without a salary day, or when switched off', async () => {
    const { d, pushes } = deps([user({ payday: false, money_date: false })]);
    d.loadData = async () => ({
      debts: [],
      investments: [],
      goals: [],
      budget: { income: 30000, preset: 'nonsense', salary_day: 7 },
    });
    await handle(cron(), d, now);
    expect(pushes).toHaveLength(0);
    const second = deps([user({ morning: true })]);
    second.d.loadData = async () => ({ debts: [], investments: [], goals: [], budget: {} });
    await handle(cron(), second.d, now);
    // No salary day and no income: nothing to say.
    expect(second.pushes).toHaveLength(0);
  });
  it('send window is 30 minutes in the user time zone', () => {
    expect(inSendWindow(now, '08:00', 'Asia/Kolkata')).toBe(true);
    expect(inSendWindow(now, '07:30', 'Asia/Kolkata')).toBe(false);
    expect(inSendWindow(now, '06:30', 'Asia/Dubai')).toBe(true);
  });
});
