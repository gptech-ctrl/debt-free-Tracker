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
  const { error } = await client
    .from('profiles')
    .update({
      full_name: p.fullName.trim(),
      phone: p.phone,
      dob: p.dob,
      annual_income: p.annualIncome,
    })
    .eq('id', userId);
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
/** The user's own tables, in insert order (parents first). */
export const BACKUP_TABLES = [
  'debts',
  'debt_payments',
  'investments',
  'investment_payments',
  'goals',
] as const;
type BackupTable = (typeof BACKUP_TABLES)[number];

export interface Backup {
  app: 'debt-free-tracker';
  version: 1;
  exported_at: string;
  settings: Record<string, unknown> | null;
  tables: Record<BackupTable, Record<string, unknown>[]>;
}

const STRIP = ['user_id', 'created_at', 'updated_at'];
const clean = (row: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(row).filter(([k]) => !STRIP.includes(k)));

/** Everything the user owns, as one JSON-ready object (DPDP data export, §18). */
export async function exportData(
  client: DftClient,
  userId: string,
  now = new Date(),
): Promise<Backup> {
  const res = await Promise.all(
    BACKUP_TABLES.map((t) => client.from(t).select('*').eq('user_id', userId)),
  );
  const tables = {} as Backup['tables'];
  BACKUP_TABLES.forEach((t, i) => {
    const r = res[i]!;
    if (r.error) throw r.error;
    tables[t] = ((r.data ?? []) as Record<string, unknown>[]).map(clean);
  });
  const s = await client.from('user_settings').select('*').eq('user_id', userId).maybeSingle();
  if (s.error) throw s.error;
  return {
    app: 'debt-free-tracker',
    version: 1,
    exported_at: now.toISOString(),
    settings: s.data ? clean(s.data as Record<string, unknown>) : null,
    tables,
  };
}

/** Parse and check a backup file. Returns null when it isn't one of ours. */
export function parseBackup(text: string): Backup | null {
  try {
    const o = JSON.parse(text) as Partial<Backup>;
    if (o?.app !== 'debt-free-tracker' || o.version !== 1 || !o.tables) return null;
    for (const t of BACKUP_TABLES) if (!Array.isArray(o.tables[t])) return null;
    return o as Backup;
  } catch {
    return null;
  }
}

/** Delete debts, investments, goals (payments cascade) and the groups you own. Settings stay. */
export async function eraseMyData(client: DftClient, userId: string): Promise<void> {
  for (const t of ['debts', 'investments', 'goals'] as const) {
    const { error } = await client.from(t).delete().eq('user_id', userId);
    if (error) throw error;
  }
  const { error } = await client.from('split_groups').delete().eq('created_by', userId);
  if (error) throw error;
}

/** Replace the user's data with a backup. Rows keep their ids so payments stay linked. */
export async function importData(client: DftClient, userId: string, b: Backup): Promise<void> {
  await eraseMyData(client, userId);
  for (const t of BACKUP_TABLES) {
    const rows = b.tables[t].map((r) => ({ ...clean(r), user_id: userId }));
    if (!rows.length) continue;
    const { error } = await client.from(t).upsert(rows as never);
    if (error) throw error;
  }
  if (b.settings) {
    const { error } = await client
      .from('user_settings')
      .upsert({ ...clean(b.settings), user_id: userId } as never);
    if (error) throw error;
  }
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
