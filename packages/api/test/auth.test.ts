import { describe, expect, it, vi } from 'vitest';
import {
  authError,
  signIn,
  signUp,
  waitMinutes,
  resetWithRecoveryCode,
  setNewPassword,
  type DftClient,
} from '../src/index';

describe('authError', () => {
  it('maps Supabase codes to screen messages', () => {
    expect(authError({ code: 'invalid_credentials', status: 400 }).error).toBe('err_login');
    expect(authError({ code: 'user_banned', status: 400 }).error).toBe('err_disabled');
    expect(authError({ code: 'captcha_failed' }).error).toBe('err_captcha');
    expect(authError({ code: 'email_exists' }).error).toBe('err_taken_email');
    expect(authError({ code: 'weak_password' }).error).toBe('err_pw_weak');
    expect(authError({ code: 'otp_expired' }).error).toBe('fp_bad_code');
    expect(authError({ code: 'email_not_confirmed' })).toMatchObject({
      error: 'err_login',
      needsVerify: true,
    });
    expect(
      authError({
        message: 'An account with this mobile number already exists.',
        hint: 'phone_taken',
      }).error,
    ).toBe('err_taken_mobile');
    expect(authError({ name: 'AuthRetryableFetchError', message: 'Failed to fetch' }).error).toBe(
      'err_network',
    );
    expect(authError({ message: 'weird' }).error).toBe('err_generic');
  });
  it('turns rate limits into "Try again in N minutes"', () => {
    expect(
      authError({ status: 429, code: 'over_request_rate_limit', message: 'after 42 seconds' }),
    ).toEqual({
      ok: false,
      error: 'err_rate_limit',
      vars: { n: 1 },
    });
    expect(
      authError({ code: 'PT429', message: 'Too many attempts. Try again later.' }).vars,
    ).toEqual({ n: 10 });
    expect(waitMinutes('you can only request this after 130 seconds')).toBe(3);
  });
});

type Rpc = (fn: string, args: unknown) => Promise<{ data: unknown; error: unknown }>;
function fakeClient(opts: { rpc?: Rpc; auth?: Record<string, unknown>; invoke?: unknown }) {
  return {
    rpc: vi.fn(opts.rpc ?? (async () => ({ data: null, error: null }))),
    auth: opts.auth ?? {},
    functions: { invoke: vi.fn(opts.invoke as never) },
  } as unknown as DftClient & { rpc: ReturnType<typeof vi.fn> };
}

describe('signIn', () => {
  it('exchanges a mobile number and password for the email first', async () => {
    const signInWithPassword = vi.fn(async () => ({ error: null }));
    const c = fakeClient({
      rpc: async () => ({ data: 'sunil@example.com', error: null }),
      auth: { signInWithPassword },
    });
    const r = await signIn(c, { identifier: '+91 98470 12345', password: 'x' });
    expect(r).toEqual({ ok: true, email: 'sunil@example.com' });
    expect(c.rpc).toHaveBeenCalledWith('email_for_phone_login', {
      p_phone: '9847012345',
      p_password: 'x',
    });
    expect(signInWithPassword).toHaveBeenCalledWith({ email: 'sunil@example.com', password: 'x' });
  });
  it('treats an unknown mobile as a wrong password', async () => {
    const c = fakeClient({ auth: { signInWithPassword: vi.fn() } });
    expect(await signIn(c, { identifier: '9847012345', password: 'x' })).toMatchObject({
      error: 'err_login',
    });
  });
  it('passes the Turnstile token', async () => {
    const signInWithPassword = vi.fn(async () => ({ error: null }));
    const c = fakeClient({ auth: { signInWithPassword } });
    await signIn(c, { identifier: 'a@b.co', password: 'x', captchaToken: 'tok' });
    expect(signInWithPassword).toHaveBeenCalledWith({
      email: 'a@b.co',
      password: 'x',
      options: { captchaToken: 'tok' },
    });
  });
  it('flags an unconfirmed email for the verify screen', async () => {
    const c = fakeClient({
      auth: {
        signInWithPassword: async () => ({ error: { code: 'email_not_confirmed', status: 400 } }),
      },
    });
    expect(await signIn(c, { identifier: 'a@b.co', password: 'x' })).toMatchObject({
      needsVerify: true,
      vars: { email: 'a@b.co' },
    });
  });
});

describe('signUp', () => {
  const input = {
    fullName: ' Sunil ',
    email: 'Sunil@Example.com',
    phone: '098470 12345',
    dob: '1990-04-01',
    annualIncome: 600000,
    password: 'Str0ng!pass',
    lang: 'en' as const,
  };
  it('checks the mobile number, then signs up with profile metadata', async () => {
    const su = vi.fn(async () => ({ data: { user: { identities: [{}] } }, error: null }));
    const c = fakeClient({ rpc: async () => ({ data: true, error: null }), auth: { signUp: su } });
    expect(await signUp(c, input)).toEqual({ ok: true });
    expect(c.rpc).toHaveBeenCalledWith('phone_available', { p_phone: '9847012345' });
    expect(su).toHaveBeenCalledWith({
      email: 'sunil@example.com',
      password: 'Str0ng!pass',
      options: {
        data: {
          full_name: 'Sunil',
          phone: '9847012345',
          dob: '1990-04-01',
          annual_income: 600000,
          lang: 'en',
        },
      },
    });
  });
  it('reports a taken mobile number before signing up', async () => {
    const su = vi.fn();
    const c = fakeClient({ rpc: async () => ({ data: false, error: null }), auth: { signUp: su } });
    expect(await signUp(c, input)).toMatchObject({ error: 'err_taken_mobile' });
    expect(su).not.toHaveBeenCalled();
  });
  it('detects an existing email (no identities)', async () => {
    const c = fakeClient({
      rpc: async () => ({ data: true, error: null }),
      auth: { signUp: async () => ({ data: { user: { identities: [] } }, error: null }) },
    });
    expect(await signUp(c, input)).toMatchObject({ error: 'err_taken_email' });
  });
});

describe('recovery code redeem', () => {
  it('returns the function error key from the response body', async () => {
    const context = new Response(JSON.stringify({ ok: false, error: 'fp_bad_code' }), {
      status: 400,
    });
    const c = fakeClient({
      invoke: async () => ({ data: null, error: { name: 'FunctionsHttpError', context } }),
    });
    expect(await resetWithRecoveryCode(c, 'a@b.co', 'AAAA-AAAA-AAAA', 'x')).toMatchObject({
      error: 'fp_bad_code',
    });
  });
  it('maps 429 to the rate-limit message', async () => {
    const context = new Response('no', { status: 429 });
    const c = fakeClient({
      invoke: async () => ({ data: null, error: { name: 'FunctionsHttpError', context } }),
    });
    expect(await resetWithRecoveryCode(c, 'a@b.co', 'AAAA-AAAA-AAAA', 'x')).toMatchObject({
      error: 'err_rate_limit',
    });
  });
});

describe('setNewPassword', () => {
  it('updates the password then clears the must-change flag', async () => {
    const updateUser = vi.fn(async () => ({ error: null }));
    const c = fakeClient({ auth: { updateUser } });
    expect(await setNewPassword(c, 'N3w!password')).toEqual({ ok: true });
    expect(c.rpc).toHaveBeenCalledWith('clear_must_change');
  });
});
