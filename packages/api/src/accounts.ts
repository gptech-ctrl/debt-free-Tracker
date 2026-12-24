/** Accounts, transfers and which account an entry used (spec 2026-12-29). */
import type { AccountKind, AssetCategory } from '@dft/core';
import type { DftClient } from './client';
import type { Tables } from './database.types';

export type Account = Omit<Tables<'accounts'>, 'business' | 'kind'> & { kind: AccountKind };
export type AccountMove = Omit<Tables<'account_moves'>, 'kind'> & { kind: 'transfer' | 'adjust' };
export type AccountLink = Pick<Tables<'account_links'>, 'source' | 'source_id' | 'account_id'>;
/** One amount into (+) or out of (−) an account; `ref` is the move's or the entry's id. */
export interface Movement {
  account_id: string;
  moved_on: string;
  amount: number;
  ref: string;
}
/** Money received that isn't a project's profit: salary or other. */
export type MoneyIn = Pick<
  Tables<'incomes'>,
  'id' | 'amount' | 'source' | 'received_on' | 'salary'
>;
export type Asset = Omit<Tables<'assets'>, 'category'> & { category: AssetCategory };
export type AssetDraft = Pick<
  Asset,
  'name' | 'category' | 'invested' | 'current_value' | 'updated_on'
>;
export interface AccountData {
  assets: Asset[];
  incomes: MoneyIn[];
  accounts: Account[];
  moves: AccountMove[];
  links: AccountLink[];
  movements: Movement[];
}
export type LinkSource =
  | 'expenses'
  | 'incomes'
  | 'debt_payments'
  | 'investment_payments'
  | 'tab_payments'
  | 'bpt_payments'
  | 'bpt_expense_payments'
  | 'split_expenses'
  | 'split_settlements';

export type AccountDraft = Pick<
  Account,
  'name' | 'kind' | 'project_id' | 'opening' | 'opened_on' | 'is_default' | 'closed'
>;
export type MoveDraft = Pick<
  AccountMove,
  'from_id' | 'to_id' | 'amount' | 'moved_on' | 'kind' | 'note'
>;

const check = <T>(r: { data: T; error: unknown; status?: number }): T => {
  if (r.error) throw Object.assign(r.error as object, { status: r.status });
  return r.data;
};

/** Before the database has the tables there are simply no accounts. */
const missing = (e: { code?: string } | null) => e?.code === 'PGRST205' || e?.code === '42P01';

/** The server answers 1,000 rows at most: read them all, in a stable order. */
async function all<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let at = 0; ; at += 1000) {
    const rows = check(await page(at, at + 999)) ?? [];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

export async function fetchAccounts(client: DftClient): Promise<AccountData> {
  const a = await client.from('accounts').select('*').order('created_at');
  if (missing(a.error))
    return { accounts: [], moves: [], links: [], movements: [], incomes: [], assets: [] };
  const accounts = check(a) as unknown as Account[];
  const [rows, moves, links, movements, incomes] = await Promise.all([
    client.from('assets').select('*').order('created_at'),
    all((x, y) =>
      client.from('account_moves').select('*').order('moved_on').order('id').range(x, y),
    ),
    all((x, y) =>
      client
        .from('account_links')
        .select('source, source_id, account_id')
        .order('source')
        .order('source_id')
        .range(x, y),
    ),
    all((x, y) =>
      client.rpc('account_movements').order('ref').order('account_id').order('amount').range(x, y),
    ),
    all((x, y) =>
      client
        .from('incomes')
        .select('id, amount, source, received_on, salary')
        .is('bpt_project_id', null)
        .order('received_on')
        .order('id')
        .range(x, y),
    ),
  ]);
  // Its own table, from a later update: none until that is in the database.
  const assets = missing(rows.error) ? [] : (check(rows) as unknown as Asset[]);
  return {
    accounts,
    moves: moves as unknown as AccountMove[],
    links,
    movements: movements as Movement[],
    incomes,
    assets,
  };
}

export async function saveAccount(client: DftClient, id: string, draft: AccountDraft) {
  check(await client.from('accounts').upsert({ id, ...draft }));
}
export async function deleteMoneyAccount(client: DftClient, id: string) {
  check(await client.from('accounts').delete().eq('id', id));
}
export async function saveMove(client: DftClient, id: string, draft: MoveDraft) {
  check(await client.from('account_moves').upsert({ id, ...draft }));
}
export async function deleteMove(client: DftClient, id: string) {
  check(await client.from('account_moves').delete().eq('id', id));
}
/** Say which account an entry used; null takes it off. */
export async function setLink(
  client: DftClient,
  uid: string,
  source: LinkSource,
  sourceId: string,
  accountId: string | null,
) {
  check(
    accountId
      ? await client
          .from('account_links')
          .upsert(
            { user_id: uid, source, source_id: sourceId, account_id: accountId },
            { onConflict: 'user_id,source,source_id' },
          )
      : await client.from('account_links').delete().eq('source', source).eq('source_id', sourceId),
  );
}

export async function saveAsset(client: DftClient, id: string, draft: AssetDraft) {
  check(await client.from('assets').upsert({ id, ...draft }));
}
export async function deleteAsset(client: DftClient, id: string) {
  check(await client.from('assets').delete().eq('id', id));
}

/** Sent again it changes nothing. */
export async function addIncome(client: DftClient, uid: string, i: MoneyIn) {
  check(await client.from('incomes').upsert({ ...i, user_id: uid }));
}
export async function deleteIncome(client: DftClient, id: string) {
  check(await client.from('incomes').delete().eq('id', id));
}
