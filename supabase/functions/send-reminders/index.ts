// Deno entry point for send-reminders. Deploy after `pnpm functions:copy-core` (§3).
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3';
import {
  debtFromRow,
  goalFromRow,
  investmentFromRow,
  spendFromRow,
} from '../_shared/api/mappers.ts';
import {
  billDue,
  budgetFromSettings,
  cycleBack,
  isDebitCard,
  toLocalISODate,
} from '../_shared/core/index.ts';
import { emptyTrash } from '../_shared/trash.ts';
import en from '../_shared/i18n/en.json' with { type: 'json' };
import ml from '../_shared/i18n/ml.json' with { type: 'json' };
import { handle, type BillsData, type Deps } from './handler.ts';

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

/** Every row of a table, 1000 at a time (the API returns at most 1000 rows per request). */
async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

const deps: Deps = {
  emptyTrash: () => emptyTrash(admin),
  async userFromJwt(jwt) {
    const { data } = await admin.auth.getUser(jwt);
    return data.user?.id ?? null;
  },
  cronSecret: () => Deno.env.get('CRON_SECRET'),
  async pushUsers() {
    // Every active account: in-app reminders (the bell) need no push subscription.
    // Paged in a fixed order, so no user is skipped or matched to the wrong settings.
    const [subs, settings, profiles] = await Promise.all([
      allRows((a, b) =>
        admin
          .from('push_subscriptions')
          .select('user_id, endpoint, p256dh, auth')
          .order('endpoint')
          .range(a, b),
      ),
      allRows((a, b) =>
        admin.from('user_settings').select('user_id, reminders').order('user_id').range(a, b),
      ),
      allRows((a, b) =>
        admin.from('profiles').select('id, lang, currency, disabled').order('id').range(a, b),
      ),
    ]);
    const prefsOf = new Map(settings.map((x) => [x.user_id, x.reminders]));
    const subsOf = new Map<string, { endpoint: string; p256dh: string; auth: string }[]>();
    for (const x of subs) {
      const list = subsOf.get(x.user_id) ?? [];
      list.push({ endpoint: x.endpoint, p256dh: x.p256dh, auth: x.auth });
      subsOf.set(x.user_id, list);
    }
    return profiles
      .filter((p) => !p.disabled)
      .map((p) => {
        const r = (prefsOf.get(p.id) ?? {}) as Record<string, unknown>;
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
            evening: r.evening !== false,
            evening_time: r.evening_time === '19:00' ? '19:00' : '20:00',
            month_end: r.month_end !== false,
            biz_bills: r.biz_bills !== false,
            no_spend_on:
              typeof r.no_spend_on === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.no_spend_on)
                ? r.no_spend_on
                : null,
          },
          subs: subsOf.get(p.id) ?? [],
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
    // Last salary month too: unpaid bills are set aside from then on.
    const start = cycleBack(new Date(), b.salaryDay, 1).start;
    const from = toLocalISODate(
      new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1),
    );
    const billsOf = (col: 'user_id' | 'project_id', ids: string[]) =>
      allRows((a, b) =>
        admin.from('recurring_bills').select('*').in(col, ids).order('id').range(a, b),
      );
    const [d, dp, i, ip, g, e, ct, te, tp, mine, rb, rn, vh] = await Promise.all([
      admin.from('debts').select('*').eq('user_id', userId),
      admin.from('debt_payments').select('*').eq('user_id', userId),
      admin.from('investments').select('*').eq('user_id', userId),
      admin.from('investment_payments').select('*').eq('user_id', userId),
      admin.from('goals').select('*').eq('user_id', userId),
      admin.from('expenses').select('*').eq('user_id', userId).gte('spent_on', from),
      admin.from('credit_tabs').select('id').eq('user_id', userId).is('closed_at', null),
      admin
        .from('expenses')
        .select('tab_id, amount')
        .eq('user_id', userId)
        .not('tab_id', 'is', null),
      admin.from('tab_payments').select('tab_id, amount').eq('user_id', userId),
      admin.from('bpt_partners').select('project_id').eq('user_id', userId),
      billsOf('user_id', [userId]),
      admin.from('renewals').select('*').eq('user_id', userId),
      admin.from('vehicles').select('id, nickname').eq('user_id', userId),
    ]);
    // Open shop tabs with money still due.
    const paise = (n: unknown) => Math.round(Number(n) * 100);
    let tabsTotal = 0;
    let tabsCount = 0;
    for (const t of ct.data ?? []) {
      const due =
        (te.data ?? []).filter((x) => x.tab_id === t.id).reduce((a, x) => a + paise(x.amount), 0) -
        (tp.data ?? []).filter((x) => x.tab_id === t.id).reduce((a, x) => a + paise(x.amount), 0);
      if (due > 0) {
        tabsTotal += due;
        tabsCount++;
      }
    }
    // Business bills not fully paid, in the active projects the user is a partner in.
    const pids = [...new Set((mine.data ?? []).map((m) => m.project_id as string))];
    const bills = { total: 0, count: 0, due: [] as NonNullable<BillsData['due']> };
    if (pids.length) {
      const [pr, be, bp, prb] = await Promise.all([
        admin.from('bpt_projects').select('id, name, status').in('id', pids),
        admin
          .from('bpt_expenses')
          .select('id, project_id, title, amount, due_date')
          .in('project_id', pids),
        admin.from('bpt_expense_payments').select('expense_id, amount').in('project_id', pids),
        billsOf('project_id', pids),
      ]);
      const live = new Map(
        (pr.data ?? []).filter((x) => x.status !== 'closed').map((x) => [x.id, x.name as string]),
      );
      for (const b of prb)
        if (live.has(b.project_id))
          rb.push({ ...b, project: { id: b.project_id, name: live.get(b.project_id)! } });
      for (const b of be.data ?? []) {
        if (!live.has(b.project_id)) continue;
        const left =
          paise(b.amount) -
          (bp.data ?? [])
            .filter((x) => x.expense_id === b.id)
            .reduce((a, x) => a + paise(x.amount), 0);
        if (left <= 0) continue;
        bills.total += left;
        bills.count++;
        if (b.due_date)
          bills.due.push({
            id: b.id,
            name: b.title,
            project: live.get(b.project_id)!,
            projectId: b.project_id,
            due: b.due_date,
            left: left / 100,
          });
      }
    }
    return {
      debts: (d.data ?? [])
        .map((r) =>
          debtFromRow(
            r,
            (dp.data ?? []).filter((p) => p.debt_id === r.id),
          ),
        )
        .filter((x) => !isDebitCard(x)),
      investments: (i.data ?? []).map((r) => investmentFromRow(r, ip.data ?? [])),
      goals: (g.data ?? []).map(goalFromRow),
      budget: st?.budget,
      spends: (e.data ?? []).map(spendFromRow),
      tabs: { total: tabsTotal / 100, count: tabsCount },
      bills: { ...bills, total: bills.total / 100 },
      unpaidBills: rb.filter((b) => !b.project_id),
      renewals: (rn.data ?? []).map((r) => ({
        id: r.id,
        name:
          (vh.data ?? []).find((v) => v.id === r.vehicle_id)?.nickname ??
          r.name ??
          r.provider ??
          '',
        doc: r.type,
        expires: r.expires_on,
        url: r.vehicle_id ? `/garage/${r.vehicle_id}` : '/policies',
      })),
      recurring: rb.map((b) => ({
        id: b.id,
        name: b.name,
        amount: Number(b.amount),
        due: billDue(b.start_date, b.every_months, b.paid_count),
        project: b.project,
      })),
    };
  },
  async sentKeys(userId, reminders) {
    const { data } = await admin
      .from('notifications_log')
      .select('kind, ref_type, ref_id, due_date')
      .eq('user_id', userId)
      .in('ref_id', [...new Set(reminders.map((r) => r.refId))])
      // An unpaid bill adds a row a day: only these dates, or the answer outgrows 1000 rows.
      .in('due_date', [...new Set(reminders.map((r) => r.dueDate))]);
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
  async notify(userId, row) {
    // Throw, so a reminder that didn't reach the bell isn't logged as sent.
    const { error } = await admin.from('app_notifications').insert({ user_id: userId, ...row });
    if (error) throw new Error(`inbox insert failed: ${error.message}`);
  },
  async spentToday(userId, iso) {
    const { count } = await admin
      .from('expenses')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('spent_on', iso);
    return (count ?? 0) > 0;
  },
  async purgeOld() {
    const cut = new Date(Date.now() - 60 * 24 * 3600 * 1000).toISOString();
    await admin.from('app_notifications').delete().lt('created_at', cut);
  },
  t(lang, key, vars) {
    const s = dicts[lang]?.[key] ?? dicts.en[key] ?? key;
    return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;
  },
};

Deno.serve((req) => handle(req, deps));
