/** Account balances: opening balance plus every movement the server or a waiting change names. */
export const PERSONAL_KINDS = ['savings', 'cash', 'upi'] as const;
export const BUSINESS_KINDS = ['current', 'biz_cash', 'partner'] as const;
export type AccountKind = (typeof PERSONAL_KINDS)[number] | (typeof BUSINESS_KINDS)[number];

export const isBusinessKind = (k: string) => (BUSINESS_KINDS as readonly string[]).includes(k);

export function balances(
  accounts: readonly { id: string; opening: number; opened_on: string }[],
  movements: readonly { account_id: string; amount: number; moved_on: string }[],
): Record<string, number> {
  const paise = (n: number) => Math.round(Number(n) * 100);
  const sum = new Map(accounts.map((a) => [a.id, paise(a.opening)]));
  const from = new Map(accounts.map((a) => [a.id, a.opened_on]));
  for (const m of movements) {
    const at = sum.get(m.account_id);
    if (at !== undefined && m.moved_on >= from.get(m.account_id)!)
      sum.set(m.account_id, at + paise(m.amount));
  }
  return Object.fromEntries([...sum].map(([id, p]) => [id, p / 100]));
}
