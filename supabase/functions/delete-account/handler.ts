// delete-account (§10.5). Pure request handling; index.ts wires real deps.
// Checks the last-admin rule, removes the avatar, then deletes the auth user. Data cascades;
// split memberships become placeholders (user_id set null) so group history still balances.

export interface Deps {
  userFromJwt(jwt: string): Promise<string | null>;
  /** Role and active-admin / user counts for the rule check. */
  adminState(userId: string): Promise<{ isAdmin: boolean; admins: number; users: number }>;
  detachSplitMembers(userId: string): Promise<void>;
  removeAvatar(userId: string): Promise<void>;
  deleteUser(userId: string): Promise<boolean>;
  /** Remove receipt files of the projects that went with the account. */
  emptyTrash(): Promise<void>;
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

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { ok: false, error: 'err_generic' });
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const uid = jwt ? await deps.userFromJwt(jwt) : null;
  if (!uid) return json(401, { ok: false, error: 'err_generic' });

  const s = await deps.adminState(uid);
  // "Keep at least one admin": the last admin can't leave while other users exist.
  if (s.isAdmin && s.admins <= 1 && s.users > 1)
    return json(409, { ok: false, error: 'last_admin' });

  await deps.detachSplitMembers(uid);
  await deps.removeAvatar(uid);
  if (!(await deps.deleteUser(uid))) return json(500, { ok: false, error: 'err_generic' });
  // Best effort: the account is gone; the reminder schedule retries what is left.
  await deps.emptyTrash().catch(() => {});
  return json(200, { ok: true });
}
