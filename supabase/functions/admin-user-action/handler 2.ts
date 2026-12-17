// admin-user-action (§10.4, §8.2, §8.4). Pure request handling; index.ts wires real deps.
// Uses the service role, checks the caller is an active admin, and writes admin_audit.
import { demoUsers, type DemoUser } from '../_shared/core/index.ts';

export type Action =
  | 'send_reset'
  | 'temp_password'
  | 'set_role'
  | 'disable'
  | 'enable'
  | 'delete'
  | 'add_demo'
  | 'remove_demo';

export interface Target {
  id: string;
  email: string;
  role: 'user' | 'admin';
  disabled: boolean;
  is_demo: boolean;
}

export interface Deps {
  userFromJwt(jwt: string): Promise<string | null>;
  isActiveAdmin(userId: string): Promise<boolean>;
  getTarget(userId: string): Promise<Target | null>;
  /** Active (not disabled) admins. */
  countAdmins(): Promise<number>;
  sendReset(email: string): Promise<void>;
  setPassword(userId: string, password: string): Promise<void>;
  updateProfile(userId: string, patch: Record<string, unknown>): Promise<void>;
  setBanned(userId: string, banned: boolean): Promise<void>;
  /** Sign the user out on every device (best effort). */
  revokeSessions(userId: string): Promise<void>;
  deleteUser(userId: string): Promise<void>;
  audit(adminId: string, action: string, target: string | null, details?: unknown): Promise<void>;
  createDemoUser(u: DemoUser): Promise<void>;
  removeDemoUsers(): Promise<number>;
  allowDemo(): boolean;
  randomPassword(): string;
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
const err = (status: number, error: string) => json(status, { ok: false, error });

/** Would this change leave no active admin? */
async function losesLastAdmin(deps: Deps, t: Target): Promise<boolean> {
  return t.role === 'admin' && !t.disabled && (await deps.countAdmins()) <= 1;
}

export async function handle(req: Request, deps: Deps, today = new Date()): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return err(405, 'err_generic');
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const me = jwt ? await deps.userFromJwt(jwt) : null;
  if (!me) return err(401, 'err_generic');
  if (!(await deps.isActiveAdmin(me))) return err(403, 'ad_noaccess');

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return err(400, 'err_generic');
  }
  const action = body.action as Action;

  if (action === 'add_demo' || action === 'remove_demo') {
    if (!deps.allowDemo()) return err(403, 'err_generic');
    if (action === 'add_demo') {
      const people = demoUsers(today);
      for (const u of people) await deps.createDemoUser(u);
      await deps.audit(me, 'add_demo', null, { count: people.length });
      return json(200, { ok: true, count: people.length });
    }
    const count = await deps.removeDemoUsers();
    await deps.audit(me, 'remove_demo', null, { count });
    return json(200, { ok: true, count });
  }

  const id = typeof body.user_id === 'string' ? body.user_id : '';
  const t = id ? await deps.getTarget(id) : null;
  if (!t) return err(404, 'err_generic');
  // Admins act on others; their own account is managed from the user app.
  if (t.id === me && action !== 'send_reset') return err(400, 'err_generic');

  switch (action) {
    case 'send_reset':
      if (t.is_demo) return err(400, 'err_generic');
      await deps.sendReset(t.email);
      await deps.audit(me, action, t.id);
      return json(200, { ok: true });
    case 'temp_password': {
      const password = deps.randomPassword();
      await deps.setPassword(t.id, password);
      await deps.updateProfile(t.id, { must_change_password: true });
      await deps.revokeSessions(t.id);
      await deps.audit(me, action, t.id);
      return json(200, { ok: true, password });
    }
    case 'set_role': {
      const role = body.role === 'admin' ? 'admin' : 'user';
      if (role === 'user' && (await losesLastAdmin(deps, t))) return err(409, 'last_admin');
      await deps.updateProfile(t.id, { role });
      await deps.audit(me, action, t.id, { role });
      return json(200, { ok: true });
    }
    case 'disable':
    case 'enable': {
      const disabled = action === 'disable';
      if (disabled && (await losesLastAdmin(deps, t))) return err(409, 'last_admin');
      await deps.setBanned(t.id, disabled);
      await deps.updateProfile(t.id, { disabled });
      if (disabled) await deps.revokeSessions(t.id);
      await deps.audit(me, action, t.id);
      return json(200, { ok: true });
    }
    case 'delete':
      if (await losesLastAdmin(deps, t)) return err(409, 'last_admin');
      // Write the audit row first: the target's profile disappears with the user.
      await deps.audit(me, action, t.id, { email: t.email });
      await deps.deleteUser(t.id);
      return json(200, { ok: true });
    default:
      return err(400, 'err_generic');
  }
}
