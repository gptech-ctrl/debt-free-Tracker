// Runs the Edge Function handler in Node with in-memory deps (excluded from tsc: Deno paths).
import { beforeEach, describe, expect, it } from 'vitest';
import { hashRecoveryCode, newSalt } from '@dft/core';
import { handle, type Deps } from '../../../../supabase/functions/verify-recovery-code/handler.ts';

const UID = '11111111-1111-1111-1111-111111111111';
const CODE = 'ABCD-EFGH-JKMN';
const GOOD_PW = 'N3w!passw0rd';

let codes: Map<string, { code_hash: string; salt: string }>;
let hits: Map<string, number>;
let passwords: Map<string, string>;
let mustChangeCleared: string[];
let revoked: string[];
let enabled: boolean;

const deps: Deps = {
  userFromJwt: async (jwt) => (jwt === 'user-jwt' ? UID : null),
  hitRateLimit: async (bucket, key, max) => {
    const k = `${bucket}|${key}`;
    hits.set(k, (hits.get(k) ?? 0) + 1);
    return hits.get(k)! <= max;
  },
  findUserId: async (kind, value) =>
    (kind === 'email' && value === 'sunil@example.com') ||
    (kind === 'phone' && value === '9847012345')
      ? UID
      : null,
  getCode: async (uid) => codes.get(uid) ?? null,
  saveCode: async (uid, code_hash, salt) => void codes.set(uid, { code_hash, salt }),
  deleteCode: async (uid) => void codes.delete(uid),
  setPassword: async (uid, pw) => (passwords.set(uid, pw), true),
  revokeSessions: async (uid) => void revoked.push(uid),
  clearMustChange: async (uid) => void mustChangeCleared.push(uid),
  recoveryEnabled: async () => enabled,
};

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('http://fn/verify-recovery-code', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '1.2.3.4', ...headers },
    body: JSON.stringify(body),
  });

beforeEach(async () => {
  codes = new Map();
  hits = new Map();
  passwords = new Map();
  mustChangeCleared = [];
  revoked = [];
  enabled = true;
  const salt = newSalt();
  codes.set(UID, { code_hash: await hashRecoveryCode(CODE, salt), salt });
});

describe('create', () => {
  it('needs a signed-in user', async () => {
    expect((await handle(post({ mode: 'create' }), deps)).status).toBe(401);
  });
  it('returns a new code once and stores only its hash', async () => {
    const res = await handle(post({ mode: 'create' }, { authorization: 'Bearer user-jwt' }), deps);
    const body = (await res.json()) as { ok: boolean; code: string };
    expect(res.status).toBe(200);
    expect(body.code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const row = codes.get(UID)!;
    expect(row.code_hash).not.toContain(body.code.replace(/-/g, ''));
    expect(row.code_hash).toBe(await hashRecoveryCode(body.code, row.salt));
  });
  it('answers preflight requests with CORS headers', async () => {
    const res = await handle(new Request('http://fn', { method: 'OPTIONS' }), deps);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
  });
});

describe('redeem', () => {
  it('sets the password, clears must-change and burns the code', async () => {
    const res = await handle(
      post({
        mode: 'redeem',
        identifier: '+91 98470 12345',
        code: 'abcd efgh jkmn',
        password: GOOD_PW,
      }),
      deps,
    );
    expect(res.status).toBe(200);
    expect(passwords.get(UID)).toBe(GOOD_PW);
    expect(mustChangeCleared).toEqual([UID]);
    expect(revoked).toEqual([UID]);
    expect(codes.has(UID)).toBe(false);
  });
  it('rejects a wrong code and an unknown account the same way', async () => {
    const wrong = await handle(
      post({
        mode: 'redeem',
        identifier: 'sunil@example.com',
        code: 'AAAA-AAAA-AAAA',
        password: GOOD_PW,
      }),
      deps,
    );
    const unknown = await handle(
      post({ mode: 'redeem', identifier: 'nobody@example.com', code: CODE, password: GOOD_PW }),
      deps,
    );
    expect(wrong.status).toBe(400);
    expect(await wrong.json()).toEqual({ ok: false, error: 'fp_bad_code' });
    expect(unknown.status).toBe(400);
    expect(await unknown.json()).toEqual({ ok: false, error: 'fp_bad_code' });
    expect(passwords.size).toBe(0);
  });
  it('refuses a weak password', async () => {
    const res = await handle(
      post({ mode: 'redeem', identifier: 'sunil@example.com', code: CODE, password: 'password' }),
      deps,
    );
    expect(await res.json()).toMatchObject({ error: 'err_pw_weak' });
  });
  it('rate-limits guesses per account', async () => {
    let last: Response | null = null;
    for (let i = 0; i < 6; i++)
      last = await handle(
        post({
          mode: 'redeem',
          identifier: 'sunil@example.com',
          code: 'AAAA-AAAA-AAAA',
          password: GOOD_PW,
        }),
        deps,
      );
    expect(last!.status).toBe(429);
    expect(await last!.json()).toEqual({ ok: false, error: 'err_rate_limit', vars: { n: 10 } });
  });
  it('is off when the recovery flag is off', async () => {
    enabled = false;
    const res = await handle(
      post({ mode: 'redeem', identifier: 'sunil@example.com', code: CODE, password: GOOD_PW }),
      deps,
    );
    expect(res.status).toBe(403);
  });
});
