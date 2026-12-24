// Deno entry point for delete-account (§10.5).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { emptyTrash } from '../_shared/trash.ts';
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

const deps: Deps = {
  emptyTrash: () => emptyTrash(admin),
  async userFromJwt(jwt) {
    const { data } = await admin.auth.getUser(jwt);
    return data.user?.id ?? null;
  },
  async adminState(userId) {
    const [me, admins, users] = await Promise.all([
      admin.from('profiles').select('role').eq('id', userId).maybeSingle(),
      admin
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'admin')
        .eq('disabled', false),
      admin.from('profiles').select('id', { count: 'exact', head: true }),
    ]);
    return {
      isAdmin: me.data?.role === 'admin',
      admins: admins.count ?? 0,
      users: users.count ?? 0,
    };
  },
  async detachSplitMembers(userId) {
    await admin.from('split_members').update({ user_id: null }).eq('user_id', userId);
  },
  async removeAvatar(userId) {
    await admin.storage.from('avatars').remove([`${userId}/avatar.jpg`]);
  },
  async deleteUser(userId) {
    const { error } = await admin.auth.admin.deleteUser(userId);
    return !error;
  },
};

Deno.serve((req) => handle(req, deps));
