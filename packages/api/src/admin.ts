/** Admin app data (§8, §10.4). Reads go through admin-only RPCs; actions through an Edge Function. */
import type { DftClient } from './client';
import type { Features } from './settings';
import type { Database } from './database.types';

type Fns = Database['public']['Functions'];
export type AdminUserRow = Fns['admin_users']['Returns'][number];
export type AdminFilter = 'all' | 'active' | 'admins' | 'disabled' | 'demo';

export interface AdminDashboard {
  users: number;
  admins: number;
  active_7d: number;
  new_month: number;
  debt_total: number;
  debt_users: number;
  invested: number;
  need_help: number;
  signins_14d: { day: string; count: number }[];
  new_by_month: { month: string; count: number }[];
  usage_top: { screen: string; count: number }[];
  debt_by_type: { type: string; amount: number }[];
  ages: Record<'u25' | '25_34' | '35_44' | '45_54' | '55p', number>;
  incomes: Record<'u25k' | '25k_50k' | '50k_1l' | '1l_2l' | '2lp', number>;
  help_list: {
    id: string;
    full_name: string;
    email: string;
    avatar_path: string | null;
    burden: number | null;
    overdue: number;
  }[];
}

export interface AdminUserDetail {
  profile: Record<string, unknown> & {
    id: string;
    full_name: string;
    email: string;
    phone: string | null;
    dob: string | null;
    monthly_income: number | null;
    avatar_path: string | null;
    role: 'user' | 'admin';
    disabled: boolean;
    is_demo: boolean;
    created_at: string;
    last_login_at: string | null;
    last_active_at: string | null;
    login_count: number;
  };
  settings: Record<string, unknown> | null;
  debts: (Record<string, unknown> & { payments: Record<string, unknown>[] })[];
  investments: (Record<string, unknown> & { paid: string[] })[];
  goals: Record<string, unknown>[];
  split_groups: number;
  activity: { sign_ins: number; top_features: { screen: string; count: number }[] };
  audit: { action: string; at: string; details: unknown; admin: string | null }[];
}

const must = <T>(r: { data: T; error: unknown }): T => {
  if (r.error) throw r.error;
  return r.data;
};

export async function hasAccounts(client: DftClient): Promise<boolean> {
  const { data, error } = await client.rpc('has_accounts');
  return error ? true : data === true;
}

export async function fetchAdminDashboard(client: DftClient): Promise<AdminDashboard> {
  return must(await client.rpc('admin_dashboard')) as unknown as AdminDashboard;
}

/** Users shown per page in the admin list. */
export const ADMIN_PAGE_SIZE = 20;

export async function fetchAdminUsers(
  client: DftClient,
  search: string,
  filter: AdminFilter,
  page: { limit: number; offset: number } = { limit: ADMIN_PAGE_SIZE, offset: 0 },
): Promise<AdminUserRow[]> {
  return (
    must(
      await client.rpc('admin_users', {
        p_search: search,
        p_filter: filter,
        p_limit: page.limit,
        p_offset: page.offset,
      }),
    ) ?? []
  );
}

/** Reading a user's data writes a 'view_user' audit entry (§8.4). */
export async function fetchAdminUserDetail(
  client: DftClient,
  userId: string,
): Promise<AdminUserDetail | null> {
  return must(
    await client.rpc('admin_user_detail', { p_uid: userId }),
  ) as unknown as AdminUserDetail | null;
}

export type AdminAction =
  | 'send_reset'
  | 'temp_password'
  | 'set_role'
  | 'disable'
  | 'enable'
  | 'delete'
  | 'add_demo'
  | 'remove_demo';

export type AdminActionResult =
  | { ok: true; password?: string; count?: number }
  | { ok: false; error: 'us_last_admin' | 'err_generic' | 'ad_noaccess' };

export async function adminAction(
  client: DftClient,
  action: AdminAction,
  userId?: string,
  extra: Record<string, unknown> = {},
): Promise<AdminActionResult> {
  const { data, error } = await client.functions.invoke<{
    ok?: boolean;
    error?: string;
    password?: string;
    count?: number;
  }>('admin-user-action', { method: 'POST', body: { action, user_id: userId, ...extra } });
  const status = (error as { context?: { status?: number } } | null)?.context?.status;
  if (data?.ok) return { ok: true, password: data.password, count: data.count };
  if (data?.error === 'last_admin' || status === 409) return { ok: false, error: 'us_last_admin' };
  if (status === 403) return { ok: false, error: 'ad_noaccess' };
  return { ok: false, error: 'err_generic' };
}

export async function saveFeatures(client: DftClient, features: Features): Promise<void> {
  must(await client.from('app_config').upsert({ key: 'features', value: features }));
}

export async function saveAnnouncement(client: DftClient, text: string): Promise<void> {
  must(
    await client
      .from('app_config')
      .upsert({ key: 'announcement', value: { text: text.trim().slice(0, 240) } }),
  );
}

/** "Copy as CSV" (§8.3). */
export function usersCsv(rows: readonly AdminUserRow[]): string {
  const head = [
    'Name',
    'Email',
    'Mobile',
    'Joined',
    'Last active',
    'Role',
    'Status',
    'Owes',
    'Monthly EMIs',
    'Income',
  ];
  const cell = (c: unknown) => {
    const s = String(c ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const day = (iso: string | null) => (iso ? iso.slice(0, 10) : '');
  const lines = rows.map((u) =>
    [
      u.full_name,
      u.email,
      u.phone ? `+91${u.phone}` : '',
      day(u.created_at),
      day(u.last_active_at),
      u.role,
      u.disabled ? 'disabled' : 'active',
      Math.round(Number(u.owes) || 0),
      Math.round(Number(u.emis) || 0),
      Math.round(Number(u.monthly_income) || 0),
    ]
      .map(cell)
      .join(','),
  );
  return [head.join(','), ...lines].join('\n');
}
