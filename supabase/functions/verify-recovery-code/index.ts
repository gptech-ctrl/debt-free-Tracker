// Deno entry point. Deploy after `pnpm functions:copy-core` (§3).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handle, type Deps } from './handler.ts';

const admin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  {
    auth: { persistSession: false, autoRefreshToken: false },
  },
);

const deps: Deps = {
  async userFromJwt(jwt) {
    const { data } = await admin.auth.getUser(jwt);
    return data.user?.id ?? null;
  },
  async hitRateLimit(bucket, key, max, windowMinutes) {
    const { data, error } = await admin.rpc('hit_rate_limit', {
      p_bucket: bucket,
      p_key: key,
      p_max: max,
      p_window: `${windowMinutes} minutes`,
    });
    if (error) throw error;
    return data === true;
  },
  async findUserId(kind, value) {
    const { data } = await admin
      .from('profiles')
      .select('id')
      .eq(kind, value)
      .eq('is_demo', false)
      .maybeSingle();
    return (data?.id as string | undefined) ?? null;
  },
  async getCode(userId) {
    const { data } = await admin
      .from('recovery_codes')
      .select('code_hash, salt')
      .eq('user_id', userId)
      .maybeSingle();
    return data ?? null;
  },
  async saveCode(userId, codeHash, salt) {
    const { error } = await admin
      .from('recovery_codes')
      .upsert({ user_id: userId, code_hash: codeHash, salt, updated_at: new Date().toISOString() });
    if (error) throw error;
  },
  async deleteCode(userId) {
    await admin.from('recovery_codes').delete().eq('user_id', userId);
  },
  async setPassword(userId, password) {
    const { error } = await admin.auth.admin.updateUserById(userId, { password });
    return !error;
  },
  async revokeSessions(userId) {
    const { error } = await admin.rpc('revoke_user_sessions', { p_user: userId });
    if (error) console.error('revoke_user_sessions failed', error.message);
  },
  async clearMustChange(userId) {
    await admin.from('profiles').update({ must_change_password: false }).eq('id', userId);
  },
  async recoveryEnabled() {
    const { data } = await admin
      .from('app_config')
      .select('value')
      .eq('key', 'features')
      .maybeSingle();
    return (data?.value as Record<string, unknown> | undefined)?.recovery !== false;
  },
};

Deno.serve((req) =>
  handle(req, deps).catch((e) => {
    console.error(e);
    return new Response(JSON.stringify({ ok: false, error: 'err_generic' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  }),
);
