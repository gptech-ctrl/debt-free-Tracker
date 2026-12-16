// Deno entry point for admin-user-action. Deploy after `pnpm functions:copy-core` (§3).
import { createClient } from 'npm:@supabase/supabase-js@2';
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
// Takes the whole Supabase response, so success/failure unions (data null on error) type-check.
const must = <R extends { data: unknown; error: unknown }>(r: R): R['data'] => {
  if (r.error) throw r.error;
  return r.data;
};
const userAppUrl = Deno.env.get('USER_APP_URL') ?? undefined;
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

const deps: Deps = {
  async userFromJwt(jwt) {
    const { data } = await admin.auth.getUser(jwt);
    return data.user?.id ?? null;
  },
  async isActiveAdmin(id) {
    const { data } = await admin
      .from('profiles')
      .select('role, disabled')
      .eq('id', id)
      .maybeSingle();
    return data?.role === 'admin' && !data.disabled;
  },
  async getTarget(id) {
    const { data } = await admin
      .from('profiles')
      .select('id, email, role, disabled, is_demo')
      .eq('id', id)
      .maybeSingle();
    return data ?? null;
  },
  async countAdmins() {
    const { count } = await admin
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('role', 'admin')
      .eq('disabled', false);
    return count ?? 0;
  },
  async sendReset(email) {
    must(await admin.auth.resetPasswordForEmail(email, { redirectTo: userAppUrl }));
  },
  async setPassword(id, password) {
    must(await admin.auth.admin.updateUserById(id, { password }));
  },
  async updateProfile(id, patch) {
    must(await admin.from('profiles').update(patch).eq('id', id));
  },
  async setBanned(id, banned) {
    must(await admin.auth.admin.updateUserById(id, { ban_duration: banned ? '876000h' : 'none' }));
  },
  async deleteUser(id) {
    await admin.from('split_members').update({ user_id: null }).eq('user_id', id);
    await admin.storage.from('avatars').remove([`${id}/avatar.jpg`]);
    must(await admin.auth.admin.deleteUser(id));
  },
  async revokeSessions(id) {
    const { error } = await admin.rpc('revoke_user_sessions', { p_user: id });
    if (error) console.error('revoke_user_sessions failed', error.message);
  },
  async audit(adminId, action, target, details) {
    must(
      await admin
        .from('admin_audit')
        .insert({ admin_id: adminId, action, target_user: target, details: details ?? null }),
    );
  },
  async createDemoUser(u) {
    const created = must(
      await admin.auth.admin.createUser({
        email: u.email,
        password: crypto.randomUUID(),
        email_confirm: true,
        user_metadata: {
          full_name: u.fullName,
          phone: u.phone,
          dob: u.dob,
          annual_income: u.annualIncome,
          lang: u.lang,
        },
        // Only the service role can set app metadata, so users can't mark themselves demo.
        app_metadata: { is_demo: true },
      }),
    );
    if (!created?.user) throw new Error('Demo user not created');
    const id = created.user.id;
    // Demo users can't sign in (§8.2).
    await admin.auth.admin.updateUserById(id, { ban_duration: '876000h' });
    const day = (n: number) => new Date(Date.now() - n * 864e5);
    must(
      await admin
        .from('profiles')
        .update({
          created_at: `${u.createdOn}T09:00:00+05:30`,
          last_login_at: day(u.lastActiveDaysAgo).toISOString(),
          last_active_at: day(u.lastActiveDaysAgo).toISOString(),
          login_count: u.loginCount,
        })
        .eq('id', id),
    );
    const own = <T extends object>(rows: T[]) => rows.map((r) => ({ ...r, user_id: id }));
    if (u.debts.length) must(await admin.from('debts').insert(own(u.debts)));
    if (u.investments.length) must(await admin.from('investments').insert(own(u.investments)));
    if (u.goals.length) must(await admin.from('goals').insert(own(u.goals)));
    if (u.signins.length)
      must(
        await admin
          .from('login_events')
          .insert(u.signins.map((n) => ({ user_id: id, app: 'user', at: day(n).toISOString() }))),
      );
    const today = new Date().toISOString().slice(0, 10);
    const usage = Object.entries(u.usage).map(([screen, count]) => ({
      user_id: id,
      screen,
      day: today,
      count,
    }));
    if (usage.length) must(await admin.from('usage_daily').insert(usage));
  },
  async removeDemoUsers() {
    const { data } = await admin.from('profiles').select('id').eq('is_demo', true);
    for (const r of data ?? []) await admin.auth.admin.deleteUser(r.id);
    return data?.length ?? 0;
  },
  allowDemo: () => Deno.env.get('ALLOW_DEMO') === 'true',
  randomPassword() {
    const b = crypto.getRandomValues(new Uint8Array(14));
    // Always meets the strength rules: upper, lower, digit and a symbol.
    return `${[...b].map((x) => ALPHA[x % ALPHA.length]).join('')}#7a`;
  },
};

Deno.serve((req) => handle(req, deps));
