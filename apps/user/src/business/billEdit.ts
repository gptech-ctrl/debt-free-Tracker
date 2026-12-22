import type { Key } from '@dft/i18n';

export type BillPick = 'full' | 'part' | 'none';

export interface BillEditPlan {
  /** Why the save can't go: shown on `field` ('paid' = the Paid? chips). */
  error?: { field: 'paid' | 'part' | 'amount'; key: Key; x?: number; n?: number };
  /** The one payment to save with the bill: `id` = an existing payment of it, else a new one. */
  pay: { id?: string; amount: number } | null;
}

const paise = (x: number) => Math.round(x * 100);

/**
 * What saving a bill's Edit form does with its payments (spec "Business bill Edit"). `e` is the
 * bill as it is (`paid` = sum of `pays`), `pick` the Paid? chip, `A` the bill amount typed and
 * `P` the amount paid typed (Part paid). One payment at most changes, so one server call does it.
 */
export function billEditPlan(
  e: { amount: number; paid: number; pays: { id: string; amount: number }[] },
  pick: BillPick,
  A: number,
  P: number,
): BillEditPlan {
  const n = e.pays.length;
  const paid = paise(e.paid);
  const refuse = (field: 'paid' | 'part' | 'amount', key: Key, x?: number): BillEditPlan => ({
    error: x === undefined ? { field, key } : { field, key, x },
    pay: null,
  });
  // With several payments none of them moves with the bill, so it can't go below them.
  if (n >= 2 && paise(A) < paid) return refuse('amount', 'bl_below_paid_x', e.paid);
  if (pick === 'none') return n === 0 ? { pay: null } : refuse('paid', 'bl_err_none_paid', e.paid);
  const one = n === 1 ? { id: e.pays[0]!.id } : {};
  if (pick === 'part') {
    if (n >= 2) return paid < paise(A) ? { pay: null } : refuse('paid', 'bl_err_part_full', e.paid);
    if (!(P > 0)) return refuse('part', 'bz_err_amount');
    if (paise(P) >= paise(A)) return refuse('part', 'bl_err_part');
    return { pay: { ...one, amount: P } };
  }
  if (n <= 1) return { pay: { ...one, amount: A } };
  // Several payments: the rest is saved as one new payment (Q3); none if nothing is left.
  const rest = paise(A) - paid;
  return { pay: rest > 0 ? { amount: rest / 100 } : null };
}
