import { describe, expect, it } from 'vitest';
import { devFetch, stateFromUrl } from '../src/devstates';

const ok = async () => new Response('[{"id":1}]', { status: 200 });
const call = (f: typeof fetch, url: string, init?: RequestInit) => f(url, init);
const REST = 'https://x.supabase.co/rest/v1/debts?select=*';

describe('stateFromUrl', () => {
  it('reads ?state= from the search or the hash', () => {
    expect(stateFromUrl({ search: '?state=offline', hash: '' })).toBe('offline');
    expect(stateFromUrl({ search: '', hash: '#/debts?state=empty' })).toBe('empty');
    expect(stateFromUrl({ search: '?state=nonsense', hash: '' })).toBeNull();
    expect(stateFromUrl({ search: '', hash: '' })).toBeNull();
  });
});

describe('devFetch', () => {
  it('error: data calls answer 500; sign-in calls are left alone', async () => {
    const f = devFetch('error')(ok);
    expect((await call(f, REST)).status).toBe(500);
    expect((await call(f, 'https://x.supabase.co/auth/v1/token?grant_type=password')).status).toBe(
      200,
    );
  });

  it('offline: data calls fail like a dropped connection', async () => {
    await expect(call(devFetch('offline')(ok), REST)).rejects.toBeInstanceOf(TypeError);
  });

  it('empty: reading your data gives nothing; settings and profile still load', async () => {
    const f = devFetch('empty')(ok);
    expect(await (await call(f, REST)).json()).toEqual([]);
    expect(await (await call(f, 'https://x.supabase.co/rest/v1/profiles?id=eq.1')).json()).toEqual([
      { id: 1 },
    ]);
  });

  it('noresults: the admin user search finds nobody', async () => {
    const f = devFetch('noresults')(ok);
    const r = await call(f, 'https://x.supabase.co/rest/v1/rpc/admin_users', { method: 'POST' });
    expect(await r.json()).toEqual([]);
  });

  it('denied: data calls answer 403 permission denied', async () => {
    const r = await call(devFetch('denied')(ok), REST);
    expect(r.status).toBe(403);
    expect(await r.json()).toMatchObject({ code: '42501' });
  });

  it('session: the next data call and the renewal are refused, once', async () => {
    const f = devFetch('session')(ok);
    expect((await call(f, REST)).status).toBe(401);
    const refresh = 'https://x.supabase.co/auth/v1/token?grant_type=refresh_token';
    expect((await call(f, refresh, { method: 'POST' })).status).toBe(400);
    // After signing in again everything works.
    expect((await call(f, REST)).status).toBe(200);
  });

  it('loading: data calls never answer', async () => {
    const p = call(devFetch('loading')(ok), REST);
    const r = await Promise.race([
      p.then(() => 'answered'),
      new Promise((res) => setTimeout(() => res('waiting'), 50)),
    ]);
    expect(r).toBe('waiting');
  });

  it('loading and slow: the profile and app config still load at once, so the app can open', async () => {
    for (const st of ['loading', 'slow'] as const) {
      const f = devFetch(st)(ok);
      for (const u of [
        'https://x.supabase.co/rest/v1/profiles?id=eq.1',
        'https://x.supabase.co/rest/v1/app_config?select=*',
      ]) {
        const r = await Promise.race([
          call(f, u).then(() => 'answered'),
          new Promise((res) => setTimeout(() => res('waiting'), 50)),
        ]);
        expect(r).toBe('answered');
      }
    }
  });
});
