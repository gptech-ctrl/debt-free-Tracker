/** Shared expense groups (§7.13, §11.11–11.12). Maths comes from packages/core. */
import {
  dueOn,
  expenseShares,
  groupBalances,
  isValidEmail,
  isValidPhone,
  normalizePhone,
  toLocalISODate,
  type SplitGroup,
  type SplitMode,
} from '@dft/core';
import type { DftClient } from './client';
import type { Tables, TablesInsert } from './database.types';
import { shareRows, splitGroupFromRows } from './mappers';

export type MemberRow = Tables<'split_members'>;
export type ExpenseRow = Tables<'split_expenses'>;
export type ShareRow = Tables<'split_expense_shares'>;
export type SettlementRow = Tables<'split_settlements'>;
export type SplitCategory = ExpenseRow['category'];
export const SPLIT_CATS: readonly SplitCategory[] = [
  'food',
  'travel',
  'stay',
  'fuel',
  'groceries',
  'rent',
  'utilities',
  'shopping',
  'fun',
  'other',
];

export interface ExpenseRecord extends ExpenseRow {
  shares: ShareRow[];
  parts: Record<string, number>;
}
export interface GroupRecord {
  id: string;
  name: string;
  createdBy: string | null;
  isSample: boolean;
  /** View-only: its owner erased their data while others were in it. */
  locked: boolean;
  members: MemberRow[];
  expenses: ExpenseRecord[];
  settlements: SettlementRow[];
  /** This user's member id. */
  me: string | null;
  isOwner: boolean;
  core: SplitGroup;
  balances: Record<string, number>;
}

const must = <T>(r: { data: T; error: unknown }): NonNullable<T> => {
  if (r.error) throw r.error;
  return r.data as NonNullable<T>;
};

export async function fetchSplitGroups(client: DftClient, userId: string): Promise<GroupRecord[]> {
  const [g, m, e, s, st] = await Promise.all([
    client.from('split_groups').select('*').order('created_at'),
    client.from('split_members').select('*').order('created_at'),
    client.from('split_expenses').select('*').order('spent_on'),
    client.from('split_expense_shares').select('*'),
    client.from('split_settlements').select('*').order('paid_on'),
  ]);
  const members = must(m) ?? [];
  const expenses = must(e) ?? [];
  const shares = must(s) ?? [];
  const settlements = must(st) ?? [];
  // Only groups this user is in (an admin's policy can see every group's name).
  const mine = (must(g) ?? []).filter(
    (row) =>
      row.created_by === userId ||
      members.some((x) => x.group_id === row.id && x.user_id === userId),
  );
  return mine.map((row) => {
    const ms = members.filter((x) => x.group_id === row.id);
    const es = expenses.filter((x) => x.group_id === row.id);
    const ss = settlements.filter((x) => x.group_id === row.id);
    const sh = shares.filter((x) => es.some((ex) => ex.id === x.expense_id));
    const core = splitGroupFromRows({ members: ms, expenses: es, shares: sh, settlements: ss });
    const meRow = ms.find((x) => x.user_id === userId);
    return {
      id: row.id,
      name: row.name,
      createdBy: row.created_by,
      isSample: row.is_sample,
      locked: row.locked_at != null,
      members: ms,
      expenses: es.map((ex) => {
        const own = sh.filter((x) => x.expense_id === ex.id);
        return {
          ...ex,
          shares: own,
          parts: Object.fromEntries(own.map((x) => [x.member_id, Number(x.value)])),
        };
      }),
      settlements: ss,
      me: meRow?.id ?? null,
      isOwner: meRow?.role === 'owner',
      core,
      balances: groupBalances(core),
    };
  });
}

/** A member is "used" once they appear in an expense or payment, and can't be removed. */
export const memberUsed = (g: GroupRecord, id: string) =>
  g.expenses.some((e) => e.paid_by === id || (e.parts[id] ?? 0) > 0) ||
  g.settlements.some((s) => s.from_member === id || s.to_member === id);

// ---------------------------------------------------------------- groups
export interface MemberDraft {
  id?: string;
  name: string;
  /** Email or Indian mobile, to invite. */
  invite: string;
}
export function parseInvite(
  v: string,
): { invite_email: string | null; invite_phone: string | null } | null {
  const s = v.trim();
  if (!s) return { invite_email: null, invite_phone: null };
  if (s.includes('@'))
    return isValidEmail(s.toLowerCase())
      ? { invite_email: s.toLowerCase(), invite_phone: null }
      : null;
  const p = normalizePhone(s);
  return isValidPhone(p) ? { invite_email: null, invite_phone: p } : null;
}

export type GroupError = 'err_group' | 'err_invite';
export function checkGroup(name: string, members: readonly MemberDraft[]): GroupError | null {
  if (!name.trim() || members.filter((m) => m.name.trim()).length < 1) return 'err_group';
  if (members.some((m) => m.name.trim() && parseInvite(m.invite) === null)) return 'err_invite';
  return null;
}

/** Create a group; the database adds the creator as owner. Others start as placeholders. */
export async function createGroup(
  client: DftClient,
  name: string,
  others: readonly MemberDraft[],
  isSample = false,
): Promise<string> {
  const g = must(
    await client
      .from('split_groups')
      .insert({ name: name.trim(), is_sample: isSample })
      .select('id')
      .single(),
  );
  const rows = others
    .filter((m) => m.name.trim())
    .map((m) => ({ group_id: g.id, display_name: m.name.trim(), ...parseInvite(m.invite)! }));
  if (rows.length) must(await client.from('split_members').insert(rows));
  return g.id;
}

export async function updateGroup(
  client: DftClient,
  g: GroupRecord,
  name: string,
  members: readonly MemberDraft[],
): Promise<void> {
  if (name.trim() !== g.name)
    must(await client.from('split_groups').update({ name: name.trim() }).eq('id', g.id));
  const keep = new Set(members.filter((m) => m.id).map((m) => m.id));
  for (const m of g.members)
    if (m.id !== g.me && !keep.has(m.id) && !memberUsed(g, m.id) && m.role !== 'owner')
      must(await client.from('split_members').delete().eq('id', m.id));
  for (const d of members) {
    if (!d.name.trim()) continue;
    const inv = parseInvite(d.invite)!;
    const cur = d.id ? g.members.find((m) => m.id === d.id) : undefined;
    if (!cur)
      must(
        await client
          .from('split_members')
          .insert({ group_id: g.id, display_name: d.name.trim(), ...inv }),
      );
    else if (
      !cur.user_id &&
      (cur.display_name !== d.name.trim() ||
        (cur.invite_email ?? cur.invite_phone ?? '') !==
          (inv.invite_email ?? inv.invite_phone ?? ''))
    )
      must(
        await client
          .from('split_members')
          .update({ display_name: d.name.trim(), ...inv })
          .eq('id', cur.id),
      );
  }
}

export async function deleteGroup(client: DftClient, id: string): Promise<void> {
  must(await client.from('split_groups').delete().eq('id', id));
}

// ---------------------------------------------------------------- expenses
export interface ExpenseDraft {
  title: string;
  amount: number;
  paidBy: string;
  date: string;
  category: SplitCategory;
  mode: SplitMode;
  parts: Record<string, number>;
}

export async function saveExpense(
  client: DftClient,
  groupId: string,
  memberIds: readonly string[],
  d: ExpenseDraft,
  id?: string,
): Promise<string> {
  const row = {
    group_id: groupId,
    title: d.title.trim(),
    amount: d.amount,
    paid_by: d.paidBy,
    spent_on: d.date,
    category: d.category,
    mode: d.mode,
  };
  let eid = id;
  if (eid) {
    must(await client.from('split_expenses').update(row).eq('id', eid));
    must(await client.from('split_expense_shares').delete().eq('expense_id', eid));
  } else eid = must(await client.from('split_expenses').insert(row).select('id').single()).id;
  const parts = Object.fromEntries(Object.entries(d.parts).filter(([, v]) => v > 0));
  const shares = expenseShares({ amount: d.amount, split: { mode: d.mode, parts } }, memberIds);
  const rows = shareRows(eid, parts, shares);
  if (rows.length) must(await client.from('split_expense_shares').insert(rows));
  return eid;
}

export async function deleteExpense(client: DftClient, id: string): Promise<void> {
  must(await client.from('split_expenses').delete().eq('id', id));
}

/** Undo a delete: re-insert the expense and its shares. */
export async function restoreExpense(client: DftClient, e: ExpenseRecord): Promise<void> {
  const { shares, parts: _p, ...row } = e;
  must(await client.from('split_expenses').insert(row));
  if (shares.length) must(await client.from('split_expense_shares').insert(shares));
}

// ---------------------------------------------------------------- settlements
export interface SettlementDraft {
  from: string;
  to: string;
  amount: number;
  date: string;
}
export async function saveSettlement(
  client: DftClient,
  groupId: string,
  d: SettlementDraft,
  id?: string,
): Promise<void> {
  const row = {
    group_id: groupId,
    from_member: d.from,
    to_member: d.to,
    amount: d.amount,
    paid_on: d.date,
  };
  if (id) must(await client.from('split_settlements').update(row).eq('id', id));
  else must(await client.from('split_settlements').insert(row));
}
export async function deleteSettlement(client: DftClient, id: string): Promise<void> {
  must(await client.from('split_settlements').delete().eq('id', id));
}
export async function restoreSettlement(client: DftClient, s: SettlementRow): Promise<void> {
  must(await client.from('split_settlements').insert(s));
}

/** "Track in Debts": money borrowed or lent, due in 30 days, the group name as its note (§7.13). */
export async function trackInDebts(
  client: DftClient,
  g: GroupRecord,
  t: { from: string; to: string; amount: number },
  otherName: string,
  today: Date,
): Promise<string> {
  const mine = t.from === g.me;
  const due = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 30);
  const row: Omit<TablesInsert<'debts'>, 'user_id'> = {
    type: mine ? 'borrowed' : 'lent',
    name: otherName,
    balance: t.amount,
    original_amount: t.amount,
    interest_rate: 0,
    due_date: toLocalISODate(due),
    notes: g.name,
    split_group_id: g.id,
  };
  return must(await client.from('debts').insert(row).select('id').single()).id;
}

// ---------------------------------------------------------------- sample groups (§7.15)
export async function loadSampleSplit(client: DftClient, today: Date): Promise<void> {
  const uid = (await client.auth.getUser()).data.user?.id;
  if (!uid) return;
  const y = today.getFullYear();
  const m = today.getMonth();
  const d = (k: number, dd: number) => toLocalISODate(dueOn(y, m - k, dd));
  const sets: {
    name: string;
    others: string[];
    exp: [string, number, number, [number, number], SplitCategory, SplitMode, number[]][];
    settle: [number, number, number, [number, number]][];
  }[] = [
    {
      name: 'Munnar trip',
      others: ['Rahul', 'Anu', 'Joseph'],
      exp: [
        ['Resort, 2 nights', 12000, 2, [1, 14], 'stay', 'equal', [1, 1, 1, 1]],
        ['Fuel and toll', 3200, 0, [1, 14], 'fuel', 'equal', [1, 1, 1, 1]],
        ['Dinner at Saravana Bhavan', 2400, 1, [1, 15], 'food', 'equal', [1, 1, 1, 0]],
        ['Jeep safari', 3000, 3, [1, 15], 'fun', 'shares', [1, 1, 1, 2]],
      ],
      settle: [[1, 2, 1000, [1, 20]]],
    },
    {
      name: 'Flat 4B, Kakkanad',
      others: ['Arjun', 'Nikhil'],
      exp: [
        [
          `${new Intl.DateTimeFormat('en-IN', { month: 'long' }).format(today)} rent`,
          27000,
          0,
          [0, 1],
          'rent',
          'equal',
          [1, 1, 1],
        ],
        ['KSEB electricity bill', 2850, 1, [0, 3], 'utilities', 'equal', [1, 1, 1]],
        ['Groceries, Lulu', 4200, 2, [0, 4], 'groceries', 'exact', [1500, 1200, 1500]],
        ['Wi-Fi', 999, 0, [0, 5], 'utilities', 'equal', [1, 1, 1]],
      ],
      settle: [],
    },
  ];
  for (const s of sets) {
    const gid = await createGroup(
      client,
      s.name,
      s.others.map((name) => ({ name, invite: '' })),
      true,
    );
    const ms = must(
      await client.from('split_members').select('*').eq('group_id', gid).order('created_at'),
    );
    const me = ms.find((x) => x.user_id === uid);
    const ids = [
      me?.id ?? '',
      ...s.others.map((n) => ms.find((x) => x.display_name === n)?.id ?? ''),
    ];
    for (const [title, amount, by, [k, dd], category, mode, w] of s.exp)
      await saveExpense(client, gid, ids, {
        title,
        amount,
        paidBy: ids[by]!,
        date: d(k, dd),
        category,
        mode,
        parts: Object.fromEntries(ids.map((id, i) => [id, w[i] ?? 0])),
      });
    for (const [f, to, amount, [k, dd]] of s.settle)
      await saveSettlement(client, gid, { from: ids[f]!, to: ids[to]!, amount, date: d(k, dd) });
  }
}
export async function clearSampleSplit(client: DftClient): Promise<void> {
  must(await client.from('split_groups').delete().eq('is_sample', true));
}
