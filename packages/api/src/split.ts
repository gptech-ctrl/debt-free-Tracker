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
import { withStatus, type DftClient } from './client';
import type { Tables, TablesInsert } from './database.types';
import { shareRows, splitGroupFromRows } from './mappers';
import { casUpdate, insertShared } from './cas';

export type GroupRow = Tables<'split_groups'>;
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
  /** As stored; its `updated_at` is the version an edit starts from. */
  row: GroupRow;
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

const must = <T>(r: { data: T; error: unknown; status?: number }): NonNullable<T> => {
  if (r.error) throw withStatus(r);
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
  return splitGroupsFromRows(
    {
      groups: must(g) ?? [],
      members: must(m) ?? [],
      expenses: must(e) ?? [],
      shares: must(s) ?? [],
      settlements: must(st) ?? [],
    },
    userId,
  );
}

export interface SplitTableRows {
  groups: GroupRow[];
  members: MemberRow[];
  expenses: ExpenseRow[];
  shares: ShareRow[];
  settlements: SettlementRow[];
}

/** The groups user `userId` is in, each with its members, expenses, payments and balances. */
export function splitGroupsFromRows(r: SplitTableRows, userId: string): GroupRecord[] {
  const { members, expenses, shares, settlements } = r;
  // Only groups this user is in (an admin's policy can see every group's name).
  const mine = r.groups.filter(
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
      row,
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

/** What a shared save answers: the row's id and its new version (`updated_at`). */
export interface Saved {
  id: string;
  updated_at: string;
}

/** The members a group form sends, as they are stored. */
export const groupMemberRows = (members: readonly (MemberDraft & { id: string })[]) =>
  members
    .filter((m) => m.name.trim())
    .map((m) => ({ id: m.id, display_name: m.name.trim(), ...parseInvite(m.invite)! }));

/**
 * Create or edit a group and its members in one step. Every member carries the id the phone
 * made for it; `ownerMember` is the id for the creator's own member row (a new group). Members
 * are removed only when listed in `removed`. `base` is the group's `updated_at` when the form
 * opened (null: a new group, or "Keep mine").
 */
export async function saveGroup(
  client: DftClient,
  g: {
    id: string;
    name: string;
    ownerMember: string;
    members: readonly (MemberDraft & { id: string })[];
    removed?: readonly string[];
    base: string | null;
  },
): Promise<Saved> {
  const r = await client.rpc('split_save_group', {
    p_id: g.id,
    p_name: g.name.trim(),
    p_owner_member: g.ownerMember,
    p_members: groupMemberRows(g.members),
    p_base: g.base as string,
    p_removed: [...(g.removed ?? [])],
  });
  return must(r) as unknown as Saved;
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
  /** What Others was for; left out: the saved one stays. */
  note?: string | null;
}

/** The expense row as it is stored, for the save and for telling our own landed send apart. */
export const expenseRow = (d: ExpenseDraft) => ({
  title: d.title.trim(),
  amount: d.amount,
  paid_by: d.paidBy,
  spent_on: d.date,
  category: d.category,
  mode: d.mode,
  ...(d.note === undefined ? {} : { note: d.note?.trim() || null }),
});

/** Each member's share of an expense, as it is stored. */
export function expenseShareRows(x: {
  id: string;
  memberIds: readonly string[];
  draft: ExpenseDraft;
}) {
  const d = x.draft;
  const parts = Object.fromEntries(Object.entries(d.parts).filter(([, v]) => v > 0));
  const shares = expenseShares({ amount: d.amount, split: { mode: d.mode, parts } }, x.memberIds);
  return shareRows(x.id, parts, shares).map(({ member_id, value, share_amount }) => ({
    member_id,
    value,
    share_amount,
  }));
}

/** Save an expense and all its shares in one step (`base` null: new, or "Keep mine"). */
export async function saveExpense(
  client: DftClient,
  x: {
    id: string;
    groupId: string;
    memberIds: readonly string[];
    draft: ExpenseDraft;
    base: string | null;
  },
): Promise<Saved> {
  const r = await client.rpc('split_save_expense', {
    p_id: x.id,
    p_group: x.groupId,
    p_expense: expenseRow(x.draft),
    p_shares: expenseShareRows(x),
    p_base: x.base as string,
  });
  return must(r) as unknown as Saved;
}

// ---------------------------------------------------------------- settlements
export interface SettlementDraft {
  from: string;
  to: string;
  amount: number;
  date: string;
}
/** A new payment (`isNew`) or an edit of `id`, checked against `base`; answers the new version. */
export async function saveSettlement(
  client: DftClient,
  groupId: string,
  d: SettlementDraft,
  id: string,
  isNew: boolean,
  base: string | null = null,
): Promise<string> {
  const row = {
    group_id: groupId,
    from_member: d.from,
    to_member: d.to,
    amount: d.amount,
    paid_on: d.date,
  };
  return isNew
    ? insertShared(client, 'split_settlements', { ...row, id })
    : casUpdate(client, 'split_settlements', id, base, row, { table: 'split_groups', id: groupId });
}

/** "Track in Debts": money borrowed or lent, due in 30 days, the group name as its note (§7.13). */
export function trackedDebt(
  g: GroupRecord,
  t: { from: string; to: string; amount: number },
  otherName: string,
  today: Date,
): Omit<TablesInsert<'debts'>, 'user_id'> {
  const mine = t.from === g.me;
  const due = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 30);
  return {
    type: mine ? 'borrowed' : 'lent',
    name: otherName,
    balance: t.amount,
    original_amount: t.amount,
    interest_rate: 0,
    due_date: toLocalISODate(due),
    notes: g.name,
    split_group_id: g.id,
  };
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
    const gid = must(
      await client
        .from('split_groups')
        .insert({ name: s.name, is_sample: true })
        .select('id')
        .single(),
    ).id;
    must(
      await client
        .from('split_members')
        .insert(s.others.map((name) => ({ group_id: gid, display_name: name }))),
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
      await saveExpense(client, {
        id: crypto.randomUUID(),
        groupId: gid,
        memberIds: ids,
        draft: {
          title,
          amount,
          paidBy: ids[by]!,
          date: d(k, dd),
          category,
          mode,
          parts: Object.fromEntries(ids.map((id, i) => [id, w[i] ?? 0])),
        },
        base: null,
      });
    for (const [f, to, amount, [k, dd]] of s.settle)
      await saveSettlement(
        client,
        gid,
        { from: ids[f]!, to: ids[to]!, amount, date: d(k, dd) },
        crypto.randomUUID(),
        true,
      );
  }
}
export async function clearSampleSplit(client: DftClient): Promise<void> {
  must(await client.from('split_groups').delete().eq('is_sample', true));
}
