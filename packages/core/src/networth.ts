/** Net worth (§11.13): what I have less what I owe, line by line. */
import { isBusinessKind, type AccountKind } from './accounts.ts';
import { type Debt, lentDebts, owedDebts } from './debts.ts';
import { type Goal, goalSchedule } from './goals.ts';
import { type Investment, investmentTotals } from './investments.ts';

export const ASSET_CATEGORIES = [
  'mutual_funds',
  'fd_rd',
  'ppf_epf',
  'gold',
  'stocks_ulip',
  'real_estate',
  'other',
] as const;
export type AssetCategory = (typeof ASSET_CATEGORIES)[number];

/** `key`: accounts, investments, goals, asset:<category>, resale, lent, debt:<type> or tabs. */
export interface NetLine {
  key: string;
  amount: number;
}
export interface NetWorth {
  totalOwed: number;
  toCollect: number;
  /** Accounts, investments, assets and vehicles: everything saved or owned. */
  savedInvested: number;
  /** Money due on open shop tabs (a liability). */
  tabsDue: number;
  assets: NetLine[];
  liabilities: NetLine[];
  totalAssets: number;
  totalLiabilities: number;
  netWorth: number;
}

const paise = (n: number) => Math.round((Number(n) || 0) * 100);

export function netWorth(
  input: {
    debts: readonly Debt[];
    investments: readonly Investment[];
    goals: readonly Goal[];
    assets?: readonly { category: AssetCategory; current_value: number }[];
    accounts?: readonly { kind: AccountKind; balance: number }[];
    tabsDue?: number;
    resale?: number;
    includeBusiness?: boolean;
  },
  today: Date,
): NetWorth {
  const accounts = (input.accounts ?? []).filter(
    (a) => input.includeBusiness || !isBusinessKind(a.kind),
  );
  const sum = (list: readonly number[]) => list.reduce((s, x) => s + paise(x), 0) / 100;
  const line = (key: string, amount: number): NetLine[] => (amount ? [{ key, amount }] : []);
  const assets = [
    ...line('accounts', sum(accounts.map((a) => a.balance))),
    ...line('investments', investmentTotals(input.investments, today).value),
    // Money put aside for goals sits in the accounts, so it is counted once.
    ...line(
      'goals',
      accounts.length ? 0 : sum(input.goals.map((g) => goalSchedule(g, today).savedNow)),
    ),
    ...ASSET_CATEGORIES.flatMap((c) =>
      line(
        `asset:${c}`,
        sum((input.assets ?? []).filter((a) => a.category === c).map((a) => a.current_value)),
      ),
    ),
    ...line('resale', input.resale ?? 0),
  ];
  const owned = sum(assets.map((x) => x.amount));
  const lent = sum(lentDebts(input.debts).map((d) => d.balance));
  assets.push(...line('lent', lent));
  const byType = new Map<string, number>();
  for (const d of owedDebts(input.debts))
    byType.set(d.type, (byType.get(d.type) ?? 0) + paise(d.balance));
  const tabsDue = input.tabsDue ?? 0;
  const liabilities = [
    ...[...byType].flatMap(([type, p]) => line(`debt:${type}`, p / 100)),
    ...line('tabs', tabsDue),
  ];
  const totalAssets = sum(assets.map((x) => x.amount));
  const totalLiabilities = sum(liabilities.map((x) => x.amount));
  return {
    totalOwed: sum(owedDebts(input.debts).map((d) => d.balance)),
    toCollect: lent,
    savedInvested: owned,
    tabsDue,
    assets,
    liabilities,
    totalAssets,
    totalLiabilities,
    netWorth: (paise(totalAssets) - paise(totalLiabilities)) / 100,
  };
}
