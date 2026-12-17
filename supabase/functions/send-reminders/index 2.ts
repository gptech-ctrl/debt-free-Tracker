// Deno entry point for send-reminders. Deploy after `pnpm functions:copy-core` (§3).
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3';
import {
  debtFromRow,
  goalFromRow,
  investmentFromRow,
  spendFromRow,
} from '../_shared/api/mappers.ts';
import { budgetFromSettings, cycleBack, toLocalISODate } from '../_shared/core/index.ts';
import en from '../_shared/i18n/en.json' with { type: 'json' };
import ml from '../_shared/i18n/ml.json' with { type: 'json' };
import { handle, type Deps } from './handler.ts';

const admin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  {
    auth: { persistSession: false, autoRefreshToken: false },
    // A stuck database call fails after 15 s instead of holding the function open.
    global: { fetch: (i, init) => fetch(i, { ...init, signal: AbortSignal.timeout(15_000) }) },
  },
);
webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT')!,
  Deno.env.get('VAPID_PUBLIC_KEY')!,
  Deno.env.get('VAPID_PRIVATE_KEY')!,
);
const dicts: Record<string, Record<string, string>> = { en, ml };
const CURS = ['INR', 'AED', 'SAR', 'QAR', 'KWD', 'OMR', 'BHD', 'USD', 'GBP', 'EUR'];

const deps: Deps = {
  async userFromJwt(jwt) {
    const { data } = await admin.auth.getUser(jwt);
    return data.user?.id ?? null;
  },
  cronSecret: () => Deno.env.get('CRON_SECRET'),
  async pushUsers() {
    const { data: subs } = await admin
      .from('push_subscriptions')
      .select('user_id, endpoint, p256dh, auth');
    const ids = [...new Set((subs ?? []).map((s) => s.user_id as string))];
    if (!ids.length) return [];
    const [{ data: settings }, { data: profiles }] = await Promise.all([
      admin.from('user_settings').select('user_id, reminders').in('user_id', ids),
      admin.from('profiles').select('id, lang, currency, disabled').in('id', ids),
    ]);
    return (profiles ?? [])
      .filter((p) => !p.disabled)
      .map((p) => {
        const r = (settings?.find((s) => s.user_id === p.id)?.reminders ?? {}) as Record<
          string,
          unknown
        >;
        return {
          userId: p.id,
          lang: p.lang === 'ml' ? 'ml' : 'en',
          currency: (CURS.includes(p.currency) ? p.currency : 'INR') as never,
          prefs: {
            push: r.push === true,
            days_before: Number(r.days_before ?? 1),
            time: typeof r.time === 'string' ? r.time : '08:00',
            tz: typeof r.tz === 'string' ? r.tz : 'Asia/Kolkata',
            goals: r.goals === true,
            payday: r.payday !== false,
            morning: r.morning === true,
            money_date: r.money_date !== false,
            money_date_day: Number(r.money_date_day ?? 28),
          },
          subs: (subs ?? []).filter((s) => s.user_id === p.id),
        };
      });
  },
  async subsOf(userId) {
    const { data } = await admin
      .from('push_subscriptions')
      .select('endpoint, p256dh, auth')
      .eq('user_id', userId);
    return data ?? [];
  },
  async langOf(userId) {
    const { data } = await admin.from('profiles').select('lang').eq('id', userId).maybeSingle();
    return data?.lang === 'ml' ? 'ml' : 'en';
  },
  async loadData(userId) {
    const { data: st } = await admin
      .from('user_settings')
      .select('budget')
      .eq('user_id', userId)
      .maybeSingle();
    const b = budgetFromSettings(st?.budget);
    // A day of slack on each side covers any time zone.
    const start = cycleBack(new Date(), b.salaryDay, 0).start;
    const from = toLocalISODate(
      new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1),
    );
    const [d, dp, i, ip, g, e] = await Promise.all([
      admin.from('debts').select('*').eq('user_id', userId),
      admin.from('debt_payments').select('*').eq('user_id', userId),
      admin.from('investments').select('*').eq('user_id', userId),
      admin.from('investment_payments').select('*').eq('user_id', userId),
      admin.from('goals').select('*').eq('user_id', userId),
      admin.from('expenses').select('*').eq('user_id', userId).gte('spent_on', from),
    ]);
    return {
      debts: (d.data ?? []).map((r) =>
        debtFromRow(
          r,
          (dp.data ?? []).filter((p) => p.debt_id === r.id),
        ),
      ),
      investments: (i.data ?? []).map((r) => investmentFromRow(r, ip.data ?? [])),
      goals: (g.data ?? []).map(goalFromRow),
      budget: st?.budget,
      spends: (e.data ?? []).map(spendFromRow),
    };
  },
  async sentKeys(userId, reminders) {
    const { data } = await admin
      .from('notifications_log')
      .select('kind, ref_type, ref_id, due_date')
      .eq('user_id', userId)
      .in('ref_id', [...new Set(reminders.map((r) => r.refId))]);
    return new Set((data ?? []).map((r) => `${r.kind}|${r.ref_type}|${r.ref_id}|${r.due_date}`));
  },
  async logSent(userId, r) {
    await admin.from('notifications_log').insert({
      user_id: userId,
      kind: r.logKind,
      ref_type: r.refType,
      ref_id: r.refId,
      due_date: r.dueDate,
    });
  },
  async sendPush(sub, payload) {
    try {
      const res = await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(payload),
        // A push service that doesn't answer within 10 s is skipped until the next run.
        { TTL: 60 * 60 * 12, timeout: 10_000 },
      );
      return res.statusCode;
    } catch (e) {
      return (e as { statusCode?: number }).statusCode ?? 500;
    }
  },
  async deleteSub(endpoint) {
    await admin.from('push_subscriptions').delete().eq('endpoint', endpoint);
  },
  t(lang, key, vars) {
    const s = dicts[lang]?.[key] ?? dicts.en[key] ?? key;
    return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;
  },
};

Deno.serve((req) => handle(req, deps));
