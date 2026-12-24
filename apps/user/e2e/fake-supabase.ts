// An in-memory stand-in for Supabase Auth, PostgREST and Functions, served through
// page.route so the auth flows run end to end in the browser without a backend.
import type { Page } from '@playwright/test';
import { applyPaymentEdit, type DebtType } from '@dft/core';

/** The slice of Playwright's Route this fake uses; the demo build supplies its own (src/demo). */
export interface Route {
  request(): {
    url(): string;
    method(): string;
    headers(): Record<string, string>;
    postDataJSON(): unknown;
  };
  fulfill(r: {
    status: number;
    contentType?: string;
    headers?: Record<string, string>;
    body?: string;
  }): Promise<void>;
}

// base64url that works in Node and in the browser.
const toB64u = (s: string) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(s)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const fromB64u = (s: string) =>
  new TextDecoder().decode(
    Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)),
  );

export interface FakeUser {
  id: string;
  email: string;
  phone: string;
  password: string;
  fullName: string;
  confirmed: boolean;
  banned?: boolean;
  disabled?: boolean;
  mustChange?: boolean;
  dob?: string;
  annualIncome?: number | null;
  avatarPath?: string | null;
  lang?: 'en' | 'ml';
  currency?: string;
  role?: 'user' | 'admin';
  installSeen?: boolean;
  /** profiles.updated_at: set on every profile update. */
  updatedAt?: string;
}

const OWNED = new Set([
  'debts',
  'debt_payments',
  'investments',
  'investment_payments',
  'goals',
  'user_settings',
  'expenses',
  'incomes',
  'accounts',
  'account_moves',
  'account_links',
  'assets',
  'vehicle_links',
  'renewals',
  'odometer_readings',
  'vehicles',
  'spend_events',
  'credit_tabs',
  'tab_payments',
  'app_notifications',
]);
const b64 = (o: unknown) => toB64u(JSON.stringify(o));
const jwt = (u: FakeUser) =>
  `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.id, email: u.email, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;

export interface FakeState {
  users: FakeUser[];
  features: Record<string, boolean>;
  announcement: string;
  audit: { action: string; target: string | null }[];
  screens: string[];
  codes: [string, string][];
  tables: Record<string, Record<string, unknown>[]>;
  seq: number;
  rowSeq: number;
}

export class FakeSupabase {
  /** `base`: the Supabase URL the app was built with (the GitHub Pages test uses an https one). */
  constructor(readonly base = 'http://supabase.test') {}

  users: FakeUser[] = [];
  features: Record<string, boolean> = { registration: true, otp: true };
  announcement = '';
  storage: string[] = [];
  audit: { action: string; target: string | null }[] = [];
  screens: string[] = [];
  /** Last emailed code per address (sign-up and reset). */
  codes = new Map<string, string>();
  /** Failed password attempts per email; the 4th and later return 429. */
  fails = new Map<string, number>();
  calls: { path: string; body: unknown }[] = [];
  /** Generic row store for data tables (debts, debt_payments, user_settings, …). */
  tables: Record<string, Record<string, unknown>[]> = {};
  private seq = 0;
  private rowSeq = 0;
  /** Milliseconds every data, rpc and storage answer waits (after the change is made): a slow network. */
  delayMs = 0;
  /** Stored files, "<bucket>/<path>". */
  private objects = new Set<string>();
  private lastStamp = 0;
  /** now(), always later than the last one, so every write gets a new updated_at. */
  private stamp(): string {
    this.lastStamp = Math.max(Date.now(), this.lastStamp + 1);
    return new Date(this.lastStamp).toISOString();
  }
  /** Change a row as someone else would (a test plays another person): merges `patch`, new updated_at. */
  touch(table: string, id: string, patch: Record<string, unknown> = {}): void {
    const r = this.rows(table).find((x) => x.id === id);
    if (!r) throw new Error(`fake-supabase: no ${table} row ${id}`);
    Object.assign(r, patch, { updated_at: this.stamp() });
  }

  // ---------------------------------------------------------------- business tracker triggers
  private bptProjectOf(table: string, r: Record<string, unknown>): unknown {
    if (table === 'bpt_projects') return r.id;
    if (table === 'bpt_order_lines')
      return this.rows('bpt_orders').find((o) => o.id === r.order_id)?.project_id;
    return r.project_id;
  }
  // ---------------------------------------------------------------- your data (export, erase, restore)
  private static readonly PERSONAL = [
    'debts',
    'debt_payments',
    'investments',
    'investment_payments',
    'goals',
    'spend_events',
    'expenses',
    'credit_tabs',
    'tab_payments',
    'incomes',
    'recurring_bills',
    'accounts',
    'account_moves',
    'account_links',
  ];
  /** Like account_movements(). */
  private accountMovements(u: FakeUser | undefined) {
    const out: Record<string, unknown>[] = [];
    const add = (account_id: unknown, moved_on: unknown, amount: number, ref: unknown) =>
      out.push({ account_id, moved_on, amount, ref });
    for (const l of this.rows('account_links').filter((r) => r.user_id === u?.id)) {
      const x = this.rows(String(l.source)).find((r) => r.id === l.source_id);
      if (!x || (l.source === 'expenses' && (x.paid_with || x.tab_id))) continue;
      const lent = this.rows('debts').some((d) => d.id === x.debt_id && d.type === 'lent');
      const plus = l.source === 'incomes' || l.source === 'bpt_payments' || lent;
      const on = x.spent_on ?? x.received_on ?? x.paid_on;
      add(l.account_id, on, (plus ? 1 : -1) * Number(x.amount), x.id);
    }
    for (const m of this.rows('account_moves').filter((r) => r.user_id === u?.id)) {
      if (m.from_id) add(m.from_id, m.moved_on, -Number(m.amount), m.id);
      if (m.to_id) add(m.to_id, m.moved_on, Number(m.amount), m.id);
    }
    return out;
  }
  /** Like export_my_data: everything of the user's, groups and projects they are in. */
  private exportFor(u: FakeUser): Record<string, unknown> {
    const mine = (t: string) => this.rows(t).filter((r) => r.user_id === u.id);
    const out: Record<string, unknown> = {
      exported_at: new Date().toISOString(),
      profile: { id: u.id, full_name: u.fullName, email: u.email, phone: u.phone },
      settings: mine('user_settings')[0] ?? null,
      notifications: mine('app_notifications'),
    };
    for (const t of FakeSupabase.PERSONAL) out[t] = mine(t);
    out.split_groups = this.rows('split_groups')
      .filter((g) =>
        this.rows('split_members').some((m) => m.group_id === g.id && m.user_id === u.id),
      )
      .map((g) => ({
        group: g,
        members: this.rows('split_members').filter((m) => m.group_id === g.id),
        expenses: this.rows('split_expenses').filter((e) => e.group_id === g.id),
        settlements: this.rows('split_settlements').filter((e) => e.group_id === g.id),
      }));
    out.business = this.rows('bpt_projects')
      .filter((p) =>
        this.rows('bpt_partners').some((m) => m.project_id === p.id && m.user_id === u.id),
      )
      .map((p) => ({
        project: p,
        partners: this.rows('bpt_partners').filter((m) => m.project_id === p.id),
      }));
    return out;
  }
  private deleteGroups(ids: Set<unknown>) {
    const ex = new Set(
      this.rows('split_expenses')
        .filter((e) => ids.has(e.group_id))
        .map((e) => e.id),
    );
    this.tables.split_expense_shares = this.rows('split_expense_shares').filter(
      (x) => !ex.has(x.expense_id),
    );
    for (const t of ['split_expenses', 'split_settlements', 'split_members'])
      this.tables[t] = this.rows(t).filter((r) => !ids.has(r.group_id));
    this.tables.split_groups = this.rows('split_groups').filter((g) => !ids.has(g.id));
    for (const d of this.rows('debts')) if (ids.has(d.split_group_id)) d.split_group_id = null;
  }
  /** Like erase_my_data (supabase/migrations/20261221000100_your_data.sql). */
  private eraseFor(u: FakeUser) {
    for (const t of [...FakeSupabase.PERSONAL, 'app_notifications'])
      this.tables[t] = this.rows(t).filter((r) => r.user_id !== u.id);
    const st = this.rows('user_settings').find((r) => r.user_id === u.id);
    if (st)
      Object.assign(st, {
        strategy: 'avalanche',
        extra_monthly: 0,
        last_savings_tab: null,
        budget: {
          income: Math.round((u.annualIncome ?? 0) / 12),
          preset: 'jars',
          custom: { ess: 50, fun: 5, debt: 20, goals: 10, inv: 15 },
          housing: null,
          essentials: 0,
          emergency: 0,
          invested_now: 0,
          real_return: 5,
          withdrawal_rate: 4,
        },
        retirement: (() => {
          const age = u.dob ? new Date().getFullYear() - Number(u.dob.slice(0, 4)) : 30;
          return {
            age,
            ret_age: Math.max(60, age),
            life: Math.max(85, age + 1),
            exp: 45000,
            infl: 6,
            pre: 10,
            post: 7,
            step: 10,
            other: 0,
            use_inv: true,
          };
        })(),
        npv: { rate: 10, round: true, options: [] },
        reminders: { push: false, days_before: 1, time: '08:00', tz: 'Asia/Kolkata' },
      });
    const now = this.stamp();
    const unlink = { user_id: null, invite_email: null, invite_phone: null };
    const gone = new Set<unknown>();
    for (const m of this.rows('split_members').filter((x) => x.user_id === u.id)) {
      const others = this.rows('split_members').some(
        (o) => o.group_id === m.group_id && o.user_id && o.id !== m.id,
      );
      if (!others) gone.add(m.group_id);
      else {
        if (m.role === 'owner') {
          for (const g of this.rows('split_groups')) if (g.id === m.group_id) g.locked_at ??= now;
          for (const o of this.rows('split_members'))
            if (o.group_id === m.group_id && !o.user_id) Object.assign(o, unlink);
        }
        Object.assign(m, unlink);
      }
    }
    this.deleteGroups(gone);
    const dropped: Record<string, unknown>[] = [];
    for (const m of this.rows('bpt_partners').filter((x) => x.user_id === u.id)) {
      const others = this.rows('bpt_partners').some(
        (o) => o.project_id === m.project_id && o.user_id && o.id !== m.id,
      );
      if (!others) dropped.push(...this.rows('bpt_projects').filter((p) => p.id === m.project_id));
      else {
        if (m.role === 'owner') {
          for (const p of this.rows('bpt_projects'))
            if (p.id === m.project_id)
              Object.assign(p, { status: 'closed', locked_at: p.locked_at ?? now });
          for (const o of this.rows('bpt_partners'))
            if (o.project_id === m.project_id && !o.user_id) Object.assign(o, unlink);
        }
        Object.assign(m, unlink);
      }
    }
    this.tables.bpt_projects = this.rows('bpt_projects').filter((p) => !dropped.includes(p));
    this.bptDeleted('bpt_projects', dropped, undefined);
    for (const t of Object.keys(this.tables))
      if (t.startsWith('split_') || t.startsWith('bpt_'))
        for (const r of this.rows(t)) {
          if (r.created_by === u.id) r.created_by = null;
          if (r.actor === u.id) r.actor = null;
          if (r.updated_by === u.id) r.updated_by = null;
        }
  }
  /** Like restore_my_data: the sections in the file, all or nothing; another's ids refused. */
  private restoreFor(u: FakeUser, p: Record<string, unknown>): [number, unknown] {
    const secs = FakeSupabase.PERSONAL.filter((t) => Array.isArray(p[t]));
    for (const t of secs)
      for (const r of p[t] as Record<string, unknown>[])
        if (this.rows(t).some((x) => x.id === r.id && x.user_id !== u.id))
          return [
            409,
            {
              code: '23505',
              message: 'Some records in this backup belong to another account.',
              hint: 'backup_conflict',
            },
          ];
    const owns = (t: string, id: unknown, extra?: (r: Record<string, unknown>) => boolean) =>
      id == null ||
      (
        (p[t] as Record<string, unknown>[] | undefined) ??
        this.rows(t).filter((r) => r.user_id === u.id)
      ).some((r) => r.id === id && (!extra || extra(r)));
    const bad = (t: string, ok: (r: Record<string, unknown>) => boolean) =>
      ((p[t] as Record<string, unknown>[] | undefined) ?? []).some((r) => !ok(r));
    if (
      bad('debt_payments', (r) => owns('debts', r.debt_id)) ||
      bad('investment_payments', (r) => owns('investments', r.investment_id)) ||
      bad('tab_payments', (r) => owns('credit_tabs', r.tab_id)) ||
      bad(
        'expenses',
        (r) =>
          owns('debts', r.paid_with, (d) => d.type === 'card') && owns('credit_tabs', r.tab_id),
      )
    )
      return [403, { code: '42501', message: 'new row violates row-level security policy' }];
    // Spends that stay keep their card / tab / event once those are back.
    const links = Array.isArray(p.expenses)
      ? []
      : this.rows('expenses')
          .filter((e) => e.user_id === u.id)
          .map((e) => ({ e, paid_with: e.paid_with, tab_id: e.tab_id, event_id: e.event_id }));
    const pairs: Record<string, string> = {
      debt_payments: 'debts',
      investment_payments: 'investments',
      tab_payments: 'credit_tabs',
    };
    const wipe = new Set(
      secs.flatMap((t) => [
        t,
        ...Object.entries(pairs)
          .filter(([k, v]) => v === t || k === t)
          .flat(),
      ]),
    );
    for (const t of wipe) this.tables[t] = this.rows(t).filter((r) => r.user_id !== u.id);
    const now = this.stamp();
    for (const t of secs)
      for (const r of p[t] as Record<string, unknown>[]) {
        const row: Record<string, unknown> = {
          created_at: now,
          updated_at: now,
          ...r,
          user_id: u.id,
        };
        if (
          t === 'debts' &&
          row.split_group_id &&
          !this.rows('split_members').some(
            (m) => m.group_id === row.split_group_id && m.user_id === u.id,
          )
        )
          row.split_group_id = null;
        if (
          t === 'incomes' &&
          row.bpt_project_id &&
          !this.rows('bpt_partners').some(
            (m) => m.project_id === row.bpt_project_id && m.user_id === u.id,
          )
        )
          row.bpt_project_id = null;
        if (t === 'expenses') {
          row.tab_id ??= null;
          row.event_id ??= null;
        }
        if (t === 'spend_events') this.eventDefaults(row, now.slice(0, 10));
        this.rows(t).push(row);
      }
    for (const l of links) {
      const card = this.rows('debts').some((d) => d.id === l.paid_with && d.user_id === u.id);
      const tab = this.rows('credit_tabs').some((x) => x.id === l.tab_id && x.user_id === u.id);
      l.e.paid_with = card ? l.paid_with : null;
      l.e.tab_id = tab ? l.tab_id : null;
    }
    // Restored or kept, a spend only keeps an event that is still the user's (closed is fine).
    for (const e of this.rows('expenses').filter((x) => x.user_id === u.id)) {
      const has = this.rows('spend_events').some((x) => x.id === e.event_id && x.user_id === u.id);
      if (!has) e.event_id = null;
    }
    const st = this.rows('user_settings').find((r) => r.user_id === u.id);
    if (st && p.settings && typeof p.settings === 'object') {
      const {
        user_id: _u,
        created_at: _c,
        updated_at: _up,
        ...rest
      } = p.settings as Record<string, unknown>;
      Object.assign(st, rest);
    }
    return [200, null];
  }
  private eventDefaults(r: Record<string, unknown>, today: string) {
    r.kind ??= 'other';
    r.start_date ??= today;
    r.end_date ??= null;
    r.budget ??= null;
    r.notes ??= null;
    r.closed_at ??= null;
  }
  private openEvents(uid: unknown) {
    return this.rows('spend_events').filter((e) => e.user_id === uid && e.closed_at == null).length;
  }
  /** Like split_lock_guard / bpt_lock_guard: a view-only group or project takes no changes. */
  private lockedHint(table: string, rows: Record<string, unknown>[]): string | null {
    if (table === 'bpt_projects') return rows.some((r) => r.locked_at) ? 'project_locked' : null;
    if (!table.startsWith('split_')) return null;
    const groupOf = (r: Record<string, unknown>) =>
      table === 'split_groups'
        ? r.id
        : table === 'split_expense_shares'
          ? this.rows('split_expenses').find((e) => e.id === r.expense_id)?.group_id
          : r.group_id;
    return rows.some((r) =>
      this.rows('split_groups').some((g) => g.id === groupOf(r) && g.locked_at),
    )
      ? 'group_locked'
      : null;
  }

  /** Like guard_bpt_child: a closed project takes no changes (the project row itself may reopen). */
  private bptClosed(table: string, rows: Record<string, unknown>[], body: unknown): boolean {
    if (table === 'bpt_activity') return false;
    if (table === 'bpt_projects') {
      const b = (body ?? {}) as Record<string, unknown>;
      return 'status' in b ? false : rows.some((r) => r.status === 'closed');
    }
    return rows.some((r) => {
      const pid = this.bptProjectOf(table, r);
      return this.rows('bpt_projects').some((p) => p.id === pid && p.status === 'closed');
    });
  }
  private bptLog(
    pid: unknown,
    u: FakeUser | undefined,
    kind: string,
    detail: Record<string, unknown>,
  ) {
    if (!u) return;
    this.rows('bpt_activity').push({
      id: `30000000-0000-4000-8000-${String(++this.rowSeq).padStart(12, '0')}`,
      project_id: pid,
      actor: u.id,
      kind,
      detail,
      created_at: new Date(Date.now() + this.rowSeq).toISOString(),
    });
    // bpt_notify: other linked partners hear about money moving.
    if (kind !== 'bill_pay_add' && kind !== 'payment_add') return;
    const who = this.rows('bpt_partners').find(
      (m) => m.project_id === pid && m.user_id === u.id,
    )?.display_name;
    const project = this.rows('bpt_projects').find((p) => p.id === pid)?.name;
    for (const m of this.rows('bpt_partners'))
      if (m.project_id === pid && m.user_id && m.user_id !== u.id)
        this.rows('app_notifications').push({
          id: `40000000-0000-4000-8000-${String(++this.rowSeq).padStart(12, '0')}`,
          user_id: m.user_id,
          kind: 'biz_activity',
          vars: { what: kind, project, who, ...detail },
          url: `/business/${String(pid)}`,
          read_at: null,
          created_at: new Date(Date.now() + this.rowSeq).toISOString(),
        });
  }
  private bptDetail(
    table: string,
    r: Record<string, unknown>,
  ): [string, Record<string, unknown>] | null {
    const name = (id: unknown) => this.rows('bpt_partners').find((p) => p.id === id)?.display_name;
    switch (table) {
      case 'bpt_expenses':
        return ['expense', { title: r.title, amount: r.amount }];
      case 'bpt_orders':
        return ['order', { name: r.customer_name }];
      case 'bpt_payments':
        return [
          'payment',
          {
            amount: r.amount,
            name: this.rows('bpt_orders').find((o) => o.id === r.order_id)?.customer_name,
          },
        ];
      case 'bpt_payouts':
        return ['payout', { amount: r.amount, from: name(r.from_partner), to: name(r.to_partner) }];
      case 'bpt_capital':
        return ['capital', { amount: r.amount, kind: r.kind, name: name(r.partner_id) }];
      case 'bpt_partners':
        return ['partner', { name: r.display_name }];
      case 'bpt_expense_payments':
        return [
          'bill_pay',
          {
            amount: r.amount,
            title: this.rows('bpt_expenses').find((e) => e.id === r.expense_id)?.title,
            name: name(r.paid_by),
          },
        ];
      default:
        return null;
    }
  }
  private bptInserted(table: string, made: Record<string, unknown>[], u: FakeUser | undefined) {
    const now = this.stamp();
    const defaults: Record<string, Record<string, unknown>> = {
      bpt_projects: {
        status: 'active',
        split_mode: 'equal',
        rest_mode: 'equal',
        currency: 'INR',
        next_invoice: 1,
        next_receipt: 1,
        description: null,
        end_date: null,
        is_sample: false,
        start_date: now.slice(0, 10),
      },
      bpt_partners: {
        user_id: null,
        role: 'partner',
        share_pct: 0,
        fixed_fee: 0,
        invite_email: null,
        joined_at: null,
        last_seen_at: null,
      },
      bpt_products: { unit_cost: null, sort: 0 },
      bpt_expenses: {
        mode: null,
        paid_by: null,
        is_personal: false,
        receipt_path: null,
        category: 'other',
        supplier: null,
        due_date: null,
      },
      bpt_expense_payments: { mode: null },
      bpt_orders: {
        status: 'to_make',
        discount: 0,
        delivery_charge: 0,
        delivery_date: null,
        customer_phone: null,
        customer_email: null,
        customer_address: null,
        notes: null,
      },
      bpt_order_lines: { product_id: null, unit_cost: null, sort: 0 },
      bpt_payments: { mode: null },
      bpt_payouts: { mode: null },
      bpt_capital: { mode: null, note: null },
    };
    for (const r of made)
      for (const [k, v] of Object.entries(defaults[table] ?? {})) if (r[k] === undefined) r[k] = v;
    if (table === 'bpt_projects')
      for (const p of made) {
        p.created_by = u?.id;
        this.rows('bpt_partners').push({
          id: `20000000-0000-4000-8000-${String(++this.rowSeq).padStart(12, '0')}`,
          project_id: p.id,
          user_id: u?.id,
          display_name: u?.fullName ?? 'Owner',
          invite_email: null,
          role: 'owner',
          share_pct: 0,
          fixed_fee: 0,
          joined_at: now,
          last_seen_at: now,
          created_at: now,
          updated_at: now,
        });
      }
    if (table === 'bpt_partners')
      for (const m of made) {
        // link_bpt_invite: an invite to an existing account links at once.
        // By email only: numbers aren't verified.
        m.invite_phone ??= null;
        const hit = m.invite_email
          ? this.users.find((x) => x.email.toLowerCase() === m.invite_email)
          : undefined;
        const taken =
          hit &&
          this.rows('bpt_partners').some(
            (x) => x !== m && x.project_id === m.project_id && x.user_id === hit.id,
          );
        if (hit && !taken) {
          m.user_id = hit.id;
          m.display_name = hit.fullName;
          m.joined_at = now;
        }
      }
    for (const r of made) {
      const d = this.bptDetail(table, r);
      if (d) this.bptLog(this.bptProjectOf(table, r), u, `${d[0]}_add`, d[1]);
    }
  }
  private bptUpdated(
    table: string,
    old: Record<string, unknown>,
    r: Record<string, unknown>,
    u: FakeUser | undefined,
  ) {
    if (table === 'bpt_projects') {
      if (old.status !== r.status) this.bptLog(r.id, u, `project_${String(r.status)}`, {});
      return;
    }
    if (table === 'bpt_partners') {
      // Only a placeholder becoming a real partner is logged.
      if (!old.user_id && r.user_id)
        this.bptLog(r.project_id, u, 'partner_joined', { name: r.display_name });
      return;
    }
    const d = this.bptDetail(table, r);
    if (!d) return;
    if (table === 'bpt_orders' && old.status !== r.status)
      this.bptLog(r.project_id, u, 'order_status', { ...d[1], status: r.status });
    else this.bptLog(this.bptProjectOf(table, r), u, `${d[0]}_edit`, d[1]);
  }
  private bptDeleted(table: string, hit: Record<string, unknown>[], u: FakeUser | undefined) {
    const ids = new Set(hit.map((r) => r.id));
    if (table === 'bpt_projects') {
      const orders = new Set(
        this.rows('bpt_orders')
          .filter((o) => ids.has(o.project_id))
          .map((o) => o.id),
      );
      this.tables.bpt_order_lines = this.rows('bpt_order_lines').filter(
        (l) => !orders.has(l.order_id),
      );
      for (const t of Object.keys(this.tables))
        if (t.startsWith('bpt_') && t !== 'bpt_order_lines')
          this.tables[t] = this.rows(t).filter((r) => !ids.has(r.project_id));
      for (const i of this.rows('incomes')) if (ids.has(i.bpt_project_id)) i.bpt_project_id = null;
      this.tables.recurring_bills = this.rows('recurring_bills').filter(
        (b) => !ids.has(b.project_id),
      );
      return;
    }
    if (table === 'bpt_orders') {
      this.tables.bpt_order_lines = this.rows('bpt_order_lines').filter(
        (l) => !ids.has(l.order_id),
      );
      this.tables.bpt_payments = this.rows('bpt_payments').filter((l) => !ids.has(l.order_id));
      for (const i of this.rows('bpt_invoices')) if (ids.has(i.order_id)) i.order_id = null;
    }
    if (table === 'bpt_expenses')
      // on delete cascade, without a log line per payment (like bpt_log)
      this.tables.bpt_expense_payments = this.rows('bpt_expense_payments').filter(
        (x) => !ids.has(x.expense_id),
      );
    for (const r of hit) {
      const d = this.bptDetail(table, r);
      if (d) this.bptLog(this.bptProjectOf(table, r), u, `${d[0]}_del`, d[1]);
    }
  }
  /** Like bpt_save_order: the order and its items in one step. */
  private bptSaveOrder(
    route: Route,
    body: unknown,
    json: (status: number, data: unknown) => Promise<void>,
  ) {
    const u = this.byToken(route);
    const b = body as Record<string, unknown>;
    const proj = this.rows('bpt_projects').find((p) => p.id === b.p_project);
    if (!u) return json(403, { code: '28000', message: 'Not signed in' });
    if (!Array.isArray(b.p_lines) || b.p_lines.length > 100)
      return json(400, { code: '22023', message: 'Up to 100 items' });
    if (!proj || !this.inProject(proj.id, u.id))
      return json(403, { code: '42501', message: 'Not allowed' });
    const fields = b.p_order as Record<string, unknown>;
    let order = b.p_id
      ? this.rows('bpt_orders').find((o) => o.id === b.p_id && o.project_id === proj.id)
      : undefined;
    if (b.p_new && b.p_id) {
      // A repeat of a new order: it landed already.
      if (order) return json(200, { id: order.id, updated_at: order.updated_at });
      if (this.rows('bpt_orders').some((o) => o.id === b.p_id))
        return json(403, { code: '42501', message: 'Not allowed' });
    } else if (b.p_id) {
      const clash = this.clash(order, b.p_base);
      if (clash) return json(409, clash);
      if (!order) return json(400, { code: '22023', message: 'Order not found' });
    }
    if (proj.status === 'closed')
      return json(403, {
        code: '42501',
        message: 'This project is closed.',
        hint: 'project_closed',
      });
    const now = this.stamp();
    if (order) {
      const before = { ...order };
      Object.assign(order, fields, { updated_at: now });
      this.bptUpdated('bpt_orders', before, order, u);
    } else {
      order = {
        id: b.p_id ?? `10000000-0000-4000-8000-${String(++this.rowSeq).padStart(12, '0')}`,
        project_id: proj.id,
        created_by: u.id,
        created_at: now,
        updated_at: now,
        ...fields,
      };
      this.rows('bpt_orders').push(order);
      this.bptInserted('bpt_orders', [order], u);
    }
    const oid = order.id;
    this.tables.bpt_order_lines = this.rows('bpt_order_lines').filter((l) => l.order_id !== oid);
    (b.p_lines as Record<string, unknown>[]).forEach((l, i) =>
      this.rows('bpt_order_lines').push({
        order_id: oid,
        sort: i,
        created_at: now,
        updated_at: now,
        ...l,
        id: l.id ?? `10000000-0000-4000-8000-${String(++this.rowSeq).padStart(12, '0')}`,
      }),
    );
    return json(200, { id: oid, updated_at: order.updated_at });
  }
  /** Like check_bill_paid: what is paid can't pass the bill. */
  private billOverpaid(expenseId: unknown, amount: number, skip?: unknown): boolean {
    const bill = this.rows('bpt_expenses').find((e) => e.id === expenseId);
    const paid = this.rows('bpt_expense_payments')
      .filter((x) => x.expense_id === expenseId && x.id !== skip)
      .reduce((s, x) => s + Number(x.amount), 0);
    return !bill || paid + amount > Number(bill.amount) + 1e-9;
  }
  /** Like both expense saves: an edit without a `note` key keeps the old one. */
  private savedNote(e: Record<string, unknown>, old?: Record<string, unknown>) {
    return 'note' in e ? String(e.note ?? '').trim() || null : (old?.note ?? null);
  }
  /** Like bpt_save_expense: the bill and (optionally) a first payment in one step. */
  private bptSaveExpense(
    route: Route,
    body: unknown,
    json: (status: number, data: unknown) => Promise<void>,
  ) {
    const u = this.byToken(route);
    const b = body as Record<string, unknown>;
    const proj = this.rows('bpt_projects').find((p) => p.id === b.p_project);
    if (!u) return json(403, { code: '28000', message: 'Not signed in' });
    if (!proj || !this.inProject(proj.id, u.id))
      return json(403, { code: '42501', message: 'Not allowed' });
    let bill = b.p_id
      ? this.rows('bpt_expenses').find((x) => x.id === b.p_id && x.project_id === proj.id)
      : undefined;
    const pay0 = b.p_payment as Record<string, unknown> | null;
    const own = pay0?.id
      ? this.rows('bpt_expense_payments').find((x) => x.id === pay0.id)
      : undefined;
    if (own && own.expense_id !== b.p_id)
      return json(400, { code: '22023', message: 'That payment is on another bill' });
    // The bill's own payment, clash-checked by its base: changed or gone both read 'changed'.
    if (pay0?.base && own?.updated_at !== pay0.base)
      return json(409, { code: 'PT409', message: 'changed', hint: 'changed' });
    if (b.p_new && b.p_id) {
      // A repeat of a new bill: it landed already.
      if (bill) return json(200, { id: bill.id, updated_at: bill.updated_at });
      if (this.rows('bpt_expenses').some((x) => x.id === b.p_id))
        return json(403, { code: '42501', message: 'Not allowed' });
    } else if (b.p_id) {
      const clash = this.clash(bill, b.p_base);
      if (clash) return json(409, clash);
      if (!bill) return json(400, { code: '22023', message: 'Expense not found' });
    }
    if (proj.status === 'closed')
      return json(403, {
        code: '42501',
        message: 'This project is closed.',
        hint: 'project_closed',
      });
    const e = b.p_expense as Record<string, unknown>;
    const pay = b.p_payment as Record<string, unknown> | null;
    const fields = {
      title: e.title,
      amount: Number(e.amount),
      spent_on: e.spent_on,
      category: e.category ?? 'other',
      is_personal: Boolean(e.is_personal),
      receipt_path: e.receipt_path || null,
      supplier: String(e.supplier ?? '').trim() || null,
      due_date: e.due_date || null,
      note: this.savedNote(e, bill),
      order_id: 'order_id' in e ? e.order_id : (bill?.order_id ?? null),
      gst: 'gst' in e ? e.gst : (bill?.gst ?? null),
    };
    const now = this.stamp();
    // The payment checked before anything is written: the server's call is one transaction.
    const overpaid = () =>
      !!pay &&
      typeof pay === 'object' &&
      this.rows('bpt_expense_payments')
        .filter((x) => bill && x.expense_id === bill.id && x !== own)
        .reduce((s, x) => s + Number(x.amount), Number(pay.amount)) >
        fields.amount + 1e-9;
    const overpaidErr = {
      code: '22023',
      message: 'That is more than is left to pay on this bill.',
      hint: 'overpaid',
    };
    if (bill) {
      const id = bill.id;
      // The bill's own payment moves with it (the server orders the two writes to fit).
      const paid = this.rows('bpt_expense_payments')
        .filter((x) => x.expense_id === id)
        .reduce((s, x) => s + (x === own ? Number(pay0!.amount) : Number(x.amount)), 0);
      // As the server orders the writes: a growing payment goes after the bill, so the bill is
      // first checked against what was paid before (below_paid), then the payment (overpaid).
      const paidBefore = this.rows('bpt_expense_payments')
        .filter((x) => x.expense_id === id)
        .reduce((s, x) => s + Number(x.amount), 0);
      const grows = !!own && Number(pay0!.amount) > Number(own.amount);
      if (fields.amount < paid || (grows && fields.amount < paidBefore))
        return json(
          400,
          grows && fields.amount >= paidBefore
            ? {
                code: '22023',
                message: 'That is more than is left to pay on this bill.',
                hint: 'overpaid',
              }
            : {
                code: '22023',
                message: "The bill can't be less than what is already paid.",
                hint: 'below_paid',
              },
        );
      if (overpaid()) return json(400, overpaidErr);
      const before = { ...bill };
      Object.assign(bill, fields, { updated_at: now });
      this.bptUpdated('bpt_expenses', before, bill, u);
    } else {
      if (overpaid()) return json(400, overpaidErr);
      bill = {
        id: b.p_id ?? `10000000-0000-4000-8000-${String(++this.rowSeq).padStart(12, '0')}`,
        project_id: proj.id,
        created_by: u.id,
        created_at: now,
        updated_at: now,
        ...fields,
      };
      this.rows('bpt_expenses').push(bill);
      this.bptInserted('bpt_expenses', [bill], u);
    }
    if (own && pay) {
      const before = { ...own };
      Object.assign(own, {
        amount: Number(pay.amount),
        paid_on: pay.paid_on ?? own.paid_on,
        paid_by: pay.paid_by ?? own.paid_by,
        mode: pay.mode || null,
        updated_at: now,
      });
      this.bptUpdated('bpt_expense_payments', before, own, u);
    }
    if (pay && typeof pay === 'object' && !own) {
      const row = {
        id: pay.id ?? `10000000-0000-4000-8000-${String(++this.rowSeq).padStart(12, '0')}`,
        project_id: proj.id,
        expense_id: bill.id,
        amount: Number(pay.amount),
        paid_on: pay.paid_on ?? now.slice(0, 10),
        paid_by: pay.paid_by,
        mode: pay.mode || null,
        created_by: u.id,
        created_at: now,
        updated_at: now,
      };
      this.rows('bpt_expense_payments').push(row);
      this.bptInserted('bpt_expense_payments', [row], u);
    }
    return json(200, { id: bill.id, updated_at: bill.updated_at });
  }
  /** Like the recurring_bills policy: my own bill, or one of a project I am in. */
  private seesBill(b: Record<string, unknown>, uid: unknown): boolean {
    return (!!uid && b.user_id === uid) || this.inProject(b.project_id, uid);
  }
  /** Like bill_pay and bill_unpay: the entry and the bill's next date in one step, once. */
  private async billPay(
    undo: boolean,
    route: Route,
    body: unknown,
    json: (status: number, data: unknown) => Promise<void>,
  ) {
    const u = this.byToken(route);
    const b = body as Record<string, unknown>;
    const bill = this.rows('recurring_bills').find(
      (x) => x.id === b.p_id && this.seesBill(x, u?.id),
    );
    if (!u || !bill) return json(409, { code: 'PT409', message: 'deleted', hint: 'deleted' });
    if (this.bptClosed('recurring_bills', [bill], null))
      return json(403, {
        code: '42501',
        message: 'This project is closed.',
        hint: 'project_closed',
      });
    const table = bill.project_id ? 'bpt_expenses' : 'expenses';
    const entry = () => this.rows(table).find((x) => x.id === b.p_entry);
    const old = entry();
    const count = Number(b.p_paid_count);
    const fits = undo
      ? bill.last_entry === b.p_entry && bill.paid_count === count + 1
      : bill.paid_count === count;
    if (undo === !!old && !fits)
      return json(409, { code: 'PT409', message: 'changed', hint: 'changed' });
    if (undo ? fits : !old) {
      if (undo) {
        this.tables[table] = this.rows(table).filter((x) => x !== old);
        if (old && bill.project_id) this.bptDeleted(table, [old], u);
      } else if (bill.project_id) {
        const pay = { amount: b.p_amount, paid_on: b.p_paid_on };
        const p_expense = { ...pay, title: bill.name, note: bill.name, spent_on: b.p_paid_on };
        const p_payment = { ...pay, id: b.p_pay, paid_by: b.p_paid_by };
        const p = { p_project: bill.project_id, p_id: b.p_entry, p_new: true };
        await this.bptSaveExpense(route, { ...p, p_expense, p_payment }, async () => {});
      } else {
        const now = this.stamp();
        this.rows('expenses').push({
          id: b.p_entry,
          user_id: u.id,
          amount: b.p_amount,
          jar: 'needs',
          category: bill.kind === 'rent' ? 'rent' : 'bills',
          note: bill.name,
          spent_on: b.p_paid_on,
          paid_with: null,
          tab_id: bill.tab_id ?? null,
          event_id: bill.event_id ?? null,
          created_at: now,
          updated_at: now,
        });
      }
      Object.assign(bill, {
        paid_count: undo ? count : count + 1,
        last_entry: undo ? null : b.p_entry,
        amount: b.p_amount,
        updated_at: this.stamp(),
      });
    }
    return json(200, {
      [String(bill.id)]: bill.updated_at,
      ...(!undo && bill.project_id ? { [String(b.p_entry)]: entry()?.updated_at } : {}),
    });
  }
  private bptSaveInvoice(
    route: Route,
    body: unknown,
    json: (status: number, data: unknown) => Promise<void>,
  ) {
    const u = this.byToken(route);
    const b = body as Record<string, unknown>;
    const proj = this.rows('bpt_projects').find((p) => p.id === b.p_project);
    if (
      !u ||
      !proj ||
      !this.rows('bpt_partners').some((m) => m.project_id === proj.id && m.user_id === u.id)
    )
      return json(403, { code: '42501', message: 'Not a partner in this project.' });
    const again = b.p_id
      ? this.rows('bpt_invoices').find((i) => i.id === b.p_id && i.project_id === proj.id)
      : undefined;
    if (again) return json(200, { id: again.id, number: again.number });
    if (proj.status === 'closed')
      return json(403, {
        code: '42501',
        message: 'This project is closed.',
        hint: 'project_closed',
      });
    const invs = this.rows('bpt_invoices');
    let number = typeof b.p_number === 'string' && b.p_number.trim() ? b.p_number.trim() : null;
    const old = b.p_replaces
      ? invs.find((i) => i.id === b.p_replaces && !i.replaced_by)
      : undefined;
    if (b.p_replaces && !old)
      return json(400, { code: '22023', message: 'That invoice was already replaced.' });
    if (old) number = old.number as string | null;
    else if (b.p_auto) {
      const key = b.p_kind === 'invoice' ? 'next_invoice' : 'next_receipt';
      const taken = (x: string) =>
        invs.some((i) => i.project_id === proj.id && i.number === x && !i.replaced_by);
      const make = (k: number) =>
        `${b.p_kind === 'invoice' ? 'INV' : 'RCPT'}-${String(proj.start_date).slice(0, 4)}-${String(k).padStart(3, '0')}`;
      let n = Number(proj[key]);
      while (taken(make(n))) n++;
      proj[key] = n + 1;
      number = make(n);
    }
    if (
      number &&
      !old &&
      invs.some((i) => i.project_id === proj.id && i.number === number && !i.replaced_by)
    )
      return json(409, {
        code: '23505',
        message: 'That number is already used.',
        hint: 'number_taken',
      });
    const now = this.stamp();
    const id =
      (b.p_id as string | undefined) ??
      `40000000-0000-4000-8000-${String(++this.rowSeq).padStart(12, '0')}`;
    invs.push({
      id,
      project_id: proj.id,
      order_id: b.p_order ?? null,
      payment_id: b.p_payment ?? null,
      kind: b.p_kind,
      number,
      replaced_by: null,
      data: { ...(b.p_data as object), number },
      created_by: u.id,
      created_at: now,
      updated_at: now,
    });
    if (old) old.replaced_by = id;
    this.bptLog(proj.id, u, `${String(b.p_kind)}_add`, { number });
    return json(200, { id, number });
  }

  // ---------------------------------------------------------------- offline sync rpcs (spec 2026-12-24)
  private inGroup(gid: unknown, uid: unknown): boolean {
    return !!uid && this.rows('split_members').some((m) => m.group_id === gid && m.user_id === uid);
  }
  private inProject(pid: unknown, uid: unknown): boolean {
    return (
      !!uid && this.rows('bpt_partners').some((m) => m.project_id === pid && m.user_id === uid)
    );
  }
  /** Like the p_base checks: PT409 'deleted' or 'changed', or null when the save may go on. */
  private clash(row: Record<string, unknown> | undefined, base: unknown) {
    if (base == null) return null;
    if (!row) return { code: 'PT409', message: 'deleted', hint: 'deleted' };
    return row.updated_at === base ? null : { code: 'PT409', message: 'changed', hint: 'changed' };
  }
  private newRowId() {
    return `10000000-0000-4000-8000-${String(++this.rowSeq).padStart(12, '0')}`;
  }

  /** Like record_debt_payment: applyPayment on the stored balance; a repeat id changes nothing. */
  private recordDebtPayment(u: FakeUser, b: Record<string, unknown>): [number, unknown] {
    const amount = Number(b.p_amount);
    if (!(amount > 0) || !b.p_paid_on) return [400, { code: '22023', message: 'Invalid payment' }];
    const d = this.rows('debts').find((x) => x.id === b.p_debt && x.user_id === u.id);
    if (!d) return [403, { code: '42501', message: 'Not allowed' }];
    const answer = () => ({
      id: b.p_id,
      debt_updated_at: d.updated_at,
      balance: d.balance,
      closed: d.closed,
    });
    const had = this.rows('debt_payments').find((x) => x.id === b.p_id);
    if (had)
      return had.debt_id === d.id
        ? [200, answer()]
        : [403, { code: '42501', message: 'Not allowed' }];
    const bal0 = Number(d.balance);
    let bal = bal0;
    let months = d.months_paid as number | null;
    let interest: number | null = null;
    let due: number | null = null;
    let added: number | null = null;
    if (d.type === 'loan' || d.type === 'gold') {
      const i =
        d.type === 'loan'
          ? (bal0 * Number(d.interest_rate)) / 1200
          : Number(d.monthly_interest ?? 0);
      interest = Math.round(Math.min(i, amount));
      due = i;
      bal = Math.max(0, bal0 - Math.max(0, amount - i));
    } else if (d.type === 'chitty') {
      const inst = Number(d.instalment ?? 0);
      const paid = Number(d.months_paid ?? 0);
      months = Math.min(
        Number(d.total_months ?? 0),
        paid + Math.max(1, Math.round(amount / (inst || amount))),
      );
      added = months - paid;
      bal = (Number(d.total_months ?? 0) - months) * inst;
    } else bal = Math.max(0, bal0 - amount);
    bal = Math.round(bal * 100) / 100;
    if (bal <= 0.5) bal = 0;
    const now = this.stamp();
    this.rows('debt_payments').push({
      id: b.p_id,
      user_id: u.id,
      debt_id: d.id,
      paid_on: b.p_paid_on,
      amount: Math.round(amount * 100) / 100,
      interest_part: interest,
      principal_part: d.type === 'chitty' ? null : bal0 - bal,
      months_applied: added,
      interest_due: due,
      created_at: now,
      updated_at: now,
    });
    const closing = !d.closed && bal === 0;
    Object.assign(d, {
      balance: bal,
      months_paid: months,
      closed: !!d.closed || bal === 0,
      ...(closing ? { closed_at: now } : {}),
      updated_at: now,
    });
    return [200, answer()];
  }
  /**
   * Like update_debt_payment: applyPaymentEdit on the stored rows (the old payment taken back,
   * the new amount applied). Gone or someone else's: the same payment_gone.
   */
  private updateDebtPayment(u: FakeUser, b: Record<string, unknown>): [number, unknown] {
    const amount = Math.round(Number(b.p_amount) * 100) / 100;
    const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
    if (!(amount > 0) || amount > 1e9 || !b.p_paid_on || String(b.p_paid_on) > today)
      return [400, { code: '22023', message: 'Invalid payment' }];
    // Gone, or someone else's (row security hides it): the same answer either way.
    const p = this.rows('debt_payments').find((x) => x.id === b.p_id && x.user_id === u.id);
    if (!p) return [400, { code: '22023', message: 'Payment not found', hint: 'payment_gone' }];
    const d = this.rows('debts').find((x) => x.id === p.debt_id)!;
    const now = this.stamp();
    const changed = Number(p.amount) !== amount || p.paid_on !== b.p_paid_on;
    if (Number(p.amount) !== amount) {
      const num = (v: unknown) => (v == null ? null : Number(v));
      const e = applyPaymentEdit(
        {
          id: String(d.id),
          name: String(d.name),
          type: d.type as DebtType,
          balance: Number(d.balance),
          instalment: num(d.instalment),
          totalMonths: num(d.total_months),
          monthsPaid: num(d.months_paid),
          closed: !!d.closed,
        },
        {
          amount: Number(p.amount),
          interest: num(p.interest_part),
          principal: num(p.principal_part),
          months: num(p.months_applied),
          interestDue: num(p.interest_due),
        },
        amount,
      );
      const lg = d.type === 'loan' || d.type === 'gold';
      Object.assign(p, {
        amount,
        interest_part: lg ? e.interest : p.interest_part,
        principal_part: e.principal,
        months_applied: e.monthsApplied,
      });
      Object.assign(d, {
        balance: e.balance,
        months_paid: e.monthsPaid,
        closed: e.closed,
        closed_at: !e.closed ? null : d.closed ? d.closed_at : now,
        updated_at: now,
      });
    }
    if (changed) Object.assign(p, { paid_on: b.p_paid_on, updated_at: now });
    return [200, { id: p.id, debt_updated_at: d.updated_at, balance: d.balance, closed: d.closed }];
  }
  /** Like delete_debt_payment: puts back what the payment took; gone or not yours: no-op. */
  private deleteDebtPayment(u: FakeUser, b: Record<string, unknown>) {
    const p = this.rows('debt_payments').find((x) => x.id === b.p_id && x.user_id === u.id);
    if (!p) return;
    const d = this.rows('debts').find((x) => x.id === p.debt_id)!;
    this.tables.debt_payments = this.rows('debt_payments').filter((x) => x !== p);
    let months = d.months_paid as number | null;
    let bal: number;
    if (d.type === 'chitty') {
      const inst = Number(d.instalment ?? 0);
      months = Math.max(
        0,
        Number(d.months_paid ?? 0) -
          Number(p.months_applied ?? Math.max(1, Math.round(Number(p.amount) / (inst || 1)))),
      );
      bal = (Number(d.total_months ?? 0) - months) * inst;
    } else bal = Number(d.balance) + Number(p.principal_part ?? p.amount);
    const reopen = Number(d.balance) <= 0.5 && bal > 0.5;
    Object.assign(d, {
      balance: Math.round(bal * 100) / 100,
      months_paid: months,
      closed: !!d.closed && !reopen,
      ...(d.closed && reopen ? { closed_at: null } : {}),
      updated_at: this.stamp(),
    });
  }
  /** Like undo_delete: the row and its payments back as they were; any already there: no-op. */
  private undoDelete(u: FakeUser, b: Record<string, unknown>): [number, unknown] {
    const kids: Record<string, string> = {
      debts: 'debt_payments',
      investments: 'investment_payments',
      goals: '',
    };
    const t = String(b.p_table);
    if (!(t in kids)) return [400, { code: '22023', message: 'Not undoable here' }];
    const row: Record<string, unknown> = { ...(b.p_row as Record<string, unknown>), user_id: u.id };
    const children = ((b.p_children ?? []) as Record<string, unknown>[]).map((c) => ({
      ...c,
      user_id: u.id,
    }));
    const taken = (table: string, r: Record<string, unknown>) =>
      this.rows(table).some((x) => x.id === r.id);
    if (taken(t, row) || (kids[t] && children.some((c) => taken(kids[t]!, c)))) return [200, null];
    if (t === 'debts' && row.split_group_id != null && !this.inGroup(row.split_group_id, u.id))
      row.split_group_id = null;
    this.rows(t).push(row);
    if (kids[t]) this.rows(kids[t]!).push(...children);
    return [200, null];
  }

  /** Like split_save_group: the group and its members in one step. */
  private splitSaveGroup(u: FakeUser, b: Record<string, unknown>): [number, unknown] {
    const members = b.p_members as Record<string, unknown>[];
    if (!Array.isArray(members) || members.length > 100)
      return [400, { code: '22023', message: 'Up to 100 members' }];
    const now = this.stamp();
    let g = this.rows('split_groups').find((x) => x.id === b.p_id);
    if (!g && b.p_base == null && !this.rows('split_groups').some((x) => x.id === b.p_id)) {
      g = {
        id: b.p_id,
        name: String(b.p_name).trim(),
        created_by: u.id,
        is_sample: false,
        locked_at: null,
        created_at: now,
        updated_at: now,
      };
      this.rows('split_groups').push(g);
      this.rows('split_members').push({
        id: b.p_owner_member ?? this.newRowId(),
        group_id: g.id,
        user_id: u.id,
        display_name: u.fullName || 'Owner',
        role: 'owner',
        invite_email: null,
        invite_phone: null,
        created_at: now,
        updated_at: now,
      });
    }
    if (!g || !this.inGroup(g.id, u.id)) return [403, { code: '42501', message: 'Not allowed' }];
    if (g.locked_at)
      return [403, { code: '42501', message: 'This group is view-only.', hint: 'group_locked' }];
    const owner = this.rows('split_members').some(
      (m) => m.group_id === g.id && m.user_id === u.id && m.role === 'owner',
    );
    if (b.p_base != null && g.updated_at !== b.p_base)
      return [409, { code: 'PT409', message: 'changed', hint: 'changed' }];
    // Only the owner renames the group or removes members; one with entries can't go (nothing
    // saved).
    const removed = new Set((b.p_removed ?? []) as unknown[]);
    const gone = this.rows('split_members').filter(
      (m) => m.group_id === g.id && m.role !== 'owner' && removed.has(m.id),
    );
    // With no base ("Keep mine") a member's old copy of the name is ignored, not a rename.
    const renamed = b.p_base != null && String(b.p_name).trim() !== g.name;
    if (!owner && (renamed || gone.length))
      return [
        403,
        { code: '42501', message: 'Only the owner can change this.', hint: 'owner_only' },
      ];
    const used = (id: unknown) =>
      this.rows('split_expenses').some((e) => e.group_id === g.id && e.paid_by === id) ||
      this.rows('split_expense_shares').some((x) => x.member_id === id) ||
      this.rows('split_settlements').some((x) => x.from_member === id || x.to_member === id);
    if (gone.some((m) => used(m.id)))
      return [400, { code: '23503', message: 'That member has entries.', hint: 'member_used' }];
    if (owner) Object.assign(g, { name: String(b.p_name).trim(), updated_at: now });
    this.tables.split_members = this.rows('split_members').filter((m) => !gone.includes(m));
    for (const x of members) {
      const fields = {
        display_name: String(x.display_name).trim(),
        invite_email: x.invite_email ?? null,
        invite_phone: x.invite_phone ?? null,
      };
      const m = this.rows('split_members').find((r) => r.id === x.id);
      if (m) {
        if (m.group_id === g.id && !m.user_id) Object.assign(m, fields, { updated_at: now });
      } else
        this.rows('split_members').push({
          id: x.id,
          group_id: g.id,
          user_id: null,
          role: 'member',
          ...fields,
          created_at: now,
          updated_at: now,
        });
    }
    return [200, { id: g.id, updated_at: g.updated_at }];
  }
  /** Like split_save_expense: the expense and a full replace of its shares. */
  private splitSaveExpense(u: FakeUser, b: Record<string, unknown>): [number, unknown] {
    const shares = b.p_shares as Record<string, unknown>[];
    if (!Array.isArray(shares) || shares.length > 100)
      return [400, { code: '22023', message: 'Up to 100 shares' }];
    if (!this.inGroup(b.p_group, u.id)) return [403, { code: '42501', message: 'Not allowed' }];
    let x = this.rows('split_expenses').find((r) => r.id === b.p_id && r.group_id === b.p_group);
    const clash = this.clash(x, b.p_base);
    if (clash) return [409, clash];
    if (this.rows('split_groups').some((g) => g.id === b.p_group && g.locked_at))
      return [403, { code: '42501', message: 'This group is view-only.', hint: 'group_locked' }];
    if (!x && this.rows('split_expenses').some((r) => r.id === b.p_id))
      return [403, { code: '42501', message: 'Not allowed' }];
    const e = b.p_expense as Record<string, unknown>;
    const now = this.stamp();
    const fields = {
      title: e.title,
      amount: Number(e.amount),
      paid_by: e.paid_by,
      spent_on: e.spent_on ?? x?.spent_on ?? now.slice(0, 10),
      category: e.category ?? x?.category ?? 'other',
      mode: e.mode ?? x?.mode ?? 'equal',
      note: this.savedNote(e, x),
    };
    if (x) Object.assign(x, fields, { updated_at: now });
    else {
      x = { id: b.p_id, group_id: b.p_group, ...fields, created_at: now, updated_at: now };
      this.rows('split_expenses').push(x);
    }
    this.tables.split_expense_shares = this.rows('split_expense_shares').filter(
      (r) => r.expense_id !== b.p_id,
    );
    for (const sh of shares)
      this.rows('split_expense_shares').push({
        id: this.newRowId(),
        expense_id: b.p_id,
        member_id: sh.member_id,
        value: Number(sh.value),
        share_amount: Number(sh.share_amount),
        created_at: now,
        updated_at: now,
      });
    return [200, { id: x.id, updated_at: x.updated_at }];
  }
  /** Rows a partner has, so they can't be removed (the foreign keys). */
  private partnerUsed(id: unknown): boolean {
    return (
      this.rows('bpt_expenses').some((e) => e.paid_by === id) ||
      this.rows('bpt_expense_payments').some((e) => e.paid_by === id) ||
      this.rows('bpt_payments').some((x) => x.received_by === id) ||
      this.rows('bpt_payouts').some((x) => x.from_partner === id || x.to_partner === id)
    );
  }
  /** A new project with its owner row (add_bpt_owner, with the id the phone made). */
  private newProject(u: FakeUser, row: Record<string, unknown>, owner: unknown) {
    const now = this.stamp();
    const p: Record<string, unknown> = { ...row, created_at: now, updated_at: now };
    this.rows('bpt_projects').push(p);
    this.bptInserted('bpt_projects', [p], u);
    const own = this.rows('bpt_partners').find((m) => m.project_id === p.id && m.role === 'owner');
    if (own && owner) own.id = owner;
    return p;
  }
  /** Like bpt_save_project: the project and its partners in one step (owner only). */
  private bptSaveProject(u: FakeUser, b: Record<string, unknown>): [number, unknown] {
    const partners = b.p_partners as Record<string, unknown>[];
    if (!Array.isArray(partners) || partners.length > 100)
      return [400, { code: '22023', message: 'Up to 100 partners' }];
    const d = b.p_project as Record<string, unknown>;
    const text = (v: unknown) => String(v ?? '').trim() || null;
    if (b.p_base == null && !this.rows('bpt_projects').some((p) => p.id === b.p_id))
      this.newProject(
        u,
        {
          id: b.p_id,
          name: String(d.name).trim(),
          description: text(d.description),
          start_date: d.start_date || undefined,
          end_date: d.end_date || null,
          split_mode: d.split_mode ?? 'equal',
          rest_mode: d.rest_mode ?? 'equal',
          is_sample: !!d.is_sample,
        },
        b.p_owner_partner,
      );
    const p = this.rows('bpt_projects').find((x) => x.id === b.p_id);
    const isOwner = this.rows('bpt_partners').some(
      (m) => m.project_id === b.p_id && m.user_id === u.id && m.role === 'owner',
    );
    if (!p || !isOwner) return [403, { code: '42501', message: 'Not allowed' }];
    if (p.status === 'closed')
      return [403, { code: '42501', message: 'This project is closed.', hint: 'project_closed' }];
    if (b.p_base != null && p.updated_at !== b.p_base)
      return [409, { code: 'PT409', message: 'changed', hint: 'changed' }];
    const listed = new Set(partners.map((x) => x.id));
    const gone = this.rows('bpt_partners').filter(
      (m) => m.project_id === p.id && m.role !== 'owner' && !listed.has(m.id),
    );
    if (gone.some((m) => this.partnerUsed(m.id)))
      return [400, { code: '23503', message: 'That partner has entries.', hint: 'partner_used' }];
    const now = this.stamp();
    const before = { ...p };
    Object.assign(p, {
      name: String(d.name).trim(),
      description: text(d.description),
      start_date: d.start_date || p.start_date,
      end_date: d.end_date || null,
      split_mode: d.split_mode ?? p.split_mode,
      rest_mode: d.rest_mode ?? p.rest_mode,
      updated_at: now,
    });
    this.bptUpdated('bpt_projects', before, p, u);
    this.tables.bpt_partners = this.rows('bpt_partners').filter((m) => !gone.includes(m));
    this.bptDeleted('bpt_partners', gone, u);
    const made: Record<string, unknown>[] = [];
    for (const x of partners) {
      const money = { share_pct: Number(x.share_pct ?? 0), fixed_fee: Number(x.fixed_fee ?? 0) };
      const who = {
        display_name: String(x.display_name ?? '').trim(),
        invite_email: x.invite_email ?? null,
        invite_phone: x.invite_phone ?? null,
      };
      const m = this.rows('bpt_partners').find((r) => r.id === x.id);
      if (m) {
        if (m.project_id !== p.id) continue;
        Object.assign(m, money, m.user_id ? {} : who, { updated_at: now });
      } else {
        const r = {
          id: x.id,
          project_id: p.id,
          ...who,
          ...money,
          created_at: now,
          updated_at: now,
        };
        this.rows('bpt_partners').push(r);
        made.push(r);
      }
    }
    if (made.length) this.bptInserted('bpt_partners', made, u);
    return [200, { id: p.id, updated_at: p.updated_at }];
  }
  /** Like bpt_copy_project: same split rule, partners, products and details; a repeat changes nothing. */
  private bptCopyProject(u: FakeUser, b: Record<string, unknown>): [number, unknown] {
    const from = this.rows('bpt_projects').find((p) => p.id === b.p_from);
    if (!from || !this.inProject(from.id, u.id))
      return [403, { code: '42501', message: 'Not allowed' }];
    let p = this.rows('bpt_projects').find((x) => x.id === b.p_id);
    if (!p) {
      p = this.newProject(
        u,
        {
          id: b.p_id,
          name: String(b.p_name).trim(),
          description: from.description ?? null,
          split_mode: from.split_mode,
          rest_mode: from.rest_mode,
        },
        b.p_owner_partner,
      );
      const now = this.stamp();
      const mine = this.rows('bpt_partners').find(
        (m) => m.project_id === from.id && m.user_id === u.id,
      );
      const own = this.rows('bpt_partners').find(
        (m) => m.project_id === p!.id && m.role === 'owner',
      );
      if (own && mine) Object.assign(own, { share_pct: mine.share_pct, fixed_fee: mine.fixed_fee });
      const others = this.rows('bpt_partners')
        .filter((m) => m.project_id === from.id && m.user_id !== u.id)
        .map((m) => ({
          id: this.newRowId(),
          project_id: p!.id,
          display_name: m.display_name,
          invite_email: m.invite_email ?? null,
          invite_phone: m.invite_phone ?? null,
          share_pct: m.share_pct,
          fixed_fee: m.fixed_fee,
          created_at: now,
          updated_at: now,
        }));
      this.rows('bpt_partners').push(...others);
      this.bptInserted('bpt_partners', others, u);
      const prods = this.rows('bpt_products')
        .filter((x) => x.project_id === from.id)
        .map((x) => ({
          ...x,
          id: this.newRowId(),
          project_id: p!.id,
          created_at: now,
          updated_at: now,
        }));
      this.rows('bpt_products').push(...prods);
      const biz = this.rows('bpt_business').find((x) => x.project_id === from.id);
      if (biz)
        this.rows('bpt_business').push({
          project_id: p.id,
          data: biz.data,
          created_at: now,
          updated_at: now,
        });
    } else if (
      !this.rows('bpt_partners').some(
        (m) => m.project_id === p!.id && m.user_id === u.id && m.role === 'owner',
      )
    )
      return [403, { code: '42501', message: 'Not allowed' }];
    return [200, { id: p.id, updated_at: p.updated_at }];
  }

  rows(table: string): Record<string, unknown>[] {
    return (this.tables[table] ??= []);
  }

  addUser(u: Partial<FakeUser> & { email: string; password: string }): FakeUser {
    const user: FakeUser = {
      id: `00000000-0000-4000-8000-${String(++this.seq).padStart(12, '0')}`,
      phone: '',
      fullName: 'Test User',
      confirmed: true,
      ...u,
    };
    this.users.push(user);
    return user;
  }

  private session(u: FakeUser) {
    return {
      access_token: jwt(u),
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      refresh_token: `refresh-${u.id}`,
      user: this.userJson(u),
    };
  }
  private userJson(u: FakeUser) {
    return {
      id: u.id,
      aud: 'authenticated',
      role: 'authenticated',
      email: u.email,
      email_confirmed_at: u.confirmed ? new Date().toISOString() : null,
      identities: [{ id: u.id, provider: 'email' }],
      user_metadata: {},
      app_metadata: {},
      created_at: new Date().toISOString(),
    };
  }
  /** Users whose session has ended (token expired and refresh refused), e.g. signed out elsewhere. */
  revoked = new Set<string>();
  revoke(id: string): void {
    this.revoked.add(id);
  }

  private byToken(route: Route): FakeUser | undefined {
    const auth = route.request().headers()['authorization'] ?? '';
    const tok = auth.replace(/^Bearer /, '');
    const payload = tok.split('.')[1];
    if (!payload) return undefined;
    try {
      const { sub } = JSON.parse(fromB64u(payload)) as { sub: string };
      return this.users.find((u) => u.id === sub);
    } catch {
      return undefined;
    }
  }

  /** Plain-data copy of the whole state (the demo build keeps it in localStorage). */
  snapshot(): FakeState {
    return {
      users: this.users,
      features: this.features,
      announcement: this.announcement,
      audit: this.audit,
      screens: this.screens,
      codes: [...this.codes],
      tables: this.tables,
      seq: this.seq,
      rowSeq: this.rowSeq,
    };
  }
  restore(d: FakeState): void {
    Object.assign(this, { ...d, codes: new Map(d.codes) });
  }

  async install(page: Page): Promise<void> {
    await page.route(`${this.base}/**`, (route) => this.handle(route));
  }

  async handle(route0: Route) {
    const req = route0.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const method = req.method();
    // A slow network: the change is made at once, its answer comes late.
    const route: Route =
      this.delayMs > 0 && /^\/(rest|storage)\//.test(path)
        ? {
            request: () => route0.request(),
            fulfill: async (r) => {
              await new Promise((ok) => setTimeout(ok, this.delayMs));
              return route0.fulfill(r);
            },
          }
        : route0;
    if (method === 'OPTIONS')
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': '*',
          'access-control-allow-methods': '*',
        },
      });
    let body: Record<string, unknown> = {};
    try {
      body = (req.postDataJSON() as Record<string, unknown>) ?? {};
    } catch {
      /* no body */
    }
    this.calls.push({ path: `${method} ${path}${url.search}`, body });
    const json = (status: number, data: unknown) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify(data),
      });
    const authErr = (status: number, code: string, msg: string) =>
      json(status, { code: status, error_code: code, msg });

    // ---------------------------------------------------------------- auth
    if (path === '/auth/v1/token' && url.searchParams.get('grant_type') === 'refresh_token') {
      const id = String(body.refresh_token ?? '').replace(/^refresh-/, '');
      const u = this.users.find((x) => x.id === id);
      if (!u || this.revoked.has(id))
        return authErr(
          400,
          'refresh_token_not_found',
          'Invalid Refresh Token: Refresh Token Not Found',
        );
      return json(200, this.session(u));
    }
    if (path === '/auth/v1/token' && url.searchParams.get('grant_type') === 'password') {
      const email = String(body.email);
      const u = this.users.find((x) => x.email === email);
      const fails = this.fails.get(email) ?? 0;
      if (fails >= 3)
        return authErr(
          429,
          'over_request_rate_limit',
          'For security purposes, you can only request this after 240 seconds.',
        );
      if (!u || u.password !== body.password) {
        this.fails.set(email, fails + 1);
        return authErr(400, 'invalid_credentials', 'Invalid login credentials');
      }
      if (u.banned) return authErr(400, 'user_banned', 'User is banned');
      this.revoked.delete(u.id);
      if (!u.confirmed) return authErr(400, 'email_not_confirmed', 'Email not confirmed');
      return json(200, this.session(u));
    }
    if (path === '/auth/v1/signup') {
      const email = String(body.email);
      const meta = (body.data ?? {}) as Record<string, unknown>;
      if (this.users.some((x) => x.email === email))
        return json(200, {
          ...this.userJson(this.users.find((x) => x.email === email)!),
          identities: [],
        });
      const u = this.addUser({
        email,
        password: String(body.password),
        fullName: String(meta.full_name ?? ''),
        phone: String(meta.phone ?? ''),
        dob: String(meta.dob ?? ''),
        annualIncome: (meta.annual_income as number | null) ?? null,
        confirmed: false,
      });
      this.codes.set(email, '123456');
      return json(200, this.userJson(u));
    }
    if (path === '/auth/v1/verify') {
      const email = String(body.email);
      const u = this.users.find((x) => x.email === email);
      if (!u || this.codes.get(email) !== body.token)
        return authErr(403, 'otp_expired', 'Token has expired or is invalid');
      u.confirmed = true;
      this.codes.delete(email);
      return json(200, this.session(u));
    }
    if (path === '/auth/v1/resend') {
      this.codes.set(String(body.email), '654321');
      return json(200, {});
    }
    if (path === '/auth/v1/recover') {
      if (this.users.some((x) => x.email === body.email))
        this.codes.set(String(body.email), '222333');
      return json(200, {});
    }
    if (path === '/auth/v1/user') {
      const u = this.byToken(route);
      if (!u) return authErr(401, 'bad_jwt', 'invalid JWT');
      if (method === 'PUT' && typeof body.password === 'string') {
        if (body.password === u.password)
          return authErr(422, 'same_password', 'New password should be different');
        u.password = body.password;
      }
      return json(200, this.userJson(u));
    }
    if (path === '/auth/v1/logout')
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });

    // ---------------------------------------------------------------- rest
    // A session that has ended: every data request is refused until signing in again.
    if (path.startsWith('/rest/v1/')) {
      const who = this.byToken(route);
      if (who && this.revoked.has(who.id))
        return json(401, { code: 'PGRST301', message: 'JWT expired' });
    }
    if (path === '/rest/v1/app_config' && method === 'POST') {
      const b = body as { key?: string; value?: unknown };
      if (b.key === 'features') this.features = b.value as Record<string, boolean>;
      if (b.key === 'announcement') this.announcement = (b.value as { text: string }).text;
      return json(201, [b]);
    }
    if (path === '/rest/v1/app_config')
      return json(200, [
        { key: 'features', value: this.features },
        { key: 'announcement', value: { text: this.announcement } },
      ]);
    if (path === '/rest/v1/profiles' && method === 'GET') {
      const u = this.byToken(route);
      if (!u) return json(200, null);
      return json(200, {
        id: u.id,
        full_name: u.fullName,
        email: u.email,
        phone: u.phone || null,
        avatar_path: u.avatarPath ?? null,
        role: u.role ?? 'user',
        lang: u.lang ?? 'en',
        currency: u.currency ?? 'INR',
        must_change_password: !!u.mustChange,
        disabled: !!u.disabled,
        install_prompt_seen: !!u.installSeen,
        dob: u.dob ?? '1990-04-01',
        annual_income: u.annualIncome ?? 600000,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: u.updatedAt ?? '2026-01-01T00:00:00Z',
      });
    }
    if (path === '/rest/v1/profiles' && method === 'PATCH') {
      const u = this.byToken(route);
      if (u) {
        const b = body as Record<string, unknown>;
        if (typeof b.phone === 'string' && this.users.some((x) => x !== u && x.phone === b.phone))
          return json(409, { code: '23505', message: 'duplicate key', hint: 'phone_taken' });
        if ('full_name' in b) u.fullName = String(b.full_name);
        if ('phone' in b) u.phone = String(b.phone);
        if ('dob' in b) u.dob = String(b.dob);
        if ('annual_income' in b) u.annualIncome = b.annual_income as number | null;
        if ('avatar_path' in b) u.avatarPath = b.avatar_path as string | null;
        if ('lang' in b) u.lang = b.lang as 'en' | 'ml';
        if ('currency' in b) u.currency = String(b.currency);
        if ('install_prompt_seen' in b) u.installSeen = !!b.install_prompt_seen;
        u.updatedAt = new Date().toISOString();
      }
      return json(200, []);
    }
    // ---------------------------------------------------------------- storage
    if (path.startsWith('/storage/v1/object/sign/bpt-receipts/')) {
      const key = path.replace('/storage/v1/object/sign/', '');
      // Opening the signed link gives the file (a tiny image stands in for every receipt).
      if (method === 'GET')
        return route.fulfill({
          status: 200,
          contentType: 'image/svg+xml',
          headers: { 'access-control-allow-origin': '*' },
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>',
        });
      return json(200, { signedURL: `/object/sign/${key}?token=fake` });
    }
    if (/^\/storage\/v1\/object\/(bpt-receipts|avatars)(\/|$)/.test(path)) {
      this.storage.push(`${method} ${path}`);
      const key = path.replace('/storage/v1/object/', '');
      if (method === 'DELETE') {
        const bucket = key.split('/')[0]!;
        for (const p of (body.prefixes ?? []) as string[]) this.objects.delete(`${bucket}/${p}`);
        return json(200, []);
      }
      // Like storage: a path that exists is refused unless the upload says upsert.
      if (this.objects.has(key) && req.headers()['x-upsert'] !== 'true')
        return json(409, {
          statusCode: '409',
          error: 'Duplicate',
          message: 'The resource already exists',
        });
      this.objects.add(key);
      return json(200, { Key: key });
    }
    if (path === '/rest/v1/rpc/email_for_phone_login') {
      const u = this.users.find((x) => x.phone === String(body.p_phone));
      return json(200, u && u.password === String(body.p_password) ? u.email : null);
    }
    if (path === '/rest/v1/rpc/phone_available')
      return json(200, !this.users.some((x) => x.phone === body.p_phone));
    if (path === '/rest/v1/rpc/clear_must_change') {
      const u = this.byToken(route);
      if (u) u.mustChange = false;
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
    }
    if (path === '/rest/v1/rpc/log_screen') {
      this.screens.push(String(body.p_screen));
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
    }
    if (path === '/rest/v1/rpc/log_login')
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });

    // ---------------------------------------------------------------- admin (§8)
    if (path === '/rest/v1/rpc/bpt_mark_seen') {
      const u = this.byToken(route);
      const b = body as { p_project: string };
      for (const m of this.rows('bpt_partners'))
        if (m.project_id === b.p_project && m.user_id === u?.id)
          m.last_seen_at = new Date().toISOString();
      return json(200, null);
    }
    if (
      path === '/rest/v1/rpc/export_my_data' ||
      path === '/rest/v1/rpc/erase_my_data' ||
      path === '/rest/v1/rpc/restore_my_data'
    ) {
      const u = this.byToken(route);
      if (!u) return json(401, { code: 'PGRST301', message: 'JWT expired' });
      if (path.endsWith('export_my_data')) return json(200, this.exportFor(u));
      if (path.endsWith('erase_my_data')) {
        this.eraseFor(u);
        return json(200, null);
      }
      const [status, out] = this.restoreFor(
        u,
        ((body as { p?: unknown })?.p ?? {}) as Record<string, unknown>,
      );
      return json(status, out);
    }
    if (path === '/rest/v1/rpc/undo_delete_spend') {
      // Like undo_delete_spend: puts the spend back with its event and tab, closed or not.
      const u = this.byToken(route);
      if (!u) return json(401, { code: 'PGRST301', message: 'JWT expired' });
      const sp = { ...(body as { p_spend: Record<string, unknown> }).p_spend };
      // An event or tab that is missing or not yours comes back as no link.
      const mine = (t: string, id: unknown) =>
        this.rows(t).some((r) => r.id === id && r.user_id === u.id);
      if (sp.event_id != null && !mine('spend_events', sp.event_id)) sp.event_id = null;
      if (sp.tab_id != null && !mine('credit_tabs', sp.tab_id)) sp.tab_id = null;
      if (!this.rows('expenses').some((r) => r.id === sp.id)) {
        const now = this.stamp();
        this.rows('expenses').push({ ...sp, user_id: u.id, created_at: now, updated_at: now });
      }
      return json(200, null);
    }
    const syncRpc: Record<string, (u: FakeUser, b: Record<string, unknown>) => [number, unknown]> =
      {
        record_debt_payment: (u, b) => this.recordDebtPayment(u, b),
        update_debt_payment: (u, b) => this.updateDebtPayment(u, b),
        delete_debt_payment: (u, b) => (this.deleteDebtPayment(u, b), [200, null]),
        undo_delete: (u, b) => this.undoDelete(u, b),
        split_save_group: (u, b) => this.splitSaveGroup(u, b),
        split_save_expense: (u, b) => this.splitSaveExpense(u, b),
        bpt_save_project: (u, b) => this.bptSaveProject(u, b),
        bpt_copy_project: (u, b) => this.bptCopyProject(u, b),
      };
    const rpcName = path.replace('/rest/v1/rpc/', '');
    if (path.startsWith('/rest/v1/rpc/') && syncRpc[rpcName]) {
      const u = this.byToken(route);
      if (!u) return json(403, { code: '28000', message: 'Not signed in' });
      const [status, out] = syncRpc[rpcName]!(u, body);
      return json(status, out);
    }
    if (path === '/rest/v1/rpc/bpt_save_invoice') return this.bptSaveInvoice(route, body, json);
    if (path === '/rest/v1/rpc/bpt_save_order') return this.bptSaveOrder(route, body, json);
    if (path === '/rest/v1/rpc/bpt_save_expense') return this.bptSaveExpense(route, body, json);
    if (path === '/rest/v1/rpc/bill_pay') return this.billPay(false, route, body, json);
    if (path === '/rest/v1/rpc/bill_unpay') return this.billPay(true, route, body, json);
    if (path === '/rest/v1/rpc/account_movements')
      return json(200, this.accountMovements(this.byToken(route)));
    if (path === '/rest/v1/rpc/has_accounts') return json(200, this.users.length > 0);
    if (path.startsWith('/rest/v1/rpc/admin_')) {
      const u = this.byToken(route);
      if (u?.role !== 'admin')
        return json(403, { code: '42501', message: 'This account does not have admin access.' });
      const owes = (id: string) =>
        this.rows('debts')
          .filter((d) => d.user_id === id && d.type !== 'lent' && !d.closed)
          .reduce((a, d) => a + Number(d.balance), 0);
      const row = (x: FakeUser) => ({
        id: x.id,
        full_name: x.fullName,
        email: x.email,
        phone: x.phone || null,
        avatar_path: null,
        role: x.role ?? 'user',
        disabled: !!x.disabled,
        is_demo: false,
        created_at: '2026-01-01T00:00:00Z',
        last_active_at: x === u ? new Date().toISOString() : null,
        login_count: 1,
        monthly_income: Math.round((x.annualIncome ?? 600000) / 12),
        owes: owes(x.id),
        emis: 0,
        overdue: 0,
        total_count: this.users.length,
        match_count: 0,
      });
      if (path === '/rest/v1/rpc/admin_users') {
        const q = String(body.p_search ?? '').toLowerCase();
        const f = String(body.p_filter ?? 'all');
        const limit = Number(body.p_limit ?? 20);
        const offset = Number(body.p_offset ?? 0);
        const all = this.users
          .filter((x) => {
            // Like normalize_phone(): digits only, without +91 / 0 in front.
            const ph = q.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
            return (
              !q ||
              x.fullName.toLowerCase().includes(q) ||
              x.email.includes(q) ||
              (!!ph && !!x.phone && x.phone.includes(ph))
            );
          })
          .filter((x) =>
            f === 'admins'
              ? x.role === 'admin'
              : f === 'disabled'
                ? x.disabled
                : f === 'demo'
                  ? false
                  : true,
          );
        return json(
          200,
          all.slice(offset, offset + limit).map((x) => ({ ...row(x), match_count: all.length })),
        );
      }
      if (path === '/rest/v1/rpc/admin_dashboard') {
        const days = [...Array(14)].map((_, i) => ({
          day: `2026-12-${String(i + 1).padStart(2, '0')}`,
          count: i % 3,
        }));
        return json(200, {
          users: this.users.length,
          admins: this.users.filter((x) => x.role === 'admin').length,
          active_7d: 1,
          new_month: this.users.length,
          debt_total: this.users.reduce((a, x) => a + owes(x.id), 0),
          debt_users: 1,
          invested: 250000,
          need_help: 1,
          signins_14d: days,
          new_by_month: ['07', '08', '09', '10', '11', '12'].map((m) => ({
            month: `2026-${m}`,
            count: 1,
          })),
          usage_top: [
            { screen: 'home', count: 12 },
            { screen: 'debts', count: 7 },
          ],
          debt_by_type: Object.entries(
            this.rows('debts')
              .filter((d) => d.type !== 'lent' && !d.closed)
              .reduce<Record<string, number>>((a, d) => {
                const k = String(d.type);
                a[k] = (a[k] ?? 0) + Number(d.balance);
                return a;
              }, {}),
          )
            .map(([type, amount]) => ({ type, amount }))
            .sort((a, b) => b.amount - a.amount),
          ages: { u25: 0, '25_34': 1, '35_44': 1, '45_54': 0, '55p': 0 },
          incomes: { u25k: 0, '25k_50k': 1, '50k_1l': 1, '1l_2l': 0, '2lp': 0 },
          help_list: this.users
            .filter((x) => x !== u)
            .slice(0, 1)
            .map((x) => ({
              id: x.id,
              full_name: x.fullName,
              email: x.email,
              avatar_path: null,
              burden: 0.52,
              overdue: 1,
            })),
        });
      }
      if (path === '/rest/v1/rpc/admin_user_detail') {
        const x = this.users.find((y) => y.id === body.p_uid);
        if (!x) return json(200, null);
        this.audit.push({ action: 'view_user', target: x.id });
        return json(200, {
          profile: { ...row(x), dob: x.dob ?? '1990-04-01', last_login_at: null },
          settings: null,
          debts: this.rows('debts')
            .filter((d) => d.user_id === x.id)
            .map((d) => ({ ...d, payments: [] })),
          investments: [],
          goals: [],
          split_groups: 0,
          activity: { sign_ins: 3, top_features: [{ screen: 'home', count: 4 }] },
          audit: [],
        });
      }
    }
    if (path === '/functions/v1/admin-user-action') {
      const u = this.byToken(route);
      if (u?.role !== 'admin') return json(403, { ok: false, error: 'ad_noaccess' });
      const x = this.users.find((y) => y.id === body.user_id);
      const action = String(body.action);
      this.audit.push({ action, target: x?.id ?? null });
      const admins = this.users.filter((y) => y.role === 'admin' && !y.disabled).length;
      const last = x?.role === 'admin' && admins <= 1;
      if (!x) return json(404, { ok: false, error: 'err_generic' });
      if (action === 'temp_password') {
        x.password = 'Temp#Pass123a';
        x.mustChange = true;
        return json(200, { ok: true, password: x.password });
      }
      if (action === 'set_role') {
        if (body.role === 'user' && last) return json(409, { ok: false, error: 'last_admin' });
        x.role = body.role === 'admin' ? 'admin' : 'user';
      }
      if (action === 'disable') {
        if (last) return json(409, { ok: false, error: 'last_admin' });
        x.disabled = true;
      }
      if (action === 'enable') x.disabled = false;
      if (action === 'delete') this.users = this.users.filter((y) => y !== x);
      return json(200, { ok: true });
    }
    // ---------------------------------------------------------------- functions
    if (path === '/functions/v1/delete-account') {
      const u = this.byToken(route);
      if (!u) return json(401, { ok: false, error: 'err_generic' });
      const admins = this.users.filter((x) => x.role === 'admin');
      if (u.role === 'admin' && admins.length <= 1 && this.users.length > 1)
        return json(409, { ok: false, error: 'last_admin' });
      this.users = this.users.filter((x) => x !== u);
      return json(200, { ok: true });
    }

    // ---------------------------------------------------------------- generic tables
    const tm = /^\/rest\/v1\/([a-z_]+)$/.exec(path);
    if (tm) {
      const u = this.byToken(route);
      if (u && this.revoked.has(u.id))
        return json(401, { code: 'PGRST301', message: 'JWT expired' });
      const rows = this.rows(tm[1]!);
      const bpt = tm[1]!.startsWith('bpt_');
      const single = (req.headers()['accept'] ?? '').includes('vnd.pgrst.object');
      const filters = [...url.searchParams].filter(
        ([k]) => !['select', 'order', 'limit', 'offset', 'columns', 'on_conflict'].includes(k),
      );
      const owned = OWNED.has(tm[1]!);
      // Like the real policies: admins may read (not write) everyone's personal rows.
      const adminRead = (method === 'GET' || method === 'HEAD') && u?.role === 'admin';
      // Like the group and project policies: only their members see them.
      const member = (r: Record<string, unknown>) =>
        tm[1] === 'split_groups'
          ? this.inGroup(r.id, u?.id)
          : tm[1] === 'bpt_projects'
            ? this.inProject(r.id, u?.id)
            : tm[1] === 'recurring_bills'
              ? this.seesBill(r, u?.id)
              : true;
      const mayRead = (r: Record<string, unknown>) =>
        (!owned || r.user_id === u?.id || adminRead) && (adminRead || member(r));
      const match = (r: Record<string, unknown>) =>
        mayRead(r) &&
        filters.every(([k, v]) =>
          v.startsWith('eq.')
            ? String(r[k]) === v.slice(3)
            : v.startsWith('gte.')
              ? String(r[k]) >= v.slice(4)
              : v.startsWith('lte.')
                ? String(r[k]) <= v.slice(4)
                : v === 'is.null'
                  ? r[k] == null
                  : v === 'not.is.null'
                    ? r[k] != null
                    : v.startsWith('in.(')
                      ? v
                          .slice(4, -1)
                          .split(',')
                          .map((x) => x.replace(/^"|"$/g, ''))
                          .includes(String(r[k]))
                      : v.startsWith('neq.')
                        ? String(r[k]) !== v.slice(4)
                        : true,
        );
      const out = (list: Record<string, unknown>[]) => {
        if (single)
          return list.length === 1
            ? json(200, list[0])
            : json(406, {
                code: 'PGRST116',
                message: 'JSON object requested, multiple (or no) rows returned',
                details: `The result contains ${list.length} rows`,
              });
        // `name:column->key` picks one value out of a JSON column.
        const picks = (url.searchParams.get('select') ?? '')
          .split(',')
          .filter((c) => c.includes('->'));
        if (picks.length)
          list = list.map((r) => ({
            ...r,
            ...Object.fromEntries(
              picks.map((c) => {
                const [name, path] = c.split(':');
                const [column, key] = path!.split('->');
                return [name!, (r[column!] as Record<string, unknown> | undefined)?.[key!]];
              }),
            ),
          }));
        // The next page of a long list.
        return json(200, list.slice(Number(url.searchParams.get('offset') ?? 0)));
      };
      if (method === 'HEAD') {
        // select(..., { count: 'exact', head: true })
        const n = rows.filter(match).length;
        return route.fulfill({
          status: 200,
          headers: {
            'access-control-allow-origin': '*',
            'access-control-expose-headers': 'content-range',
            'content-range': n ? `0-${n - 1}/${n}` : `*/0`,
          },
          body: '',
        });
      }
      if (method === 'GET') {
        const list = rows.filter(match);
        // First order column only, e.g. order=spent_on.desc,created_at.desc
        const [order, dir] = (url.searchParams.get('order') ?? '').split(',')[0]!.split('.');
        if (order) {
          list.sort((a, b) => String(a[order]).localeCompare(String(b[order])));
          if (dir === 'desc') list.reverse();
        }
        return out(list);
      }
      if (method !== 'GET' && method !== 'HEAD') {
        const touched =
          method === 'POST'
            ? ((Array.isArray(body) ? body : [body]) as Record<string, unknown>[])
            : rows.filter(match);
        // Like debts_card_kind and debts_debit_no_balance.
        const badCard = (r: Record<string, unknown>) =>
          r.card_kind != null &&
          (r.type !== 'card' ||
            !['credit', 'debit'].includes(String(r.card_kind)) ||
            (r.card_kind === 'debit' && Number(r.balance) !== 0));
        if (tm[1] === 'debts' && touched.some((r) => badCard({ ...r, ...(body as object) })))
          return json(400, { code: '23514', message: 'violates check constraint' });
        const hint = this.lockedHint(tm[1]!, touched);
        if (hint)
          return json(403, {
            code: '42501',
            message:
              hint === 'group_locked' ? 'This group is view-only.' : 'This project is view-only.',
            hint,
          });
      }
      if ((bpt || tm[1] === 'recurring_bills') && method !== 'GET') {
        const touched =
          method === 'POST'
            ? ((Array.isArray(body) ? body : [body]) as Record<string, unknown>[])
            : rows.filter(match);
        if (this.bptClosed(tm[1]!, touched, body))
          return json(403, {
            code: '42501',
            message: 'This project is closed.',
            hint: 'project_closed',
          });
      }
      if (method === 'POST') {
        const items = (Array.isArray(body) ? body : [body]) as Record<string, unknown>[];
        // upsert on the tables that use it: change the row that is there.
        if (
          /^account|^(incomes|assets|vehicles|renewals|odometer_readings|vehicle_links)$/.test(
            tm[1]!,
          ) &&
          route.request().headers()['prefer']?.includes('resolution=merge-duplicates')
        ) {
          const on = (url.searchParams.get('on_conflict') ?? 'id').split(',');
          const made = items.map((it) => {
            const old = rows.find((r) => on.every((k) => r[k] === it[k]));
            if (old) return Object.assign(old, it);
            const now = this.stamp();
            const row: Record<string, unknown> = {
              id: it.id ?? crypto.randomUUID(),
              user_id: u?.id,
              created_at: now,
              updated_at: now,
              ...(tm[1] === 'incomes' ? { bpt_project_id: null } : {}),
              ...it,
            };
            rows.push(row);
            return row;
          });
          return out(made);
        }
        if (
          tm[1] === 'bpt_expense_payments' &&
          items.some((it) => this.billOverpaid(it.expense_id, Number(it.amount)))
        )
          return json(400, {
            code: '22023',
            message: 'That is more than is left to pay on this bill.',
            hint: 'overpaid',
          });
        // Like guard_expense_tab: a closed tab takes no new purchases.
        if (
          tm[1] === 'expenses' &&
          items.some(
            (it) =>
              it.tab_id &&
              this.rows('credit_tabs').some((t) => t.id === it.tab_id && t.closed_at != null),
          )
        )
          return json(400, { code: '22023', message: 'This tab is closed.', hint: 'tab_closed' });
        // Like the event limit: at most 50 open events per user.
        if (
          tm[1] === 'spend_events' &&
          this.openEvents(u?.id) + items.filter((it) => it.closed_at == null).length > 50
        )
          return json(400, {
            code: '22023',
            message: 'Up to 50 open events.',
            hint: 'event_limit',
          });
        // Like guard_recurring_bill: at most 50 bills per person, and per project.
        if (
          tm[1] === 'recurring_bills' &&
          items.some(
            (it) =>
              rows.filter(
                (r) =>
                  r.id !== it.id &&
                  (it.project_id ? r.project_id === it.project_id : r.user_id === it.user_id),
              ).length >= 50,
          )
        )
          return json(400, { code: '22023', message: 'Up to 50 bills.', hint: 'bill_limit' });
        // Like the primary key: a row with an id that exists already is refused.
        if (items.some((it) => it.id != null && rows.some((r) => r.id === it.id)))
          return json(409, {
            code: '23505',
            message: `duplicate key value violates unique constraint "${tm[1]}_pkey"`,
          });
        const now = this.stamp();
        const made: Record<string, unknown>[] = items.map((it) => ({
          id: `10000000-0000-4000-8000-${String(++this.rowSeq).padStart(12, '0')}`,
          ...(owned ? { user_id: u?.id } : {}),
          created_at: now,
          updated_at: now,
          ...it,
        }));
        // Column defaults of the v2 personal tables.
        const today = now.slice(0, 10);
        if (tm[1] === 'credit_tabs')
          for (const r of made) {
            r.opened_on ??= today;
            r.closed_at ??= null;
            r.purpose ??= null;
            r.clear_by ??= null;
          }
        if (tm[1] === 'tab_payments')
          for (const r of made) {
            r.mode ??= null;
            r.note ??= null;
            r.paid_on ??= today;
          }
        if (tm[1] === 'recurring_bills')
          for (const r of made) Object.assign(r, { paid_count: 0, last_entry: null });
        if (tm[1] === 'spend_events') for (const r of made) this.eventDefaults(r, today);
        if (tm[1] === 'expenses') {
          for (const r of made) {
            r.tab_id ??= null;
            r.event_id ??= null;
            // Like guard_expense_event: a missing or closed own event is dropped; another's is refused.
            if (r.event_id != null) {
              const ev = this.rows('spend_events').find((x) => x.id === r.event_id);
              if (ev && ev.user_id !== u?.id)
                return json(403, {
                  code: '42501',
                  message: 'new row violates row-level security policy',
                });
              if (!ev || ev.closed_at != null) r.event_id = null;
            }
          }
        }
        rows.push(...made);
        // Database triggers: a new group gets its creator as owner; placeholders have no account.
        if (tm[1] === 'split_groups')
          for (const g of made) {
            g.created_by = u?.id;
            this.rows('split_members').push({
              id: `20000000-0000-4000-8000-${String(++this.rowSeq).padStart(12, '0')}`,
              group_id: g.id,
              user_id: u?.id,
              display_name: u?.fullName ?? 'Owner',
              role: 'owner',
              invite_email: null,
              invite_phone: null,
              created_at: now,
            });
          }
        if (tm[1] === 'split_members')
          for (const m of made) {
            m.user_id ??= null;
            m.role ??= 'member';
          }
        if (bpt) this.bptInserted(tm[1]!, made, u);
        return out(made);
      }
      if (method === 'PATCH') {
        // Like the lock guards: clients can't set or clear locked_at.
        if (body && typeof body === 'object') delete (body as Record<string, unknown>).locked_at;
        const hit = rows.filter(match);
        if (body && typeof body === 'object') {
          const b = body as Record<string, unknown>;
          if (tm[1] === 'spend_events' && 'closed_at' in b && b.closed_at == null) {
            const reopening = hit.filter((r) => r.closed_at != null).length;
            if (reopening && this.openEvents(u?.id) + reopening > 50)
              return json(400, {
                code: '22023',
                message: 'Up to 50 open events.',
                hint: 'event_limit',
              });
          }
          // Like check_bill_paid: a bill payment can't take a bill above its amount.
          if (
            tm[1] === 'bpt_expense_payments' &&
            'amount' in b &&
            hit.some((r) => this.billOverpaid(r.expense_id, Number(b.amount), r.id))
          )
            return json(400, {
              code: '22023',
              message: 'That is more than is left to pay on this bill.',
              hint: 'overpaid',
            });
          if (tm[1] === 'expenses' && b.event_id != null) {
            const ev = this.rows('spend_events').find((x) => x.id === b.event_id);
            // Like the expenses_update policy (owns_event): only the user's own event.
            if (!ev || ev.user_id !== u?.id)
              return json(403, {
                code: '42501',
                message: 'new row violates row-level security policy',
              });
            if (ev.closed_at != null && hit.some((r) => r.event_id !== b.event_id))
              return json(400, {
                code: '22023',
                message: 'That event is closed.',
                hint: 'event_closed',
              });
          }
        }
        const before = hit.map((r) => ({ ...r }));
        for (const r of hit) Object.assign(r, body, { updated_at: this.stamp() });
        // Like restart_bill_count: a new date or frequency starts counting again.
        if (tm[1] === 'recurring_bills')
          hit.forEach((r, i) => {
            const was = before[i]!;
            if (r.start_date !== was.start_date || r.every_months !== was.every_months)
              r.paid_count = 0;
          });
        if (bpt) hit.forEach((r, i) => this.bptUpdated(tm[1]!, before[i]!, r, u));
        return out(hit);
      }
      if (method === 'DELETE') {
        const hit = rows.filter(match);
        this.tables[tm[1]!] = rows.filter((r) => !hit.includes(r));
        // on delete cascade
        const kids: Record<string, [string, string]> = {
          debts: ['debt_payments', 'debt_id'],
          investments: ['investment_payments', 'investment_id'],
        };
        if (bpt) this.bptDeleted(tm[1]!, hit, u);
        if (tm[1] === 'credit_tabs') {
          // tab_payments cascade; purchases stay as spends (tab_id on delete set null)
          const ids = new Set(hit.map((r) => r.id));
          this.tables.tab_payments = this.rows('tab_payments').filter((r) => !ids.has(r.tab_id));
          for (const e of this.rows('expenses')) if (ids.has(e.tab_id)) e.tab_id = null;
        }
        if (tm[1] === 'spend_events') {
          const ids = new Set(hit.map((r) => r.id));
          for (const e of this.rows('expenses')) if (ids.has(e.event_id)) e.event_id = null;
        }
        const kid = kids[tm[1]!];
        if (kid) {
          const ids = new Set(hit.map((r) => r.id));
          this.tables[kid[0]] = this.rows(kid[0]).filter((r) => !ids.has(r[kid[1]]));
        }
        return out(hit);
      }
    }

    return json(404, { message: `fake-supabase: no handler for ${method} ${path}` });
  }
}
