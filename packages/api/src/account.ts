/** Drawer pages: profile, password, preferences, your data and account deletion (§7.11, §10.5, §18). */
import type { DftClient } from './client';
import { authError, type AuthErrorKey, type AuthResult } from './auth';

const fail = (error: AuthErrorKey): AuthResult => ({ ok: false, error });

export interface ProfileInput {
  fullName: string;
  email: string;
  phone: string;
  dob: string;
  annualIncome: number | null;
}

/** The profiles columns a profile save writes (the email is Supabase Auth's). */
export const profileRow = (p: ProfileInput) => ({
  full_name: p.fullName.trim(),
  phone: p.phone,
  dob: p.dob,
  annual_income: p.annualIncome,
});

/**
 * Save profile fields. A changed email goes through Supabase Auth, which sends a confirmation
 * to the new address; the profiles row follows once it is confirmed.
 */
export async function updateProfile(
  client: DftClient,
  userId: string,
  currentEmail: string,
  p: ProfileInput,
): Promise<AuthResult> {
  const { error } = await client.from('profiles').update(profileRow(p)).eq('id', userId);
  if (error) return error.code === '23505' ? fail('err_taken_mobile') : authError(error);
  if (p.email !== currentEmail) {
    const r = await client.auth.updateUser({ email: p.email });
    if (r.error) return authError(r.error);
  }
  return { ok: true };
}

export async function removeAvatar(client: DftClient, userId: string): Promise<AuthResult> {
  await client.storage.from('avatars').remove([`${userId}/avatar.jpg`]);
  const { error } = await client.from('profiles').update({ avatar_path: null }).eq('id', userId);
  return error ? authError(error) : { ok: true };
}

/** Public URL for a stored avatar, with a cache-buster so a new photo shows at once. */
export function avatarUrl(client: DftClient, path: string | null, bust = ''): string | null {
  if (!path) return null;
  const url = client.storage.from('avatars').getPublicUrl(path).data.publicUrl;
  return bust ? `${url}?v=${encodeURIComponent(bust)}` : url;
}

/** Check the current password by signing in again, then set the new one. */
export async function changePassword(
  client: DftClient,
  email: string,
  current: string,
  next: string,
): Promise<AuthResult> {
  const check = await client.auth.signInWithPassword({ email, password: current });
  if (check.error)
    return check.error.code === 'invalid_credentials' || /invalid login/i.test(check.error.message)
      ? fail('err_cur')
      : authError(check.error);
  const { error } = await client.auth.updateUser({ password: next });
  if (error) return error.code === 'same_password' ? fail('err_pw_weak') : authError(error);
  return { ok: true };
}

export async function savePrefs(
  client: DftClient,
  userId: string,
  prefs: { lang?: 'en' | 'ml'; currency?: string },
): Promise<void> {
  const { error } = await client.from('profiles').update(prefs).eq('id', userId);
  if (error) throw error;
}

// ---------------------------------------------------------------- your data
/** A backup file: everything `export_my_data` returns (spec 2026-12-21). */
export interface Backup {
  app: 'debt-free-tracker';
  version: 2;
  exported_at: string;
  data: Record<string, unknown>;
}

/** The personal sections a restore can put back, as `restore_my_data` takes them. */
const RESTORE_SECTIONS = [
  'debts',
  'debt_payments',
  'investments',
  'investment_payments',
  'goals',
  'spend_events',
  'expenses',
  'credit_tabs',
  'tab_payments',
  'incomes',
  'recurring_bills',
  'assets',
  'accounts',
  'account_moves',
  'account_links',
] as const;
/** Sections an old (version 1) file always has. */
const V1_SECTIONS = ['debts', 'debt_payments', 'investments', 'investment_payments', 'goals'];

export type RestorePayload = Partial<Record<(typeof RESTORE_SECTIONS)[number], unknown[]>> & {
  settings?: Record<string, unknown>;
  /** The database puts back only my own projects that are gone. */
  business?: unknown[];
};

const isObj = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);

/** Everything the user has, as one JSON-ready object (DPDP data export, §18). */
export async function exportData(client: DftClient, now = new Date()): Promise<Backup> {
  const { data, error } = await client.rpc('export_my_data');
  if (error) throw error;
  return {
    app: 'debt-free-tracker',
    version: 2,
    exported_at: now.toISOString(),
    data: data as Record<string, unknown>,
  };
}

/**
 * Read a backup file (version 1 or 2) into what a restore puts back. Split groups, Business
 * projects, notifications and the profile in a file are the user's record only: they are
 * shared with others, so a restore never rewrites them. Returns null when it isn't our file.
 */
export function parseBackup(text: string): RestorePayload | null {
  let o: Record<string, unknown>;
  try {
    const x: unknown = JSON.parse(text);
    if (!isObj(x) || x.app !== 'debt-free-tracker') return null;
    o = x;
  } catch {
    return null;
  }
  const src = o.version === 1 ? o.tables : o.version === 2 ? o.data : null;
  if (!isObj(src)) return null;
  const out: RestorePayload = {};
  for (const k of RESTORE_SECTIONS) {
    if (src[k] === undefined) {
      if (o.version === 1 && V1_SECTIONS.includes(k)) return null;
      continue;
    }
    if (!Array.isArray(src[k])) return null;
    out[k] = src[k];
  }
  const settings = o.version === 1 ? o.settings : src.settings;
  if (isObj(settings)) out.settings = settings;
  if (Array.isArray(src.business) && src.business.length) out.business = src.business;
  return out;
}

/**
 * Erase all data (spec 2026-12-21). The database does it in one step; first remove the
 * receipt files of the projects it will delete (the ones no one else has joined), which only
 * the app can do.
 */
export async function eraseMyData(client: DftClient, userId: string): Promise<void> {
  const partners = await client.from('bpt_partners').select('project_id, user_id');
  if (partners.error) throw partners.error;
  const rows = partners.data ?? [];
  const solo = [
    ...new Set(rows.filter((r) => r.user_id === userId).map((r) => r.project_id)),
  ].filter((p) => !rows.some((r) => r.project_id === p && r.user_id && r.user_id !== userId));
  if (solo.length) {
    const bills = await client
      .from('bpt_expenses')
      .select('receipt_path')
      .in('project_id', solo)
      .not('receipt_path', 'is', null);
    if (bills.error) throw bills.error;
    const paths = (bills.data ?? []).map((b) => b.receipt_path).filter((x): x is string => !!x);
    if (paths.length) await client.storage.from('bpt-receipts').remove(paths);
  }
  const { error } = await client.rpc('erase_my_data');
  if (error) throw error;
}

/** Put back the personal data in a backup, all or nothing (`restore_my_data`). */
export async function importData(client: DftClient, p: RestorePayload): Promise<void> {
  const { error } = await client.rpc('restore_my_data', { p: p as never });
  if (error) throw error;
}

/** Delete the account through the delete-account Edge Function (§10.5). */
export async function deleteAccount(client: DftClient): Promise<AuthResult> {
  const { data, error } = await client.functions.invoke<{ ok?: boolean; error?: string }>(
    'delete-account',
    { method: 'POST', body: {} },
  );
  const code =
    data?.error ??
    ((error as { context?: { status?: number } } | null)?.context?.status === 409
      ? 'last_admin'
      : undefined);
  if (code === 'last_admin') return fail('us_last_admin');
  if (error || !data?.ok) return authError(error);
  return { ok: true };
}

/** The post-sign-up install sheet shows once (§14.2). */
export async function markInstallPromptSeen(client: DftClient, userId: string): Promise<void> {
  await client.from('profiles').update({ install_prompt_seen: true }).eq('id', userId);
}
