/**
 * Auth flows for the user app (§10). Each call returns a typed result; errors come back as an
 * i18n key (plus placeholder values), so screens never show raw server messages.
 */
import { isValidEmail, normalizePhone, parseIdentifier } from '@dft/core';
import type { DftClient } from './client';

export type AuthErrorKey =
  | 'err_login'
  | 'err_disabled'
  | 'err_rate_limit'
  | 'err_captcha'
  | 'err_taken_email'
  | 'err_taken_mobile'
  | 'err_pw_weak'
  | 'fp_bad_code'
  | 'err_noacc'
  | 'err_network'
  | 'err_generic'
  | 'fp_none'
  | 'err_cur'
  | 'us_last_admin';

export interface AuthFailure {
  ok: false;
  error: AuthErrorKey;
  vars?: Record<string, number | string>;
  /** Sign-in hit an unconfirmed email: go to the verify screen. */
  needsVerify?: boolean;
}
export type AuthResult<T = object> = ({ ok: true } & T) | AuthFailure;

interface ErrLike {
  name?: string;
  message?: string;
  status?: number;
  code?: string;
  hint?: string;
  details?: string;
}

/** Our own SQL rate limits use a 10-minute window (§18). */
const DEFAULT_WAIT_MIN = 10;

/** "…you can only request this after 42 seconds" → 1 minute. */
export function waitMinutes(message: string | undefined): number {
  const m = /(\d+)\s*second/i.exec(message ?? '');
  if (m) return Math.max(1, Math.ceil(Number(m[1]) / 60));
  const n = /(\d+)\s*minute/i.exec(message ?? '');
  return n ? Math.max(1, Number(n[1])) : DEFAULT_WAIT_MIN;
}

/** Map a Supabase Auth / PostgREST / fetch error to a screen message. */
export function authError(err: unknown, fallback: AuthErrorKey = 'err_generic'): AuthFailure {
  const e = (err ?? {}) as ErrLike;
  const msg = e.message ?? '';
  const code = e.code ?? '';
  if (
    e.status === 429 ||
    code === 'PT429' ||
    e.hint === 'rate_limited' ||
    /^over_.*rate_limit$/.test(code) ||
    /too many|rate limit/i.test(msg)
  )
    return { ok: false, error: 'err_rate_limit', vars: { n: waitMinutes(msg) } };
  if (code === 'user_banned' || /banned/i.test(msg)) return { ok: false, error: 'err_disabled' };
  if (code === 'captcha_failed' || /captcha/i.test(msg)) return { ok: false, error: 'err_captcha' };
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(msg))
    return { ok: false, error: 'err_login' };
  if (code === 'email_not_confirmed') return { ok: false, error: 'err_login', needsVerify: true };
  if (code === 'user_already_exists' || code === 'email_exists')
    return { ok: false, error: 'err_taken_email' };
  if (e.hint === 'phone_taken' || /mobile number already exists/i.test(msg + (e.details ?? '')))
    return { ok: false, error: 'err_taken_mobile' };
  if (code === 'weak_password') return { ok: false, error: 'err_pw_weak' };
  if (code === 'otp_expired' || /otp|token has expired|invalid.*token/i.test(msg))
    return { ok: false, error: 'fp_bad_code' };
  if (
    e.name === 'AuthRetryableFetchError' ||
    (e.name === 'TypeError' && /fetch/i.test(msg)) ||
    /failed to fetch|network/i.test(msg)
  )
    return { ok: false, error: 'err_network' };
  return { ok: false, error: fallback };
}

const fail = (error: AuthErrorKey, vars?: Record<string, number | string>): AuthFailure =>
  vars ? { ok: false, error, vars } : { ok: false, error };

/**
 * Email or mobile → email, for "Forgot password". Mobile numbers go through
 * email_for_reset, which is tightly rate-limited (security audit, Dec 2026).
 */
export async function resolveIdentifier(
  client: DftClient,
  identifier: string,
): Promise<AuthResult<{ email: string }>> {
  const id = parseIdentifier(identifier);
  if (!id) return fail('err_noacc');
  if (id.kind === 'email') return { ok: true, email: id.value };
  const { data, error } = await client.rpc('email_for_reset', { p_phone: id.value });
  if (error) return authError(error);
  if (!data) return fail('err_noacc');
  return { ok: true, email: data };
}

export interface SignInInput {
  identifier: string;
  password: string;
  captchaToken?: string | null;
}

/**
 * Sign in by email or mobile. A mobile number is exchanged for its email only when the
 * password matches too, so the lookup reveals nothing. An unknown mobile or a wrong
 * password both read as a wrong password, as in the prototype.
 */
export async function signIn(
  client: DftClient,
  { identifier, password, captchaToken }: SignInInput,
): Promise<AuthResult<{ email: string }>> {
  const id = parseIdentifier(identifier);
  if (!id) return fail('err_login');
  let email = id.value;
  if (id.kind === 'phone') {
    const { data, error } = await client.rpc('email_for_phone_login', {
      p_phone: id.value,
      p_password: password,
    });
    if (error) return authError(error);
    if (!data) return fail('err_login');
    email = data;
  }
  const { error } = await client.auth.signInWithPassword({
    email,
    password,
    ...(captchaToken ? { options: { captchaToken } } : {}),
  });
  if (error) {
    const f = authError(error, 'err_login');
    return f.needsVerify ? { ...f, vars: { email } } : f;
  }
  return { ok: true, email };
}

export interface SignUpInput {
  fullName: string;
  email: string;
  phone: string;
  dob: string;
  annualIncome: number | null;
  password: string;
  lang: 'en' | 'ml';
  captchaToken?: string | null;
}

/** Create the account; Supabase emails a 6-digit code (§10.1 steps 1–2). */
export async function signUp(client: DftClient, input: SignUpInput): Promise<AuthResult> {
  const phone = normalizePhone(input.phone);
  const avail = await client.rpc('phone_available', { p_phone: phone });
  if (avail.error) return authError(avail.error);
  if (avail.data === false) return fail('err_taken_mobile');
  const { data, error } = await client.auth.signUp({
    email: input.email.trim().toLowerCase(),
    password: input.password,
    options: {
      data: {
        full_name: input.fullName.trim(),
        phone,
        dob: input.dob,
        annual_income: input.annualIncome,
        lang: input.lang,
      },
      ...(input.captchaToken ? { captchaToken: input.captchaToken } : {}),
    },
  });
  if (error) return authError(error);
  // With email confirmation on, an existing address returns a user with no identities.
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0)
    return fail('err_taken_email');
  return { ok: true };
}

export async function verifySignupCode(
  client: DftClient,
  email: string,
  token: string,
): Promise<AuthResult> {
  const { error } = await client.auth.verifyOtp({ email, token: token.trim(), type: 'email' });
  return error ? authError(error, 'fp_bad_code') : { ok: true };
}

export async function resendSignupCode(
  client: DftClient,
  email: string,
  captchaToken?: string | null,
): Promise<AuthResult> {
  const { error } = await client.auth.resend({
    type: 'signup',
    email,
    ...(captchaToken ? { options: { captchaToken } } : {}),
  });
  return error ? authError(error) : { ok: true };
}

/** Forgot password, method "Email me a code" (§10.3). */
export async function sendResetCode(
  client: DftClient,
  email: string,
  captchaToken?: string | null,
): Promise<AuthResult> {
  if (!isValidEmail(email)) return fail('err_noacc');
  const { error } = await client.auth.resetPasswordForEmail(
    email,
    captchaToken ? { captchaToken } : undefined,
  );
  return error ? authError(error) : { ok: true };
}

/** Check the emailed code, then set the new password. Signs out afterwards so the user signs in again. */
export async function resetWithEmailCode(
  client: DftClient,
  email: string,
  token: string,
  password: string,
): Promise<AuthResult> {
  const v = await client.auth.verifyOtp({ email, token: token.trim(), type: 'recovery' });
  if (v.error) return authError(v.error, 'fp_bad_code');
  const u = await client.auth.updateUser({ password });
  if (u.error) return authError(u.error);
  await client.rpc('clear_must_change');
  await client.auth.signOut();
  return { ok: true };
}

/** Forgot password, method "Use my recovery code": the Edge Function sets the password (§10.3). */
export async function resetWithRecoveryCode(
  client: DftClient,
  identifier: string,
  code: string,
  password: string,
): Promise<AuthResult> {
  const { data, error } = await client.functions.invoke<{
    ok: boolean;
    error?: AuthErrorKey;
    vars?: Record<string, number>;
  }>('verify-recovery-code', { body: { mode: 'redeem', identifier, code, password } });
  if (error) {
    // FunctionsHttpError carries the JSON body in error.context (a Response).
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const body = (await ctx.json()) as { error?: AuthErrorKey; vars?: Record<string, number> };
        if (body.error) return fail(body.error, body.vars);
      } catch {
        /* fall through */
      }
      if (ctx.status === 429) return fail('err_rate_limit', { n: DEFAULT_WAIT_MIN });
    }
    return authError(error);
  }
  if (!data?.ok) return fail(data?.error ?? 'fp_bad_code', data?.vars);
  return { ok: true };
}

/** Create (or replace) the signed-in user's recovery code; returns it once. */
export async function createRecoveryCode(client: DftClient): Promise<AuthResult<{ code: string }>> {
  const { data, error } = await client.functions.invoke<{ ok: boolean; code?: string }>(
    'verify-recovery-code',
    {
      body: { mode: 'create' },
    },
  );
  if (error || !data?.code) return authError(error);
  return { ok: true, code: data.code };
}

/** Must-change flow: set the new password and clear the flag (§10.2). */
export async function setNewPassword(client: DftClient, password: string): Promise<AuthResult> {
  const { error } = await client.auth.updateUser({ password });
  if (error && error.code !== 'same_password') return authError(error);
  if (error) return fail('err_pw_weak');
  const r = await client.rpc('clear_must_change');
  return r.error ? authError(r.error) : { ok: true };
}

export interface MyProfile {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  avatarPath: string | null;
  role: 'user' | 'admin';
  lang: 'en' | 'ml';
  currency: string;
  mustChangePassword: boolean;
  disabled: boolean;
  installPromptSeen: boolean;
  dob: string | null;
  annualIncome: number | null;
  createdAt: string | null;
}

export async function fetchMyProfile(client: DftClient, userId: string): Promise<MyProfile | null> {
  const { data, error } = await client
    .from('profiles')
    .select(
      'id, full_name, email, phone, avatar_path, role, lang, currency, must_change_password, disabled, install_prompt_seen, dob, annual_income, created_at',
    )
    .eq('id', userId)
    .maybeSingle();
  if (error || !data) return null;
  return {
    id: data.id,
    fullName: data.full_name,
    email: data.email,
    phone: data.phone,
    avatarPath: data.avatar_path,
    role: data.role,
    lang: data.lang === 'ml' ? 'ml' : 'en',
    currency: data.currency,
    mustChangePassword: data.must_change_password,
    disabled: data.disabled,
    installPromptSeen: data.install_prompt_seen,
    dob: data.dob ?? null,
    annualIncome: data.annual_income == null ? null : Number(data.annual_income),
    createdAt: data.created_at ?? null,
  };
}

/** Upload the sign-up photo once the session exists (avatars/{uid}/avatar.jpg). */
export async function uploadAvatar(
  client: DftClient,
  userId: string,
  blob: Blob,
): Promise<AuthResult<{ path: string }>> {
  const path = `${userId}/avatar.jpg`;
  const up = await client.storage
    .from('avatars')
    .upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
  if (up.error) return authError(up.error);
  const { error } = await client.from('profiles').update({ avatar_path: path }).eq('id', userId);
  return error ? authError(error) : { ok: true, path };
}

export async function logLogin(client: DftClient, app: 'user' | 'admin'): Promise<void> {
  await client.rpc('log_login', {
    p_app: app,
    ...(typeof navigator === 'undefined' ? {} : { p_user_agent: navigator.userAgent }),
  });
}

/** Screen keys accepted by log_screen (§16). */
export const SCREENS = [
  'home',
  'debts',
  'plan',
  'breakdown',
  'cards',
  'invest',
  'goals',
  'retire',
  'compare',
  'budget',
  'split',
  'calendar',
  'profile',
  'password',
  'emi',
  'prepay',
  'data',
  'reminders',
] as const;
export type Screen = (typeof SCREENS)[number];

/** Route path → screen key, or null for routes that aren't tracked. */
export function screenForPath(path: string): Screen | null {
  const p = path.replace(/\/+$/, '') || '/';
  if (p === '/') return 'home';
  const [a, b] = p.slice(1).split('/');
  if (a === 'debts')
    return b === 'plan'
      ? 'plan'
      : b === 'breakdown'
        ? 'breakdown'
        : b === 'cards'
          ? 'cards'
          : 'debts';
  if (a === 'savings') {
    const m: Record<string, Screen> = {
      investments: 'invest',
      goals: 'goals',
      retirement: 'retire',
      compare: 'compare',
      budget: 'budget',
    };
    return (b && m[b]) || null;
  }
  return (SCREENS as readonly string[]).includes(a ?? '') ? (a as Screen) : null;
}

export async function logScreen(client: DftClient, screen: Screen): Promise<void> {
  await client.rpc('log_screen', { p_screen: screen });
}
