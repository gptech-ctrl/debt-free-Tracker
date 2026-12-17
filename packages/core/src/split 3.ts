/** Shared expenses: shares, balances and simplify (§11.11, §11.12). */

export type SplitMode = 'equal' | 'shares' | 'percent' | 'exact';

export interface ExpenseSplit {
  mode: SplitMode;
  /** member id → weight (equal: >0 to include; shares: weight; percent: %; exact: amount). */
  parts: Record<string, number>;
}

export interface Expense {
  id: string;
  amount: number;
  paidBy: string;
  split: ExpenseSplit;
}

export interface Settlement {
  id: string;
  from: string;
  to: string;
  amount: number;
}

export interface SplitGroup {
  members: { id: string }[];
  expenses: Expense[];
  settlements: Settlement[];
}

const round2 = (v: number): number => Math.round(v * 100) / 100;

/** Each member's share of an expense. Members not in the group or with weight ≤ 0 are skipped. */
export function expenseShares(
  e: Pick<Expense, 'amount' | 'split'>,
  memberIds: readonly string[],
): Record<string, number> {
  const sp = e.split ?? { mode: 'equal', parts: {} };
  const ids = Object.keys(sp.parts).filter(
    (id) => memberIds.includes(id) && +(sp.parts[id] ?? 0) > 0,
  );
  const A = +e.amount || 0;
  const o: Record<string, number> = {};
  if (!ids.length) return o;
  if (sp.mode === 'exact') for (const id of ids) o[id] = +sp.parts[id]!;
  else if (sp.mode === 'percent') for (const id of ids) o[id] = (A * sp.parts[id]!) / 100;
  else {
    const weight = (id: string): number => (sp.mode === 'shares' ? +sp.parts[id]! : 1);
    const tot = ids.reduce((s, id) => s + weight(id), 0);
    let acc = 0;
    ids.forEach((id, i) => {
      const v = i === ids.length - 1 ? A - acc : round2((A * weight(id)) / tot);
      o[id] = v;
      acc += v;
    });
  }
  return o;
}

export type SplitValidation =
  { ok: true } | { ok: false; reason: 'no_members' | 'percent_total' | 'exact_total' };

/** Percent must total 100; exact must total the amount within ₹0.5. */
export function validateSplit(
  e: Pick<Expense, 'amount' | 'split'>,
  memberIds: readonly string[],
): SplitValidation {
  const ids = Object.keys(e.split.parts).filter(
    (id) => memberIds.includes(id) && +(e.split.parts[id] ?? 0) > 0,
  );
  if (!ids.length) return { ok: false, reason: 'no_members' };
  const sum = ids.reduce((s, id) => s + +e.split.parts[id]!, 0);
  if (e.split.mode === 'percent' && Math.abs(sum - 100) > 0.01)
    return { ok: false, reason: 'percent_total' };
  if (e.split.mode === 'exact' && Math.abs(sum - (+e.amount || 0)) > 0.5)
    return { ok: false, reason: 'exact_total' };
  return { ok: true };
}

/** Balance per member = Σ paid − Σ shares + Σ sent − Σ received, to 2 decimals. */
export function groupBalances(g: SplitGroup): Record<string, number> {
  const ids = g.members.map((m) => m.id);
  const b: Record<string, number> = {};
  for (const id of ids) b[id] = 0;
  for (const e of g.expenses) {
    b[e.paidBy] = (b[e.paidBy] ?? 0) + (+e.amount || 0);
    const s = expenseShares(e, ids);
    for (const id in s) b[id] = (b[id] ?? 0) - s[id]!;
  }
  for (const s of g.settlements) {
    b[s.from] = (b[s.from] ?? 0) + (+s.amount || 0);
    b[s.to] = (b[s.to] ?? 0) - (+s.amount || 0);
  }
  for (const id in b) b[id] = round2(b[id]!);
  return b;
}

export interface Transfer {
  from: string;
  to: string;
  amount: number;
}

/** Fewest payments (greedy): largest debtor pays largest creditor, rounded to rupees. */
export function simplifyDebts(balances: Record<string, number>): Transfer[] {
  const cr: [string, number][] = [];
  const dr: [string, number][] = [];
  for (const id in balances) {
    const v = balances[id]!;
    if (v > 0.5) cr.push([id, v]);
    else if (v < -0.5) dr.push([id, -v]);
  }
  cr.sort((a, c) => c[1] - a[1]);
  dr.sort((a, c) => c[1] - a[1]);
  const out: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < dr.length && j < cr.length) {
    const d = dr[i]!;
    const c = cr[j]!;
    const v = Math.min(d[1], c[1]);
    out.push({ from: d[0], to: c[0], amount: Math.round(v) });
    d[1] -= v;
    c[1] -= v;
    if (d[1] < 0.5) i++;
    if (c[1] < 0.5) j++;
  }
  return out;
}
