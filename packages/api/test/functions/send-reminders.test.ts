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
    notify: vi.fn(async () => {}),
    purgeOld: vi.fn(async () => {}),
    emptyTrash: vi.fn(async () => {}),
    spentToday: async (id, iso) =>
      ((await d.loadData(id)).spends ?? []).some((x) => x.spentOn === iso),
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
  it('the morning number sets unpaid personal bills aside', async () => {
    const { d, pushes } = deps([user({ morning: true, payday: false, money_date: false })]);
    d.loadData = async () => ({
      debts: [],
      investments: [],
      goals: [],
      budget: { income: 30000, preset: 'jars', salary_day: 7 },
      unpaidBills: [
        {
          id: 'r',
          kind: 'rent',
          name: 'Flat',
          amount: 8000,
          every_months: 1,
          start_date: '2026-12-20',
          paid_count: 0,
        },
      ],
    });
    await handle(cron(), d, now);
    expect(pushes.map((p) => p.body)).toContain(
      `You can spend ₹${Math.floor(16000 / 31).toLocaleString('en-IN')} today.`,
    );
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

  it('writes every reminder to the inbox too, and purges old inbox rows once a run', async () => {
    const { d } = deps([user()]);
    await handle(cron(), d, now);
    expect(d.notify).toHaveBeenCalledWith('u1', {
      kind: 'reminder',
      vars: { rk: 'due', name: 'Activa scooter loan', amount: 3450, days: 1 },
      url: '/debts',
    });
    expect(d.purgeOld).toHaveBeenCalledTimes(1);
  });
  it('a user without push still gets inbox rows, and no push is tried', async () => {
    const quiet = { ...user({ push: false }), subs: [] };
    const { d, pushes } = deps([quiet]);
    const r = await handle(cron(), d, now);
    expect(await r.json()).toEqual({ ok: true, users: 1, sent: 1, failed: 0 });
    expect(pushes).toHaveLength(0);
    expect(d.notify).toHaveBeenCalledTimes(1);
    expect(d.logSent).toHaveBeenCalledTimes(1);
  });
  describe('evening', () => {
    // 20:10 IST on 7 Dec 2026.
    const evening = new Date('2026-12-07T14:40:00Z');
    const quiet = (over: Partial<DueUser['prefs']> = {}) => ({
      ...user({ push: false, ...over }),
      subs: [],
    });
    const rows = (d: Deps) =>
      (d.notify as ReturnType<typeof vi.fn>).mock.calls.map(
        (c) => c[1] as { vars: { rk: string } },
      );
    it('at 8 PM local, when nothing was logged today', async () => {
      const { d } = deps([quiet()]);
      d.loadData = async () => ({ debts: [], investments: [], goals: [], spends: [] });
      await handle(cron(), d, evening);
      expect(rows(d)).toEqual([
        {
          kind: 'reminder',
          vars: { rk: 'evening', name: '', amount: 0, days: 0 },
          url: '/spend?add=today',
        },
      ]);
    });
    it('not when a spend is logged today, after "Nothing today", when off, or at another hour', async () => {
      const spent = deps([quiet()]);
      spent.d.loadData = async () => ({
        debts: [],
        investments: [],
        goals: [],
        spends: [{ id: 's', amount: 50, jar: 'wants', category: 'tea', spentOn: '2026-12-07' }],
      });
      await handle(cron(), spent.d, evening);
      expect(spent.d.notify).not.toHaveBeenCalled();

      const none = deps([quiet({ no_spend_on: '2026-12-07' })]);
      none.d.loadData = async () => ({ debts: [], investments: [], goals: [], spends: [] });
      await handle(cron(), none.d, evening);
      expect(none.d.notify).not.toHaveBeenCalled();

      const off = deps([quiet({ evening: false })]);
      off.d.loadData = async () => ({ debts: [], investments: [], goals: [], spends: [] });
      await handle(cron(), off.d, evening);
      expect(off.d.notify).not.toHaveBeenCalled();

      const seven = deps([quiet({ evening_time: '19:00' })]);
      seven.d.loadData = async () => ({ debts: [], investments: [], goals: [], spends: [] });
      await handle(cron(), seven.d, evening);
      expect(seven.d.notify).not.toHaveBeenCalled();
    });
  });
  it("month end: open tabs, unpaid business bills and this month's dues, in one line", async () => {
    // 08:10 IST on 29 Dec 2026 (last day − 2).
    const at = new Date('2026-12-29T02:40:00Z');
    const { d, pushes } = deps([user()]);
    d.loadData = async () => ({
      debts: [],
      investments: [],
      goals: [],
      tabs: { total: 23400, count: 1 },
      bills: { total: 8400, count: 1, due: [] },
    });
    await handle(cron(), d, at);
    expect(pushes[0]!.body).toBe(translate('en', 'rem_month_end', { x: '₹31,800', n: 2 }));
    const off = deps([user({ month_end: false })]);
    off.d.loadData = d.loadData;
    await handle(cron(), off.d, at);
    expect(off.pushes).toHaveLength(0);
  });
  it('a business bill due tomorrow reminds the partner; off when switched off', async () => {
    const { d, pushes } = deps([user()]);
    const bill = {
      id: 'b1',
      name: 'Dry fruits',
      project: 'Plum cake',
      projectId: 'p1',
      due: '2026-12-08',
      left: 8400,
    };
    d.loadData = async () => ({
      debts: [],
      investments: [],
      goals: [],
      bills: { total: 8400, count: 1, due: [bill] },
    });
    await handle(cron(), d, now);
    expect(pushes[0]!.body).toBe('Dry fruits · Plum cake · ₹8,400 due tomorrow');
    const off = deps([user({ biz_bills: false })]);
    off.d.loadData = d.loadData;
    await handle(cron(), off.d, now);
    expect(off.pushes).toHaveLength(0);
  });
  describe('review fixes', () => {
    const bill = {
      id: 'b1',
      name: 'Dry fruits',
      project: 'Plum cake',
      projectId: 'p1',
      due: '2026-12-08',
      left: 8400,
    };
    const bills = async () => ({
      debts: [],
      investments: [],
      goals: [],
      bills: { total: 8400, count: 1, due: [bill] },
    });
    it('a business bill reminds the day before and again on the day', async () => {
      const logged = new Set<string>();
      const { d, pushes } = deps([user()], logged);
      d.loadData = bills;
      d.logSent = vi.fn(async (_u, r) => {
        logged.add(`${r.logKind}|${r.refType}|${r.refId}|${r.dueDate}`);
      });
      await handle(cron(), d, now); // 7 Dec: due tomorrow
      await handle(cron(), d, new Date('2026-12-08T02:40:00Z')); // 8 Dec: due today
      expect(pushes.filter((p) => p.endpoint === 'https://push/a').map((p) => p.body)).toEqual([
        'Dry fruits · Plum cake · ₹8,400 due tomorrow',
        'Dry fruits · Plum cake · ₹8,400 due today',
      ]);
    });
    it('the evening check reads only whether something was spent today', async () => {
      const { d } = deps([{ ...user({ push: false }), subs: [] }]);
      d.loadData = vi.fn(async () => {
        throw new Error('full data is not needed in the evening');
      });
      d.spentToday = vi.fn(async () => false);
      await handle(cron(), d, new Date('2026-12-07T14:40:00Z'));
      expect(d.loadData).not.toHaveBeenCalled();
      expect(d.spentToday).toHaveBeenCalledWith('u1', '2026-12-07');
      expect(d.notify).toHaveBeenCalledTimes(1);
    });
    it('works through many users at most 10 at a time, and finishes them all', async () => {
      const many = Array.from({ length: 25 }, (_, i) => ({ ...user(), userId: `u${i}` }));
      const { d } = deps(many);
      let live = 0;
      let peak = 0;
      d.loadData = async () => {
        live++;
        peak = Math.max(peak, live);
        await new Promise((r) => setTimeout(r, 5));
        live--;
        return { debts: [loan], investments: [], goals: [] };
      };
      const r = await handle(cron(), d, now);
      expect(await r.json()).toMatchObject({ users: 25, sent: 25, failed: 0 });
      expect(peak).toBeGreaterThan(1);
      expect(peak).toBeLessThanOrEqual(10);
    });
    it('a failed inbox write is not logged as sent, so the next run tries again', async () => {
      const { d } = deps([{ ...user({ push: false }), subs: [] }]);
      d.notify = vi.fn(async () => {
        throw new Error('insert failed');
      });
      const r = await handle(cron(), d, now);
      expect(await r.json()).toMatchObject({ sent: 0, failed: 1 });
      expect(d.logSent).not.toHaveBeenCalled();
    });
  });

  it('tries a failing push service once more', async () => {
    const { d, pushes } = deps([user()]);
    d.sendPush = vi.fn().mockResolvedValueOnce(503).mockResolvedValue(201);
    await handle(cron(), d, now);
    expect(vi.mocked(d.sendPush).mock.calls.length).toBeGreaterThan(1);
    expect(pushes).toHaveLength(0);
  });
});

describe('renewals', () => {
  it('reminds about a PUCC once, and not after the date has moved', async () => {
    const sent = new Set<string>();
    const { d, pushes } = deps([user()], sent);
    let expires = '2026-12-14';
    d.loadData = async () => ({
      debts: [],
      investments: [],
      goals: [],
      renewals: [{ id: 'r1', name: 'Activa', doc: 'pucc', expires, url: '/garage' }],
    });
    d.logSent = vi.fn(
      async (_u, r) => void sent.add(`${r.logKind}|${r.refType}|${r.refId}|${r.dueDate}`),
    );
    await handle(cron(), d, now);
    const mine = () => pushes.filter((p) => p.endpoint === 'https://push/a');
    expect(mine().map((p) => p.body)).toEqual(['Activa · PUCC · renewal in 7 days']);
    expect(d.notify).toHaveBeenCalledTimes(1);
    await handle(cron(), d, now);
    expires = '2027-12-14';
    await handle(cron(), d, new Date('2026-12-08T02:40:00Z'));
    expect(mine()).toHaveLength(1);
  });
});
