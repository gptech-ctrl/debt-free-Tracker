import { describe, expect, it, vi } from 'vitest';
import { handle, type Deps } from '../../../../supabase/functions/delete-account/handler';

const req = (auth = 'Bearer jwt', method = 'POST') =>
  new Request('https://x/functions/v1/delete-account', {
    method,
    headers: auth ? { authorization: auth } : {},
  });

function deps(state = { isAdmin: false, admins: 1, users: 3 }): Deps {
  return {
    userFromJwt: vi.fn(async (j: string) => (j === 'jwt' ? 'u1' : null)),
    adminState: vi.fn(async () => state),
    detachSplitMembers: vi.fn(async () => {}),
    removeAvatar: vi.fn(async () => {}),
    deleteUser: vi.fn(async () => true),
    emptyTrash: vi.fn(async () => {}),
  };
}

describe('delete-account', () => {
  it('needs a signed-in user', async () => {
    expect((await handle(req(''), deps())).status).toBe(401);
    expect((await handle(req('Bearer nope'), deps())).status).toBe(401);
  });
  it('deletes a normal user after detaching split members and the avatar', async () => {
    const d = deps();
    const r = await handle(req(), d);
    expect(r.status).toBe(200);
    expect(d.detachSplitMembers).toHaveBeenCalledWith('u1');
    expect(d.removeAvatar).toHaveBeenCalledWith('u1');
    expect(d.deleteUser).toHaveBeenCalledWith('u1');
  });
  it('blocks the last admin while other users exist', async () => {
    const d = deps({ isAdmin: true, admins: 1, users: 2 });
    const r = await handle(req(), d);
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ ok: false, error: 'last_admin' });
    expect(d.deleteUser).not.toHaveBeenCalled();
  });
  it('lets an admin go when another admin remains', async () => {
    expect((await handle(req(), deps({ isAdmin: true, admins: 2, users: 5 }))).status).toBe(200);
  });
  it('removes the queued receipt files after the account, and still succeeds if that fails', async () => {
    const order: string[] = [];
    const d: Deps = {
      userFromJwt: async () => 'u1',
      adminState: async () => ({ isAdmin: false, admins: 1, users: 2 }),
      detachSplitMembers: async () => {},
      removeAvatar: async () => {},
      deleteUser: vi.fn(async () => {
        order.push('user');
        return true;
      }),
      emptyTrash: async () => {
        order.push('files');
        throw new Error('storage down');
      },
    };
    expect((await handle(req(), d)).status).toBe(200);
    expect(order).toEqual(['user', 'files']);
  });
});
