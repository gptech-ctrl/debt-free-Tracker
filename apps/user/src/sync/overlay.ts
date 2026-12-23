import { createContext, useContext, useMemo } from 'react';
import type { OpKind } from '@dft/api';
import type { Op } from './store';

/** A group of screens' data, named like its query key (`[family, uid]`). */
export type Family =
  | 'spends'
  | 'tabs'
  | 'events'
  | 'debts'
  | 'plan'
  | 'investments'
  | 'goals'
  | 'savings-settings'
  | 'split'
  | 'business'
  | 'incomes'
  | 'bills'
  | 'notifications'
  | 'reminders'
  | 'habits'
  | 'profile';

const spend: Family[] = ['spends', 'tabs', 'events'];
const debt: Family[] = ['debts', 'plan'];
const biz: Family[] = ['business'];

/** The data each kind of change touches: shown over it while waiting, refetched once it lands. */
export const FAMILIES: Record<OpKind, Family[]> = {
  'spend.add': spend,
  'spend.update': spend,
  'spend.delete': spend,
  'spend.undoDelete': spend,
  'tab.save': ['tabs', 'spends'],
  'tab.setClosed': ['tabs'],
  'tab.delete': ['tabs', 'spends', 'bills'],
  'tabPayment.add': ['tabs'],
  'tabPayment.update': ['tabs'],
  'tabPayment.delete': ['tabs'],
  'event.save': ['events'],
  'event.setClosed': ['events'],
  'event.delete': ['events', 'spends', 'bills'],
  'debt.add': debt,
  'debt.update': debt,
  'debt.setClosed': debt,
  'debt.delete': debt,
  'debt.undoDelete': debt,
  'debtPayment.record': debt,
  'debtPayment.update': debt,
  'debtPayment.delete': debt,
  'plan.save': ['plan'],
  'cardBill.save': ['debts'],
  'investment.add': ['investments'],
  'investment.update': ['investments'],
  'investment.delete': ['investments'],
  'investment.undoDelete': ['investments'],
  'investment.setStopped': ['investments'],
  'investmentPayment.mark': ['investments'],
  'investmentPayment.update': ['investments'],
  'investmentPayment.unmark': ['investments'],
  'goal.add': ['goals'],
  'goal.update': ['goals'],
  'goal.delete': ['goals'],
  'goal.undoDelete': ['goals'],
  'savingsSettings.save': ['savings-settings'],
  'budget.save': ['savings-settings'],
  'split.group.save': ['split'],
  'split.group.delete': ['split'],
  'split.expense.save': ['split'],
  'split.expense.delete': ['split'],
  'split.settlement.save': ['split'],
  'split.settlement.delete': ['split'],
  'biz.project.save': biz,
  'biz.project.status': biz,
  'biz.project.delete': biz,
  'biz.project.copy': biz,
  'biz.business.save': biz,
  'biz.product.save': biz,
  'biz.product.delete': biz,
  'biz.expense.save': biz,
  'biz.expense.delete': biz,
  'biz.billPayment.add': biz,
  'biz.billPayment.update': biz,
  'biz.billPayment.delete': biz,
  'biz.order.save': biz,
  'biz.order.status': biz,
  'biz.order.delete': biz,
  'biz.payment.save': biz,
  'biz.payment.delete': biz,
  'biz.payout.save': biz,
  'biz.payout.delete': biz,
  'biz.invoice.save': biz,
  'biz.invoice.delete': biz,
  'biz.receipt.upload': biz,
  'biz.receipt.remove': biz,
  'biz.income.save': ['incomes'],
  'biz.income.remove': ['incomes'],
  'bill.add': ['bills'],
  'bill.edit': ['bills'],
  'bill.delete': ['bills'],
  'bill.pay': ['bills', 'spends', 'business', 'tabs', 'events'],
  'bill.unpay': ['bills', 'spends', 'business', 'tabs', 'events'],
  'prefs.save': ['profile'],
  'habits.save': ['habits'],
  'reminders.save': ['reminders'],
  'profile.update': ['profile'],
  'avatar.upload': ['profile'],
  'avatar.remove': ['profile'],
  'install.seen': ['profile'],
  'notifications.markRead': ['notifications'],
  'notifications.delete': ['notifications'],
};

export const familiesOf = (kind: string): Family[] => FAMILIES[kind as OpKind] ?? [];

type Reducer = (data: never, op: Op) => unknown;
const reducers = new Map<Family, Reducer>();

/** How a waiting change of family `f` shows on its data. Must be idempotent. */
export function registerOverlay<T>(f: Family, r: (data: T, op: Op) => T) {
  reducers.set(f, r as Reducer);
}

/** The signed-in user's waiting changes, oldest first (set by the sync provider). */
export const OpsContext = createContext<Op[]>([]);

/** `data` with this user's waiting changes applied over it, in order. The cache is never changed. */
export function useOverlaid<T>(f: Family, data: T | undefined): T | undefined {
  const ops = useContext(OpsContext);
  return useMemo(() => {
    const r = reducers.get(f) as ((d: T, op: Op) => T) | undefined;
    if (data === undefined || !r) return data;
    return ops.reduce<T>((d, op) => (familiesOf(op.kind).includes(f) ? r(d, op) : d), data);
  }, [f, data, ops]);
}
