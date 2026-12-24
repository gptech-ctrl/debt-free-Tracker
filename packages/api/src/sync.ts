/**
 * Offline sync (spec 2026-12-24): every queued change is an op of one kind, sent here. Each
 * payload carries every id it writes, so a repeat send never makes anything twice.
 */
import {
  deleteAsset,
  saveAsset,
  type AssetDraft,
  addIncome,
  deleteIncome,
  deleteMoneyAccount,
  deleteMove,
  saveAccount,
  saveMove,
  setLink,
  type AccountDraft,
  type LinkSource,
  type MoneyIn,
  type MoveDraft,
} from './accounts';
import {
  addReading,
  deleteRenewal,
  deleteVehicle,
  saveRenewal,
  saveVehicle,
  setDebtVehicle,
  setVehicleLink,
  type RenewalDraft,
  type Tagged,
  type VehicleDraft,
} from './garage';
import type { BillKind, Spend } from '@dft/core';
import { profileRow, savePrefs, type ProfileInput } from './account';
import {
  casDelete,
  casUpdate,
  echoVersion,
  insertShared,
  sameKids,
  SyncConflict,
  type Parent,
  type SyncReason,
} from './cas';
import { errorKind, isNetworkError, withStatus, type DftClient } from './client';
import {
  deleteDebt,
  deletePayment,
  insertDebt,
  recordPayment,
  saveCardBill,
  savePlanSettings,
  setClosed,
  undoDelete,
  updateDebt,
  updateDebtPayment,
  type DebtPaymentRow,
  type DebtRow,
  type PlanSettings,
} from './debts';
import {
  billRow,
  businessKey,
  orderLineRows,
  projectPartnerRows,
  copyProject,
  deleteBillPayment,
  deleteBizExpense,
  deleteBizPayment,
  deleteInvoice,
  deleteOrder,
  deleteCapital,
  deletePayout,
  deleteProduct,
  deleteProject,
  orderRow,
  payBill,
  removeIncome,
  removeReceipt,
  saveBizExpense,
  saveBizPayment,
  saveBusiness,
  saveInvoice,
  saveOrder,
  saveCapital,
  savePayout,
  setProjectGst,
  type CapitalDraft,
  saveProduct,
  saveProfitIncome,
  saveProject,
  setOrderStatus,
  setProjectStatus,
  updateBillPayment,
  uploadReceipt,
  type BillPayDraft,
  type BizExpenseDraft,
  type BizPaymentDraft,
  type BusinessDetails,
  type OrderDraft,
  type PayoutDraft,
  type ProductDraft,
  type ProjectDraft,
  type SaveInvoiceArgs,
} from './business';
import type { TablesInsert } from './database.types';
import { saveEvent, deleteEvent, setEventClosed, type EventDraft } from './events';
import { deleteNotification, markRead } from './notifications';
import type { BillFields } from './recurring';
import { saveReminderSettings } from './reminders';
import {
  deleteGoal,
  deleteInvestment,
  insertGoal,
  insertInvestment,
  budgetFields,
  markInvestmentPaid,
  patchBudget,
  saveSavingsSettings,
  setInvestmentStopped,
  unmarkInvestmentPaid,
  updateGoal,
  updateInvestment,
  updateInvestmentPayment,
  type GoalRow,
  type InvestmentPaymentRow,
  type InvestmentRow,
} from './savings';
import type { ReminderSettings } from './settings';
import {
  deleteSpend,
  insertSpend,
  saveHabits,
  undoDeleteSpend,
  updateSpend,
  type Habits,
  type SpendInput,
} from './spending';
import {
  expenseRow,
  expenseShareRows,
  groupMemberRows,
  saveExpense,
  saveGroup,
  saveSettlement,
  type ExpenseDraft,
  type MemberDraft,
  type Saved,
  type SettlementDraft,
} from './split';
import {
  addTabPayment,
  deleteTab,
  deleteTabPayment,
  saveTab,
  setTabClosed,
  updateTabPayment,
} from './tabs';
import type { TabDraft, TabPaymentDraft } from './tabs';

type Id = string;
type New = { id: Id; isNew: boolean };
type InProject = { id: Id; projectId: Id };

/** Mark a bill as paid: `entry` is the id of the spend (or the project's expense) it makes. */
type BillPay = {
  id: Id;
  /** The bill's `paid_count` on this phone: moved on the server, it was paid already. */
  paidCount: number;
  entry: Id;
  amount: number;
  paidOn: string;
  /** The bill's, to show the entry while it waits. */
  kind: BillKind;
  name: string;
  /** The bill's links, for what the phone shows until the server answers. */
  eventId?: string | null;
  tabId?: string | null;
} & (
  | { projectId: null }
  /** The partner who paid, and the id of the expense's payment. */
  | { projectId: Id; paidBy: Id; payId: Id }
);

/** What each kind of queued change carries. */
export interface OpPayloads {
  'income.add': { income: MoneyIn; accountId: Id | null };
  'income.delete': { id: Id };
  'account.save': { id: Id; draft: AccountDraft };
  'account.delete': { id: Id };
  'move.save': { id: Id; draft: MoveDraft };
  'move.delete': { id: Id };
  'asset.save': { id: Id; draft: AssetDraft };
  'asset.delete': { id: Id };
  'vehicle.save': { id: Id; draft: VehicleDraft };
  'vehicle.delete': { id: Id };
  'renewal.save': { id: Id; draft: RenewalDraft };
  'renewal.delete': { id: Id };
  'odometer.add': { id: Id; vehicleId: Id; km: number; readOn: string };
  'vehicleLink.set': Omit<Tagged, 'vehicle_id'> & { vehicle_id: Id | null };
  'vehicleLoan.set': { debtId: Id; vehicleId: Id | null };
  'link.set': { source: LinkSource; sourceId: Id; accountId: Id | null };
  'spend.add': { spend: SpendInput & { id: Id } };
  'spend.update': { id: Id; spend: SpendInput };
  'spend.delete': { id: Id };
  'spend.undoDelete': { spend: Spend };
  'tab.save': New & { draft: TabDraft };
  'tab.setClosed': { id: Id; closed: boolean };
  'tab.delete': { id: Id };
  'tabPayment.add': { id: Id; draft: TabPaymentDraft };
  'tabPayment.update': { id: Id; draft: Omit<TabPaymentDraft, 'tabId'> };
  'tabPayment.delete': { id: Id };
  'event.save': New & { draft: EventDraft };
  'event.setClosed': { id: Id; closed: boolean };
  'event.delete': { id: Id };
  'debt.add': { id: Id; row: Omit<TablesInsert<'debts'>, 'user_id'>; originalAmount?: number };
  'debt.update': { id: Id; patch: Partial<DebtRow> };
  'debt.setClosed': { id: Id; closed: boolean };
  'debt.delete': { id: Id };
  'debt.undoDelete': { id: Id; row: DebtRow; payments: DebtPaymentRow[] };
  'debtPayment.record': { id: Id; debtId: Id; amount: number; date: string };
  'debtPayment.update': { id: Id; amount: number; date: string };
  'debtPayment.delete': { id: Id };
  'plan.save': { userId: Id; settings: PlanSettings };
  'cardBill.save': {
    id: Id;
    bill: { balance: number; minDue: number | null; statementOn: string };
  };
  'investment.add': { id: Id; row: Parameters<typeof insertInvestment>[2] };
  'investment.update': { id: Id; patch: Partial<InvestmentRow> };
  'investment.delete': { id: Id };
  'investment.undoDelete': { id: Id; row: InvestmentRow; payments: InvestmentPaymentRow[] };
  'investment.setStopped': { id: Id; stopped: boolean; today: string };
  'investmentPayment.mark': {
    id: Id;
    investmentId: Id;
    dueDate: string;
    amount: number;
    paidOn: string;
  };
  'investmentPayment.update': { id: Id; amount: number; paidOn: string };
  'investmentPayment.unmark': { id: Id };
  'goal.add': { id: Id; row: Parameters<typeof insertGoal>[2] };
  'goal.update': { id: Id; patch: Partial<GoalRow> };
  'goal.delete': { id: Id };
  'goal.undoDelete': { id: Id; row: GoalRow };
  'savingsSettings.save': { userId: Id; patch: Parameters<typeof saveSavingsSettings>[2] };
  'budget.save': { userId: Id } & Parameters<typeof patchBudget>[2];
  'split.group.save': {
    id: Id;
    name: string;
    ownerMember: Id;
    members: (MemberDraft & { id: Id })[];
    removed: Id[];
  };
  'split.group.delete': { id: Id };
  'split.expense.save': { id: Id; groupId: Id; memberIds: Id[]; draft: ExpenseDraft };
  'split.expense.delete': { id: Id; groupId: Id };
  'split.settlement.save': New & { groupId: Id; draft: SettlementDraft };
  'split.settlement.delete': { id: Id; groupId: Id };
  'biz.project.save': { id: Id; ownerPartner: Id; draft: ProjectDraft };
  'biz.project.status': { id: Id; status: 'active' | 'closed' };
  'biz.project.delete': { id: Id; receipts: string[] };
  'biz.project.copy': { fromId: Id; id: Id; name: string; ownerPartner: Id };
  'biz.business.save': { projectId: Id; details: BusinessDetails };
  'biz.product.save': New & { projectId: Id; draft: ProductDraft; sort?: number };
  'biz.product.delete': InProject;
  /** `payBase`: the version of the bill's own payment (`draft.pay.id`) the edit started from. */
  'biz.expense.save': New & { projectId: Id; draft: BizExpenseDraft; payBase?: string | null };
  'biz.expense.delete': InProject & { receipt: string | null };
  'biz.billPayment.add': InProject & { expenseId: Id; draft: BillPayDraft };
  'biz.billPayment.update': InProject & { draft: BillPayDraft };
  'biz.billPayment.delete': InProject;
  'biz.order.save': New & { projectId: Id; draft: OrderDraft };
  'biz.order.status': InProject & { status: OrderDraft['status'] };
  'biz.order.delete': InProject;
  'biz.payment.save': New & { projectId: Id; draft: BizPaymentDraft };
  'biz.payment.delete': InProject;
  'biz.payout.save': New & { projectId: Id; draft: PayoutDraft };
  'biz.payout.delete': InProject;
  'biz.capital.save': New & { projectId: Id; draft: CapitalDraft };
  'biz.capital.delete': InProject;
  'biz.project.gst': { id: Id; on: boolean };
  'biz.invoice.save': SaveInvoiceArgs;
  'biz.invoice.delete': InProject;
  'biz.income.save': New & { projectId: Id; amount: number; source: string; receivedOn: string };
  'biz.income.remove': { id: Id };
  'biz.receipt.upload': { projectId: Id; path: string };
  'biz.receipt.remove': { projectId: Id; path: string };
  'bill.add': { bill: BillFields & { id: Id; project_id: Id | null } };
  'bill.edit': { id: Id; projectId: Id | null; patch: BillFields };
  'bill.delete': { id: Id; projectId: Id | null };
  'bill.pay': BillPay;
  /** The pay's own `id`, `projectId`, `paidCount` and `entry`; `amount`: the bill's before it. */
  'bill.unpay': Pick<BillPay, 'id' | 'projectId' | 'paidCount' | 'entry' | 'amount'>;
  'prefs.save': { userId: Id; prefs: { lang?: 'en' | 'ml'; currency?: string } };
  'habits.save': { userId: Id; habits: Habits };
  'reminders.save': { userId: Id; settings: ReminderSettings };
  'profile.update': { userId: Id; currentEmail: string; profile: ProfileInput };
  'avatar.upload': { userId: Id };
  'avatar.remove': { userId: Id };
  'install.seen': { userId: Id };
  'notifications.markRead': { ids: number[] | 'all' };
  'notifications.delete': { id: number };
}
export type OpKind = keyof OpPayloads;

/** What a landed op answers: the new version (`updated_at`) of each shared row it wrote. */
export type SendResult = { versions?: Record<string, string> };

/** Kinds that write rows other people share: their clashes go to the "Couldn't sync" list. */
export const SHARED_KINDS: ReadonlySet<OpKind> = new Set<OpKind>([
  'split.group.save',
  'split.group.delete',
  'split.expense.save',
  'split.expense.delete',
  'split.settlement.save',
  'split.settlement.delete',
  'biz.project.save',
  'biz.project.status',
  'biz.project.delete',
  'biz.project.copy',
  'biz.business.save',
  'biz.product.save',
  'biz.product.delete',
  'biz.expense.save',
  'biz.expense.delete',
  'biz.billPayment.add',
  'biz.billPayment.update',
  'biz.billPayment.delete',
  'biz.order.save',
  'biz.order.status',
  'biz.order.delete',
  'biz.payment.save',
  'biz.payment.delete',
  'biz.payout.save',
  'biz.payout.delete',
  'biz.capital.save',
  'biz.capital.delete',
  'biz.project.gst',
  'biz.invoice.save',
  'biz.invoice.delete',
  'biz.receipt.upload',
  'biz.receipt.remove',
  'bill.add',
  'bill.edit',
  'bill.delete',
  'bill.pay',
  'bill.unpay',
]);

/** Database errors that pass with time: serialization, deadlock, connection, load, timeout. */
const TRANSIENT = /^(08|40|53|57|PGRST00)/;

/** Send again later, renew the session, or why it can't land. */
export function classifySyncError(e: unknown, shared: boolean): 'retry' | 'session' | SyncReason {
  if (e instanceof SyncConflict) return e.reason;
  const x = (e ?? {}) as { code?: string; hint?: string; status?: number };
  if (isNetworkError(e) || (x.status ?? 0) >= 500 || TRANSIENT.test(x.code ?? '')) return 'retry';
  if (errorKind(e) === 'session' || x.code === '28000') return 'session';
  if (x.code === 'PT409') return x.hint === 'deleted' ? 'deleted' : 'changed';
  if (x.hint === 'project_closed') return 'closed';
  if (x.hint === 'group_locked' || x.hint === 'project_locked') return 'locked';
  // Still in the group, just not its owner.
  if (x.hint === 'owner_only') return 'refused';
  if (x.code === '42501') return shared ? 'removed' : 'refused';
  return 'refused';
}

const HINT_KEYS: Record<string, string> = {
  tab_limit: 'tab_limit',
  tab_closed: 'tab_closed_err',
  event_limit: 'evn_err_limit',
  event_closed: 'evn_err_closed',
  bill_limit: 'rb_err_limit',
  group_locked: 'split_locked',
  owner_only: 'bz_owner_only',
  project_closed: 'bz_closed_banner',
  project_locked: 'bz_locked_banner',
  number_taken: 'bz_number_taken',
  overpaid: 'bl_overpaid',
  below_paid: 'bl_below_paid',
  phone_taken: 'err_taken_mobile',
};
/** The message key the screens already show for this refusal. */
export function syncErrorKey(e: unknown): string {
  const x = (e ?? {}) as { code?: string; hint?: string };
  if (x.code === 'online_only') return 'sync_needs_net';
  // Postgres names the unique constraint, with no hint, for a mobile already in use.
  if (x.code === '23505' && /phone/.test(String((e as { message?: string }).message)))
    return 'err_taken_mobile';
  const byHint = x.hint ? HINT_KEYS[x.hint] : undefined;
  if (byHint) return byHint;
  const k = errorKind(e);
  return k === 'network'
    ? 'err_network'
    : k === 'session'
      ? 'err_session'
      : k === 'denied'
        ? 'err_denied'
        : 'err_server';
}

/**
 * "Keep mine": send it again with no base. An edit of a row deleted meanwhile becomes a create
 * with the same id (a bill or order: `p_new`); a split expense recreates itself with no base. A
 * bill's own payment loses its base too (`payBase`), so it is saved as mine, or made again.
 */
export function keepMine<P>(
  op: { kind: string; payload: P; base: unknown },
  reason: SyncReason,
): { payload: P; base: null } {
  const p = op.payload as P & { isNew?: boolean; payBase?: unknown };
  let payload = reason === 'deleted' && p && 'isNew' in p ? { ...p, isNew: true } : op.payload;
  if (p && p.payBase != null) payload = { ...payload, payBase: null };
  return { payload, base: null };
}

// The child columns a save writes, compared when telling our own landed send apart.
const SHARE_COLS = ['member_id', 'share_amount'];
const LINE_COLS = ['name', 'qty', 'unit_price'];
const MEMBER_COLS = ['id', 'display_name'];
const PARTNER_COLS = ['id', 'share_pct', 'fixed_fee'];

const onGroup = (id: Id): Parent => ({ table: 'split_groups', id });
const onProject = (id: Id): Parent => ({ table: 'bpt_projects', id });
const billOwner = (projectId: Id | null) => (projectId ? onProject(projectId) : undefined);
const v = (id: Id, at: string): SendResult => ({ versions: { [id]: at } });

/**
 * A multi-row RPC save. On a retry, a clash answer whose row and children hold exactly what we
 * sent is our own earlier send that landed with its answer lost: done, with the row's version.
 * A first attempt can't have landed before, so its clash is always real.
 */
async function saved(
  x: Ctx,
  save: () => Promise<Saved>,
  table: string,
  id: Id,
  sent: object,
  parent?: Parent,
  kids?: () => Promise<boolean>,
): Promise<SendResult> {
  try {
    const r = await save();
    return v(r.id, r.updated_at);
  } catch (e) {
    const err = e as { code?: string; hint?: string } | null;
    if (err?.code !== 'PT409' || err.hint !== 'changed' || !x.retried) throw e;
    const at = await echoVersion(x.c, table, id, sent, parent);
    if (kids && !(await kids())) throw new SyncConflict('changed');
    return v(id, at);
  }
}

/** `r` plus the version of row `id` of `table`, which the save made but doesn't answer. */
async function withVersion(
  x: Ctx,
  r: SendResult,
  table: 'bpt_expense_payments' | 'bpt_invoices',
  id: string | undefined,
): Promise<SendResult> {
  if (!id) return r;
  const q = await x.c.from(table).select('updated_at').eq('id', id).maybeSingle();
  // Not read: sent again (the save is idempotent), so an edit queued behind it gets a base.
  must(q);
  const at = q.data?.updated_at;
  return at ? { versions: { ...r.versions, [id]: at } } : r;
}

const must = (r: { error: unknown; status?: number }) => {
  if (r.error) throw withStatus(r);
};
const avatarPath = (userId: Id) => `${userId}/avatar.jpg`;

type Ctx = { c: DftClient; base: string | null; uid?: string; blob?: Blob; retried?: boolean };
type Senders = { [K in OpKind]: (p: OpPayloads[K], x: Ctx) => Promise<SendResult | void> };

const SEND: Senders = {
  'income.add': (p, x) => addIncome(x.c, x.uid!, p.income),
  'income.delete': (p, x) => deleteIncome(x.c, p.id),
  'account.save': (p, x) => saveAccount(x.c, p.id, p.draft),
  'account.delete': (p, x) => deleteMoneyAccount(x.c, p.id),
  'move.save': (p, x) => saveMove(x.c, p.id, p.draft),
  'move.delete': (p, x) => deleteMove(x.c, p.id),
  'asset.save': (p, x) => saveAsset(x.c, p.id, p.draft),
  'asset.delete': (p, x) => deleteAsset(x.c, p.id),
  'vehicle.save': (p, x) => saveVehicle(x.c, p.id, p.draft),
  'vehicle.delete': (p, x) => deleteVehicle(x.c, p.id),
  'renewal.save': (p, x) => saveRenewal(x.c, p.id, p.draft),
  'renewal.delete': (p, x) => deleteRenewal(x.c, p.id),
  'odometer.add': (p, x) => addReading(x.c, p.id, p.vehicleId, p.km, p.readOn),
  'vehicleLink.set': (p, x) =>
    setVehicleLink(x.c, x.uid!, p.source, p.source_id, p.vehicle_id, p.sub),
  'vehicleLoan.set': (p, x) => setDebtVehicle(x.c, p.debtId, p.vehicleId),
  'link.set': (p, x) => setLink(x.c, x.uid!, p.source, p.sourceId, p.accountId),
  'spend.add': async (p, x) => void (await insertSpend(x.c, p.spend, x.uid)),
  'spend.update': (p, x) => updateSpend(x.c, p.id, p.spend),
  'spend.delete': (p, x) => deleteSpend(x.c, p.id),
  'spend.undoDelete': (p, x) => undoDeleteSpend(x.c, p.spend),
  'tab.save': (p, x) => saveTab(x.c, p.draft, p.id, p.isNew, x.uid),
  'tab.setClosed': (p, x) => setTabClosed(x.c, p.id, p.closed),
  'tab.delete': (p, x) => deleteTab(x.c, p.id),
  'tabPayment.add': (p, x) => addTabPayment(x.c, p.id, p.draft, x.uid),
  'tabPayment.update': (p, x) => updateTabPayment(x.c, p.id, p.draft),
  'tabPayment.delete': (p, x) => deleteTabPayment(x.c, p.id),
  'event.save': (p, x) => saveEvent(x.c, p.draft, p.id, p.isNew, x.uid),
  'event.setClosed': (p, x) => setEventClosed(x.c, p.id, p.closed),
  'event.delete': (p, x) => deleteEvent(x.c, p.id),
  'debt.add': (p, x) => insertDebt(x.c, p.id, p.row, p.originalAmount, x.uid),
  'debt.update': (p, x) => updateDebt(x.c, p.id, p.patch),
  'debt.setClosed': (p, x) => setClosed(x.c, p.id, p.closed),
  'debt.delete': (p, x) => deleteDebt(x.c, p.id),
  'debt.undoDelete': (p, x) => undoDelete(x.c, 'debts', p.row, p.payments),
  'debtPayment.record': async (p, x) =>
    void (await recordPayment(x.c, p.id, p.debtId, p.amount, p.date)),
  'debtPayment.update': (p, x) => updateDebtPayment(x.c, p.id, p),
  'debtPayment.delete': (p, x) => deletePayment(x.c, p.id),
  'plan.save': (p, x) => savePlanSettings(x.c, p.userId, p.settings),
  'cardBill.save': (p, x) => saveCardBill(x.c, p.id, p.bill),
  'investment.add': (p, x) => insertInvestment(x.c, p.id, p.row, x.uid),
  'investment.update': (p, x) => updateInvestment(x.c, p.id, p.patch),
  'investment.delete': (p, x) => deleteInvestment(x.c, p.id),
  'investment.undoDelete': (p, x) => undoDelete(x.c, 'investments', p.row, p.payments),
  'investment.setStopped': (p, x) => setInvestmentStopped(x.c, p.id, p.stopped, p.today),
  'investmentPayment.mark': (p, x) =>
    markInvestmentPaid(x.c, p.id, p.investmentId, p.dueDate, p.amount, p.paidOn, x.uid),
  'investmentPayment.update': (p, x) => updateInvestmentPayment(x.c, p.id, p),
  'investmentPayment.unmark': (p, x) => unmarkInvestmentPaid(x.c, p.id),
  'goal.add': (p, x) => insertGoal(x.c, p.id, p.row, x.uid),
  'goal.update': (p, x) => updateGoal(x.c, p.id, p.patch),
  'goal.delete': (p, x) => deleteGoal(x.c, p.id),
  'goal.undoDelete': (p, x) => undoDelete(x.c, 'goals', p.row),
  'savingsSettings.save': async (p, x) => {
    const { budget, ...rest } = p.patch;
    // The budget onto the server's, without its funds: a fund added on another phone stays.
    if (budget) await patchBudget(x.c, p.userId, { set: budgetFields(budget) });
    if (Object.keys(rest).length) await saveSavingsSettings(x.c, p.userId, rest);
  },
  'budget.save': (p, x) => patchBudget(x.c, p.userId, p),

  'split.group.save': (p, x) =>
    saved(
      x,
      () => saveGroup(x.c, { ...p, base: x.base }),
      'split_groups',
      p.id,
      { name: p.name.trim() },
      undefined,
      () =>
        sameKids(x.c, 'split_members', 'group_id', p.id, groupMemberRows(p.members), MEMBER_COLS, {
          absent: p.removed,
        }),
    ),
  'split.group.delete': (p, x) => casDelete(x.c, 'split_groups', p.id, x.base),
  'split.expense.save': (p, x) =>
    saved(
      x,
      () => saveExpense(x.c, { ...p, base: x.base }),
      'split_expenses',
      p.id,
      expenseRow(p.draft),
      onGroup(p.groupId),
      () =>
        sameKids(x.c, 'split_expense_shares', 'expense_id', p.id, expenseShareRows(p), SHARE_COLS, {
          all: true,
        }),
    ),
  'split.expense.delete': (p, x) =>
    casDelete(x.c, 'split_expenses', p.id, x.base, onGroup(p.groupId)),
  'split.settlement.save': async (p, x) =>
    v(p.id, await saveSettlement(x.c, p.groupId, p.draft, p.id, p.isNew, x.base)),
  'split.settlement.delete': (p, x) =>
    casDelete(x.c, 'split_settlements', p.id, x.base, onGroup(p.groupId)),

  'biz.project.save': (p, x) => {
    const d = p.draft;
    const kids = projectPartnerRows(d, p.ownerPartner);
    return saved(
      x,
      () => saveProject(x.c, { ...p, base: x.base }),
      'bpt_projects',
      p.id,
      {
        name: d.name.trim(),
        description: d.description?.trim() || null,
        ...(d.startDate ? { start_date: d.startDate } : {}),
        end_date: d.endDate || null,
        split_mode: d.mode,
        rest_mode: d.restMode,
      },
      undefined,
      () =>
        sameKids(x.c, 'bpt_partners', 'project_id', p.id, kids, PARTNER_COLS, {
          all: true,
          extra: (r) => r.role === 'owner',
        }),
    );
  },
  'biz.project.status': async (p, x) =>
    v(p.id, await setProjectStatus(x.c, p.id, p.status, x.base)),
  'biz.project.delete': (p, x) => deleteProject(x.c, p.id, p.receipts, x.base),
  'biz.project.copy': async (p, x) => {
    const r = await copyProject(x.c, p.fromId, p.id, p.name, p.ownerPartner);
    return v(r.id, r.updated_at);
  },
  'biz.business.save': async (p, x) =>
    v(businessKey(p.projectId), await saveBusiness(x.c, p.projectId, p.details, x.base)),
  'biz.product.save': async (p, x) =>
    v(
      p.id,
      await saveProduct(x.c, p.projectId, p.draft, p.id, {
        isNew: p.isNew,
        base: x.base,
        sort: p.sort,
      }),
    ),
  'biz.product.delete': (p, x) => deleteProduct(x.c, p.id, p.projectId, x.base),
  'biz.expense.save': async (p, x) => {
    let payAt: string | null | undefined;
    const r = await saved(
      x,
      async () => {
        const s = await saveBizExpense(x.c, p.projectId, p.draft, p.id, {
          isNew: p.isNew,
          base: x.base,
          payBase: p.payBase,
        });
        payAt = s.pay_updated_at;
        return s;
      },
      'bpt_expenses',
      p.id,
      billRow(p.draft),
      onProject(p.projectId),
      async () =>
        !p.draft.pay?.id ||
        sameKids(
          x.c,
          'bpt_expense_payments',
          'expense_id',
          p.id,
          [{ id: p.draft.pay.id, amount: Math.round(p.draft.pay.amount * 100) / 100 }],
          ['id', 'amount'],
        ),
    );
    // The payment made with the bill: an edit queued behind it needs its version.
    const payId = p.draft.pay?.id;
    if (payId && payAt) return { versions: { ...r.versions, [payId]: payAt } };
    return withVersion(x, r, 'bpt_expense_payments', payId);
  },
  'biz.expense.delete': (p, x) =>
    deleteBizExpense(x.c, { id: p.id, project_id: p.projectId, receipt_path: p.receipt }, x.base),
  'biz.billPayment.add': async (p, x) =>
    v(p.id, await payBill(x.c, p.projectId, p.expenseId, p.id, p.draft)),
  'biz.billPayment.update': async (p, x) =>
    v(p.id, await updateBillPayment(x.c, p.id, p.draft, p.projectId, x.base)),
  'biz.billPayment.delete': (p, x) => deleteBillPayment(x.c, p.id, p.projectId, x.base),
  'biz.order.save': (p, x) =>
    saved(
      x,
      () => saveOrder(x.c, p.projectId, p.draft, p.id, { isNew: p.isNew, base: x.base }),
      'bpt_orders',
      p.id,
      orderRow(p.draft),
      onProject(p.projectId),
      () =>
        sameKids(x.c, 'bpt_order_lines', 'order_id', p.id, orderLineRows(p.draft), LINE_COLS, {
          all: true,
        }),
    ),
  'biz.order.status': async (p, x) =>
    v(p.id, await setOrderStatus(x.c, p.id, p.status, p.projectId, x.base)),
  'biz.order.delete': (p, x) => deleteOrder(x.c, p.id, p.projectId, x.base),
  'biz.payment.save': async (p, x) =>
    v(
      p.id,
      await saveBizPayment(x.c, p.projectId, p.draft, p.id, { isNew: p.isNew, base: x.base }),
    ),
  'biz.payment.delete': (p, x) => deleteBizPayment(x.c, p.id, p.projectId, x.base),
  'biz.payout.save': async (p, x) =>
    v(p.id, await savePayout(x.c, p.projectId, p.draft, p.id, { isNew: p.isNew, base: x.base })),
  'biz.payout.delete': (p, x) => deletePayout(x.c, p.id, p.projectId, x.base),
  'biz.capital.save': async (p, x) =>
    v(p.id, await saveCapital(x.c, p.projectId, p.draft, p.id, { isNew: p.isNew, base: x.base })),
  'biz.capital.delete': (p, x) => deleteCapital(x.c, p.id, p.projectId, x.base),
  'biz.project.gst': async (p, x) => v(p.id, await setProjectGst(x.c, p.id, p.on, x.base)),
  'biz.invoice.save': async (p, x) => {
    await saveInvoice(x.c, p);
    // A delete queued behind it needs its version.
    return withVersion(x, {}, 'bpt_invoices', p.id);
  },
  'biz.invoice.delete': (p, x) => deleteInvoice(x.c, p.id, p.projectId, x.base),
  'biz.income.save': (p, x) => saveProfitIncome(x.c, p, x.uid),
  'biz.income.remove': (p, x) => removeIncome(x.c, p.id),
  'biz.receipt.upload': (p, x) => {
    if (!x.blob) throw new Error('The receipt file is missing.');
    return uploadReceipt(x.c, p.path, x.blob);
  },
  'biz.receipt.remove': (p, x) => removeReceipt(x.c, p.path),

  'bill.add': async ({ bill }, x) =>
    v(
      bill.id,
      await insertShared(x.c, 'recurring_bills', {
        ...bill,
        user_id: bill.project_id ? null : x.uid,
      }),
    ),
  'bill.edit': async (p, x) =>
    v(p.id, await casUpdate(x.c, 'recurring_bills', p.id, x.base, p.patch, billOwner(p.projectId))),
  'bill.delete': (p, x) => casDelete(x.c, 'recurring_bills', p.id, x.base, billOwner(p.projectId)),
  'bill.pay': async (p, x) => {
    const project = p.projectId ? p : undefined;
    const r = await x.c.rpc('bill_pay', {
      p_id: p.id,
      p_paid_count: p.paidCount,
      p_entry: p.entry,
      p_amount: p.amount,
      p_paid_on: p.paidOn,
      p_paid_by: project?.paidBy,
      p_pay: project?.payId,
    });
    must(r);
    const versions = r.data as Record<string, string>;
    return withVersion(x, { versions }, 'bpt_expense_payments', project?.payId);
  },
  'bill.unpay': async (p, x) => {
    const r = await x.c.rpc('bill_unpay', {
      p_id: p.id,
      p_paid_count: p.paidCount,
      p_entry: p.entry,
      p_amount: p.amount,
    });
    must(r);
    return { versions: r.data as Record<string, string> };
  },

  'prefs.save': (p, x) => savePrefs(x.c, p.userId, p.prefs),
  'habits.save': (p, x) => saveHabits(x.c, p.userId, p.habits),
  'reminders.save': (p, x) => saveReminderSettings(x.c, p.userId, p.settings),
  'profile.update': async (p, x) => {
    // A new email needs Supabase Auth's confirmation round trip: online only.
    if (p.profile.email !== p.currentEmail)
      throw Object.assign(new Error('Changing the email needs the internet.'), {
        code: 'online_only',
      });
    must(await x.c.from('profiles').update(profileRow(p.profile)).eq('id', p.userId));
  },
  'avatar.upload': async (p, x) => {
    if (!x.blob) throw new Error('The photo is missing.');
    const path = avatarPath(p.userId);
    must(
      await x.c.storage
        .from('avatars')
        .upload(path, x.blob, { upsert: true, contentType: 'image/jpeg' }),
    );
    must(await x.c.from('profiles').update({ avatar_path: path }).eq('id', p.userId));
  },
  'avatar.remove': async (p, x) => {
    must(await x.c.storage.from('avatars').remove([avatarPath(p.userId)]));
    must(await x.c.from('profiles').update({ avatar_path: null }).eq('id', p.userId));
  },
  'install.seen': async (p, x) =>
    must(await x.c.from('profiles').update({ install_prompt_seen: true }).eq('id', p.userId)),
  'notifications.markRead': (p, x) => markRead(x.c, p.ids),
  'notifications.delete': (p, x) => deleteNotification(x.c, p.id),
};

/**
 * Send one queued op. `base` is the version the phone last saw (shared kinds; null: no check),
 * `uid` the user it was queued by (personal inserts name them, so row security refuses the row
 * under anyone else). `retried`: an earlier send of it may have landed (`op.tries > 0`).
 * Answers the new versions of the shared rows it wrote.
 */
export async function sendOp(
  client: DftClient,
  op: { kind: string; payload: unknown; base?: unknown; uid?: string; retried?: boolean },
  blob?: Blob,
): Promise<SendResult> {
  const send = (SEND as Record<string, (p: unknown, x: Ctx) => Promise<SendResult | void>>)[
    op.kind
  ];
  if (!send) throw new Error(`Unknown change: ${op.kind}`);
  // `{after}` not yet a version: never sent as "no base", which would skip the clash check.
  if (op.base != null && typeof op.base !== 'string') throw new SyncConflict('changed');
  const base = typeof op.base === 'string' ? op.base : null;
  return (
    (await send(op.payload, { c: client, base, uid: op.uid, blob, retried: op.retried })) ?? {}
  );
}
