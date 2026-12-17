import { describe, expect, it, vi } from 'vitest';
import {
  handle,
  type Deps,
  type Target,
} from '../../../../supabase/functions/admin-user-action/handler';

const req = (body: unknown, jwt = 'admin') =>
  new Request('https://x/functions/v1/admin-user-action', {
    method: 'POST',
    headers: { authorization: `Bearer ${jwt}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

function deps(targets: Target[] = [], admins = 2, demo = true) {
  const calls: string[] = [];
  const d: Deps = {
    userFromJwt: async (j) => (j === 'admin' ? 'a1' : j === 'user' ? 'u9' : null),
    isActiveAdmin: async (id) => id === 'a1',
    getTarget: async (id) => targets.find((t) => t.id === id) ?? null,
    countAdmins: async () => admins,
    sendReset: vi.fn(async (e: string) => void calls.push(`reset ${e}`)),
    setPassword: vi.fn(async () => {}),
    updateProfile: vi.fn(
      async (id: string, p: Record<string, unknown>) =>
        void calls.push(`update ${id} ${JSON.stringify(p)}`),
    ),
    setBanned: vi.fn(async (id: string, b: boolean) => void calls.push(`ban ${id} ${b}`)),
    revokeSessions: vi.fn(async (id: string) => void calls.push(`revoke ${id}`)),
    deleteUser: vi.fn(async (id: string) => void calls.push(`delete ${id}`)),
    audit: vi.fn(
      async (_a: string, action: string, target: string | null) =>
        void calls.push(`audit ${action} ${target}`),
    ),
    createDemoUser: vi.fn(async () => {}),
    removeDemoUsers: vi.fn(async () => 12),
    allowDemo: () => demo,
    randomPassword: () => 'Temp#Pass123a',
  };
  return { d, calls };
}
const user: Target = {
  id: 'u1',
  email: 'u1@example.com',
  role: 'user',
  disabled: false,
  is_demo: false,
};
const adminB: Target = {
  id: 'a2',
  email: 'a2@example.com',
  role: 'admin',
  disabled: false,
  is_demo: false,
};

describe('admin-user-action', () => {
  it('refuses non-admins', async () => {
    const { d } = deps([user]);
    expect((await handle(req({ action: 'disable', user_id: 'u1' }, 'user'), d)).status).toBe(403);
    expect((await handle(req({ action: 'disable', user_id: 'u1' }, 'nope'), d)).status).toBe(401);
  });
  it('sends a reset email and audits it', async () => {
    const { d, calls } = deps([user]);
    expect((await handle(req({ action: 'send_reset', user_id: 'u1' }), d)).status).toBe(200);
    expect(calls).toEqual(['reset u1@example.com', 'audit send_reset u1']);
  });
  it('sets a temporary password and must-change', async () => {
    const { d, calls } = deps([user]);
    const r = await handle(req({ action: 'temp_password', user_id: 'u1' }), d);
    expect(await r.json()).toEqual({ ok: true, password: 'Temp#Pass123a' });
    expect(calls).toContain('update u1 {"must_change_password":true}');
    expect(calls).toContain('revoke u1');
  });
  it('disables with a ban and the profile flag', async () => {
    const { d, calls } = deps([user]);
    await handle(req({ action: 'disable', user_id: 'u1' }), d);
    expect(calls).toEqual([
      'ban u1 true',
      'update u1 {"disabled":true}',
      'revoke u1',
      'audit disable u1',
    ]);
  });
  it('keeps at least one admin', async () => {
    const { d } = deps([adminB], 1);
    for (const body of [
      { action: 'set_role', user_id: 'a2', role: 'user' },
      { action: 'disable', user_id: 'a2' },
      { action: 'delete', user_id: 'a2' },
    ]) {
      const r = await handle(req(body), d);
      expect(r.status).toBe(409);
      expect(await r.json()).toEqual({ ok: false, error: 'last_admin' });
    }
    expect(d.deleteUser).not.toHaveBeenCalled();
  });
  it('audits before deleting', async () => {
    const { d, calls } = deps([user]);
    await handle(req({ action: 'delete', user_id: 'u1' }), d);
    expect(calls).toEqual(['audit delete u1', 'delete u1']);
  });
  it('will not act on the caller', async () => {
    const { d } = deps([{ ...adminB, id: 'a1' }]);
    expect((await handle(req({ action: 'delete', user_id: 'a1' }), d)).status).toBe(400);
  });
  it('adds 12 demo users only when allowed', async () => {
    const on = deps();
    const r = await handle(req({ action: 'add_demo' }), on.d, new Date(2026, 11, 7));
    expect(await r.json()).toEqual({ ok: true, count: 12 });
    expect(on.d.createDemoUser).toHaveBeenCalledTimes(12);
    const off = deps([], 2, false);
    expect((await handle(req({ action: 'add_demo' }), off.d)).status).toBe(403);
  });
});
