/** Business tracker (spec 2026-12-18): reads, writes and maps rows to core types. */
import {
  invoiceTotals,
  billPaid,
  billStatus,
  bizSummary,
  type BillStatus,
  dueOn,
  parseIdentifier,
  orderPaid,
  orderTotal,
  productStats,
  toLocalISODate,
  type BizProject,
  type BizSummary,
  type InvoiceData,
  type OrderStatus,
} from '@dft/core';
import { isDuplicateId, withStatus, type DftClient } from './client';
import type { Json, Tables } from './database.types';
import { casDelete, casUpdate, insertShared, type Parent } from './cas';
import type { Saved } from './split';

export type ProjectRow = Tables<'bpt_projects'>;
export type PartnerRow = Tables<'bpt_partners'>;
export type ProductRow = Tables<'bpt_products'>;
export type BizExpenseRow = Tables<'bpt_expenses'>;
export type BillPaymentRow = Tables<'bpt_expense_payments'>;
/** A bill with what has been paid towards it. */
export interface BillRecord extends BizExpenseRow {
  pays: BillPaymentRow[];
  paid: number;
  left: number;
  status: BillStatus;
}
export type OrderRow = Tables<'bpt_orders'>;
export type LineRow = Tables<'bpt_order_lines'>;
export type BizPaymentRow = Tables<'bpt_payments'>;
export type PayoutRow = Tables<'bpt_payouts'>;
export type CapitalRow = Tables<'bpt_capital'>;
/** A saved invoice without its pictures: the amounts are enough to know its tax. */
export type InvoiceRow = Omit<Tables<'bpt_invoices'>, 'data'> &
  Partial<Pick<InvoiceData, 'date' | 'items' | 'discount' | 'delivery' | 'taxPct' | 'show'>>;
export type ActivityRow = Tables<'bpt_activity'>;
export type IncomeRow = Tables<'incomes'>;

export type BizCategory =
  | 'materials'
  | 'packing'
  | 'printing'
  | 'delivery'
  | 'marketing'
  | 'commission'
  | 'platform'
  | 'other';
export const BIZ_CATS: readonly BizCategory[] = [
  'materials',
  'packing',
  'printing',
  'delivery',
  'marketing',
  'commission',
  'platform',
  'other',
];
export type PayMode = 'upi' | 'cash' | 'bank' | 'card';
export const PAY_MODES: readonly PayMode[] = ['upi', 'cash', 'bank', 'card'];
export const ORDER_STATUSES: readonly OrderStatus[] = [
  'to_make',
  'ready',
  'delivered',
  'cancelled',
];

/** The project's shared business details, printed on invoices. */
export interface BusinessDetails {
  name: string;
  address: string;
  phone: string;
  email: string;
  logo: string | null;
  bank: { on: boolean; name: string; account: string; ifsc: string; branch: string };
  upi: { on: boolean; id: string; qr: string | null };
  signature: { on: boolean; image: string | null; text: string };
  notes: string;
}
export const emptyBusiness = (): BusinessDetails => ({
  name: '',
  address: '',
  phone: '',
  email: '',
  logo: null,
  bank: { on: false, name: '', account: '', ifsc: '', branch: '' },
  upi: { on: false, id: '', qr: null },
  signature: { on: false, image: null, text: '' },
  notes: '',
});

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const img = (v: unknown) => (typeof v === 'string' && v.startsWith('data:image/') ? v : null);
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

export function businessFromJson(v: unknown): BusinessDetails {
  const o = obj(v);
  const bank = obj(o.bank);
  const upi = obj(o.upi);
  const sig = obj(o.signature);
  return {
    name: str(o.name),
    address: str(o.address),
    phone: str(o.phone),
    email: str(o.email),
    logo: img(o.logo),
    bank: {
      on: bank.on === true,
      name: str(bank.name),
      account: str(bank.account),
      ifsc: str(bank.ifsc),
      branch: str(bank.branch),
    },
    upi: { on: upi.on === true, id: str(upi.id), qr: img(upi.qr) },
    signature: { on: sig.on === true, image: img(sig.image), text: str(sig.text) },
    notes: str(o.notes),
  };
}

export interface OrderRecord extends OrderRow {
  lines: LineRow[];
  payments: BizPaymentRow[];
  invoices: InvoiceRow[];
  total: number;
  /** What the customer pays: the total, plus the invoice's tax on a GST project. */
  payable: number;
  invoice?: { date: string; tax: number; total: number };
  paid: number;
  due: number;
}
export interface ProjectRecord {
  id: string;
  row: ProjectRow;
  partners: PartnerRow[];
  products: ProductRow[];
  expenses: BillRecord[];
  orders: OrderRecord[];
  payments: BizPaymentRow[];
  payouts: PayoutRow[];
  capital: CapitalRow[];
  invoices: InvoiceRow[];
  /** Newest first. */
  activity: ActivityRow[];
  business: BusinessDetails;
  /** The details' version (`bpt_business.updated_at`); null until they are first saved. */
  businessAt: string | null;
  /** This user's partner id. */
  me: string | null;
  isOwner: boolean;
  closed: boolean;
  /** View-only for good: its owner erased their data while others were in it. */
  locked: boolean;
  core: BizProject;
  summary: BizSummary;
  stats: Record<string, { sold: number; margin: number | null }>;
  /** Other partners' changes since this user last opened the project. */
  unseen: number;
}

export interface ProjectRows {
  project: ProjectRow;
  partners: PartnerRow[];
  products: ProductRow[];
  expenses: BizExpenseRow[];
  billPayments: BillPaymentRow[];
  orders: OrderRow[];
  lines: LineRow[];
  payments: BizPaymentRow[];
  payouts: PayoutRow[];
  capital: CapitalRow[];
  invoices: InvoiceRow[];
  activity: ActivityRow[];
  business: Json | null;
  businessAt?: string | null;
}

const n = (v: unknown) => Number(v) || 0;

export function projectFromRows(r: ProjectRows, uid: string): ProjectRecord {
  const lines = [...r.lines].sort((a, b) => a.sort - b.sort);
  const orders: OrderRecord[] = r.orders.map((o) => {
    const ls = lines.filter((l) => l.order_id === o.id);
    const core = {
      id: o.id,
      status: o.status as OrderStatus,
      lines: ls.map((l) => ({
        productId: l.product_id,
        name: l.name,
        qty: n(l.qty),
        unitPrice: n(l.unit_price),
        unitCost: l.unit_cost == null ? null : n(l.unit_cost),
      })),
      discount: n(o.discount),
      delivery: n(o.delivery_charge),
    };
    const pays = r.payments.filter((p) => p.order_id === o.id);
    const total = orderTotal(core);
    // An order invoiced twice counts once, by the newest live invoice.
    const live = r.project.gst_on
      ? r.invoices
          .filter((i) => i.order_id === o.id && i.kind === 'invoice' && !i.replaced_by && i.items)
          .sort((a, b) => a.created_at.localeCompare(b.created_at))
          .at(-1)
      : undefined;
    let invoice: OrderRecord['invoice'];
    if (live) {
      const x = invoiceTotals({ ...(live as unknown as InvoiceData), payments: [] });
      invoice = { date: live.date!, tax: x.tax, total: x.total };
    }
    const payable = Math.round((total + (invoice?.tax ?? 0)) * 100) / 100;
    const paid = orderPaid(
      core,
      pays.map((p) => ({
        id: p.id,
        orderId: p.order_id,
        amount: n(p.amount),
        receivedBy: p.received_by,
        paidOn: p.paid_on,
      })),
    );
    return {
      ...o,
      lines: ls,
      payments: pays,
      invoices: r.invoices.filter((i) => i.order_id === o.id),
      total,
      payable,
      ...(invoice ? { invoice } : {}),
      paid,
      due: o.status === 'cancelled' ? 0 : Math.max(0, Math.round((payable - paid) * 100) / 100),
    };
  });
  const core: BizProject = {
    rule: {
      mode: r.project.split_mode as BizProject['rule']['mode'],
      restMode: r.project.rest_mode as BizProject['rule']['restMode'],
    },
    partners: r.partners.map((p) => ({
      id: p.id,
      sharePct: n(p.share_pct),
      fixedFee: n(p.fixed_fee),
    })),
    expenses: r.expenses.map((e) => ({
      id: e.id,
      amount: n(e.amount),
      payments: (r.billPayments ?? [])
        .filter((x) => x.expense_id === e.id)
        .map((x) => ({ amount: n(x.amount), paidBy: x.paid_by })),
      personal: e.is_personal,
      category: e.category,
      ...(r.project.gst_on && e.gst != null ? { gst: n(e.gst) } : {}),
    })),
    orders: orders.map((o) => ({
      id: o.id,
      status: o.status as OrderStatus,
      lines: o.lines.map((l) => ({
        productId: l.product_id,
        name: l.name,
        qty: n(l.qty),
        unitPrice: n(l.unit_price),
        unitCost: l.unit_cost == null ? null : n(l.unit_cost),
      })),
      discount: n(o.discount),
      delivery: n(o.delivery_charge),
      tax: o.invoice?.tax ?? 0,
    })),
    payments: r.payments.map((p) => ({
      id: p.id,
      orderId: p.order_id,
      amount: n(p.amount),
      receivedBy: p.received_by,
      paidOn: p.paid_on,
    })),
    payouts: r.payouts.map((p) => ({
      id: p.id,
      from: p.from_partner,
      to: p.to_partner,
      amount: n(p.amount),
    })),
  };
  const mine = r.partners.find((p) => p.user_id === uid);
  const seen = mine?.last_seen_at ?? '';
  const activity = [...r.activity].sort((a, b) => b.created_at.localeCompare(a.created_at));
  return {
    id: r.project.id,
    row: r.project,
    partners: [...r.partners].sort((a, b) =>
      a.role === 'owner' ? -1 : b.role === 'owner' ? 1 : a.created_at.localeCompare(b.created_at),
    ),
    products: [...r.products].sort(
      (a, b) => a.sort - b.sort || a.created_at.localeCompare(b.created_at),
    ),
    expenses: [...r.expenses]
      .sort(
        (a, b) => b.spent_on.localeCompare(a.spent_on) || b.created_at.localeCompare(a.created_at),
      )
      .map((e) => {
        const pays = (r.billPayments ?? [])
          .filter((x) => x.expense_id === e.id)
          .sort(
            (a, b) =>
              a.paid_on.localeCompare(b.paid_on) || a.created_at.localeCompare(b.created_at),
          );
        const bill = {
          amount: n(e.amount),
          payments: pays.map((x) => ({ amount: n(x.amount), paidBy: x.paid_by })),
        };
        const paid = billPaid(bill);
        return {
          ...e,
          pays,
          paid,
          left: Math.max(0, Math.round((n(e.amount) - paid) * 100) / 100),
          status: billStatus(bill),
        };
      }),
    orders: orders.sort(
      (a, b) =>
        b.order_date.localeCompare(a.order_date) || b.created_at.localeCompare(a.created_at),
    ),
    payments: r.payments,
    payouts: [...r.payouts].sort((a, b) => b.paid_on.localeCompare(a.paid_on)),
    capital: [...(r.capital ?? [])].sort((a, b) => b.entry_date.localeCompare(a.entry_date)),
    invoices: [...r.invoices].sort((a, b) => b.created_at.localeCompare(a.created_at)),
    activity,
    business: businessFromJson(r.business),
    businessAt: r.businessAt ?? null,
    me: mine?.id ?? null,
    isOwner: mine?.role === 'owner',
    closed: r.project.status === 'closed',
    locked: r.project.locked_at != null,
    core,
    summary: bizSummary(core),
    stats: productStats(core),
    unseen: mine ? activity.filter((a) => a.actor !== uid && a.created_at > seen).length : 0,
  };
}

const onProject = (id: string): Parent => ({ table: 'bpt_projects', id });
const must = <T>(r: { data: T; error: unknown; status?: number }): NonNullable<T> => {
  if (r.error) throw withStatus(r);
  return r.data as NonNullable<T>;
};

const INVOICE_COLS =
  'id,project_id,order_id,payment_id,kind,number,replaced_by,created_by,created_at,updated_at,date:data->date,items:data->items,discount:data->discount,delivery:data->delivery,taxPct:data->taxPct,show:data->show';

/** Capital entries; none before the database has the table. Other failures are failures. */
export function capitalRows(res: {
  data: CapitalRow[] | null;
  error: { code?: string; message?: string } | null;
}): CapitalRow[] {
  if (res.error?.code === 'PGRST205' || res.error?.code === '42P01') return [];
  return must(res as never) ?? [];
}

export async function fetchProjects(client: DftClient, uid: string): Promise<ProjectRecord[]> {
  const [p, pa, pr, e, bp, o, l, pay, po, inv, act, biz, cap] = await Promise.all([
    client.from('bpt_projects').select('*').order('created_at'),
    client.from('bpt_partners').select('*').order('created_at'),
    client.from('bpt_products').select('*').order('sort'),
    client.from('bpt_expenses').select('*').order('spent_on'),
    client.from('bpt_expense_payments').select('*').order('paid_on'),
    client.from('bpt_orders').select('*').order('order_date'),
    client.from('bpt_order_lines').select('*').order('sort'),
    client.from('bpt_payments').select('*').order('paid_on'),
    client.from('bpt_payouts').select('*').order('paid_on'),
    client.from('bpt_invoices').select(INVOICE_COLS).order('created_at'),
    client.from('bpt_activity').select('*').order('created_at', { ascending: false }),
    client.from('bpt_business').select('*'),
    client.from('bpt_capital').select('*').order('entry_date'),
  ]);
  const partners = must(pa) ?? [];
  const orders = must(o) ?? [];
  const by = <T extends { project_id: string }>(rows: T[] | null, id: string) =>
    (rows ?? []).filter((x) => x.project_id === id);
  // Only projects this user is a partner in.
  return (must(p) ?? [])
    .filter((row) => partners.some((x) => x.project_id === row.id && x.user_id === uid))
    .map((project) => {
      const os = by(orders, project.id);
      const oid = new Set(os.map((x) => x.id));
      const details = (must(biz) ?? []).find((b) => b.project_id === project.id);
      return projectFromRows(
        {
          project,
          partners: by(partners, project.id),
          products: by(must(pr), project.id),
          expenses: by(must(e), project.id),
          billPayments: by(must(bp), project.id),
          orders: os,
          lines: (must(l) ?? []).filter((x) => oid.has(x.order_id)),
          payments: by(must(pay), project.id),
          payouts: by(must(po), project.id),
          capital: by(capitalRows(cap), project.id),
          invoices: by(must(inv) as unknown as InvoiceRow[], project.id),
          activity: by(must(act), project.id),
          business: details?.data ?? null,
          businessAt: details?.updated_at ?? null,
        },
        uid,
      );
    });
}

// ---------------------------------------------------------------- projects
export interface PartnerDraft {
  /** Existing partner id. */
  id?: string;
  name: string;
  invite: string;
  sharePct: number;
  fixedFee: number;
  /** The signed-in user's own row (the owner). */
  me?: boolean;
}
export interface ProjectDraft {
  name: string;
  description?: string;
  startDate?: string;
  endDate?: string | null;
  mode: 'equal' | 'percent' | 'fixed';
  restMode: 'equal' | 'percent';
  partners: PartnerDraft[];
}
export type ProjectError = 'bz_err_name' | 'bz_err_partner' | 'bz_err_invite' | 'sum';

export const shareTotal = (d: Pick<ProjectDraft, 'partners'>) =>
  Math.round(d.partners.reduce((a, p) => a + (Number(p.sharePct) || 0), 0) * 100) / 100;
export const usesPercent = (d: Pick<ProjectDraft, 'mode' | 'restMode'>) =>
  d.mode === 'percent' || (d.mode === 'fixed' && d.restMode === 'percent');

export function checkProject(d: ProjectDraft): ProjectError | null {
  if (!d.name.trim()) return 'bz_err_name';
  if (d.partners.some((p) => !p.me && !p.name.trim())) return 'bz_err_partner';
  if (d.partners.some((p) => p.invite.trim() && !parseIdentifier(p.invite))) return 'bz_err_invite';
  if (usesPercent(d) && Math.abs(shareTotal(d) - 100) > 0.001) return 'sum';
  return null;
}

const partnerFields = (p: PartnerDraft) => ({
  share_pct: Number(p.sharePct) || 0,
  fixed_fee: Number(p.fixedFee) || 0,
});
/** One invite box takes an email or an Indian mobile number. */
export function inviteFields(invite: string): {
  invite_email: string | null;
  invite_phone: string | null;
} {
  const id = parseIdentifier(invite);
  return {
    invite_email: id?.kind === 'email' ? id.value : null,
    invite_phone: id?.kind === 'phone' ? id.value : null,
  };
}
const inviteOf = (p: PartnerDraft) => inviteFields(p.invite);
/** What the invite box shows for a saved partner. */
export const inviteText = (m: { invite_email: string | null; invite_phone: string | null }) =>
  m.invite_email ?? m.invite_phone ?? '';

const projectRow = (d: ProjectDraft) => ({
  name: d.name.trim(),
  description: d.description?.trim() || null,
  ...(d.startDate ? { start_date: d.startDate } : {}),
  end_date: d.endDate || null,
  split_mode: d.mode,
  rest_mode: d.restMode,
});

/** The partners a project form sends, as they are stored (`me` is `ownerPartner`). */
export const projectPartnerRows = (d: ProjectDraft, ownerPartner: string) =>
  d.partners
    .filter((p) => p.me || p.name.trim())
    .map((p) => ({
      id: p.me ? ownerPartner : p.id,
      display_name: p.name.trim(),
      ...inviteOf(p),
      ...partnerFields(p),
    }));
/**
 * Create or edit a project and its partners in one step (owner only). Every partner carries
 * the id the phone made for it; the owner's own row (`me`) is `ownerPartner`. Partners left
 * out are removed. `base`: the project's `updated_at` when the form opened (null: new, or
 * "Keep mine").
 */
export async function saveProject(
  client: DftClient,
  x: {
    id: string;
    draft: ProjectDraft;
    ownerPartner: string;
    base: string | null;
    isSample?: boolean;
  },
): Promise<Saved> {
  const r = await client.rpc('bpt_save_project', {
    p_id: x.id,
    p_project: { ...projectRow(x.draft), is_sample: !!x.isSample },
    p_owner_partner: x.ownerPartner,
    p_partners: projectPartnerRows(x.draft, x.ownerPartner),
    p_base: x.base as string,
  });
  return must(r) as unknown as Saved;
}

/** A partner in an expense, bill payment, order payment or payout can't be removed. */
export const partnerUsed = (p: ProjectRecord, id: string) =>
  p.expenses.some((e) => e.paid_by === id || e.pays.some((x) => x.paid_by === id)) ||
  p.payments.some((x) => x.received_by === id) ||
  p.payouts.some((x) => x.from_partner === id || x.to_partner === id) ||
  (p.capital ?? []).some((x) => x.partner_id === id);

export async function setProjectStatus(
  client: DftClient,
  id: string,
  status: 'active' | 'closed',
  base: string | null = null,
): Promise<string> {
  return casUpdate(client, 'bpt_projects', id, base, { status });
}

/** Delete a project (checked against `base`), then its receipt files. */
export async function deleteProject(
  client: DftClient,
  id: string,
  receipts: readonly string[],
  base: string | null = null,
): Promise<void> {
  await casDelete(client, 'bpt_projects', id, base);
  if (receipts.length) await client.storage.from('bpt-receipts').remove([...receipts]);
}

/** A new project `newId`, with the same split rule, partners, products and business details. */
export async function copyProject(
  client: DftClient,
  fromId: string,
  newId: string,
  name: string,
  ownerPartner: string,
): Promise<Saved> {
  const r = await client.rpc('bpt_copy_project', {
    p_from: fromId,
    p_id: newId,
    p_name: name.trim(),
    p_owner_partner: ownerPartner,
  });
  return must(r) as unknown as Saved;
}

export async function markSeen(client: DftClient, projectId: string): Promise<void> {
  must(await client.rpc('bpt_mark_seen', { p_project: projectId }));
}

/** The id a queued change uses for a project's business details (one row per project). */
export const businessKey = (projectId: string) => `${projectId}:business`;

/** Business details; with a `base`, only if nobody changed them since. Answers the new version. */
export async function saveBusiness(
  client: DftClient,
  projectId: string,
  b: BusinessDetails,
  base: string | null = null,
): Promise<string> {
  const data = b as unknown as Json;
  if (base)
    return casUpdate(client, 'bpt_business', projectId, base, { data }, onProject(projectId));
  return must(
    await client
      .from('bpt_business')
      .upsert({ project_id: projectId, data }, { onConflict: 'project_id' })
      .select('updated_at')
      .single(),
  ).updated_at;
}

// ---------------------------------------------------------------- products
export interface ProductDraft {
  name: string;
  price: number;
  cost: number | null;
  /** Size, flavour, what's in it: "1 kg, rich fruit, eggless". */
  spec?: string;
}
export async function saveProduct(
  client: DftClient,
  projectId: string,
  d: ProductDraft,
  id: string,
  o: { isNew: boolean; base?: string | null; sort?: number },
): Promise<string> {
  const row = {
    name: d.name.trim(),
    price: d.price,
    unit_cost: d.cost,
    spec: d.spec?.trim() || null,
  };
  return o.isNew
    ? insertShared(client, 'bpt_products', {
        ...row,
        id,
        project_id: projectId,
        sort: o.sort ?? 0,
      })
    : casUpdate(client, 'bpt_products', id, o.base ?? null, row, onProject(projectId));
}
export async function deleteProduct(
  client: DftClient,
  id: string,
  projectId: string,
  base: string | null = null,
) {
  await casDelete(client, 'bpt_products', id, base, onProject(projectId));
}

// ---------------------------------------------------------------- expenses
export interface BillPayDraft {
  amount: number;
  paidBy: string;
  mode: PayMode | null;
  date: string;
}
export interface BizExpenseDraft {
  title: string;
  amount: number;
  date: string;
  category: BizCategory;
  personal: boolean;
  receipt: string | null;
  supplier: string;
  /** Pay by (optional). */
  due: string | null;
  /**
   * A payment to save with the bill (paid in full or part paid); null = none. A new payment gets
   * an id made on the phone; the bill's own payment keeps its id and is updated.
   */
  pay: (BillPayDraft & { id: string }) | null;
  /** What Others was for; left out: the saved one stays. */
  note?: string | null;
  /** The order it was for, and the GST inside the amount; left out: the saved ones stay. */
  orderId?: string | null;
  gst?: number | null;
}
const money = (x: number) => Math.round(x * 100) / 100;
/** The bill row as it is stored, for the save and for telling our own landed send apart. */
export const billRow = (d: BizExpenseDraft) => ({
  title: d.title.trim(),
  amount: money(d.amount),
  spent_on: d.date,
  category: d.category,
  is_personal: d.personal,
  receipt_path: d.receipt ?? '',
  supplier: d.supplier.trim().slice(0, 80),
  due_date: d.due ?? '',
  ...(d.note === undefined ? {} : { note: d.note?.trim() || null }),
  ...(d.orderId === undefined ? {} : { order_id: d.orderId }),
  ...(d.gst === undefined ? {} : { gst: d.gst == null ? null : money(d.gst) }),
});
/**
 * Save a bill and its first payment in one database call. `isNew`: create bill `id` (a repeat
 * is a no-op); otherwise edit it, checked against `base` (null: no check). `payBase`: the version
 * of the bill's own payment the edit started from, checked the same way (gone counts as changed).
 */
export async function saveBizExpense(
  client: DftClient,
  projectId: string,
  d: BizExpenseDraft,
  id: string,
  o: { isNew: boolean; base?: string | null; payBase?: string | null },
): Promise<Saved & { pay_updated_at?: string | null }> {
  const r = await client.rpc('bpt_save_expense', {
    p_project: projectId,
    p_id: id,
    p_expense: billRow(d),
    p_payment: d.pay
      ? {
          id: d.pay.id,
          amount: money(d.pay.amount),
          paid_by: d.pay.paidBy,
          mode: d.pay.mode,
          paid_on: d.pay.date,
          ...(o.payBase ? { base: o.payBase } : {}),
        }
      : null,
    p_new: o.isNew,
    p_base: o.base ?? null,
  } as never);
  return must(r) as unknown as Saved & { pay_updated_at?: string | null };
}
const billPayRow = (d: BillPayDraft) => ({
  amount: money(d.amount),
  paid_by: d.paidBy,
  mode: d.mode,
  paid_on: d.date,
});
export async function payBill(
  client: DftClient,
  projectId: string,
  expenseId: string,
  id: string,
  d: BillPayDraft,
): Promise<string> {
  return insertShared(client, 'bpt_expense_payments', {
    id,
    project_id: projectId,
    expense_id: expenseId,
    ...billPayRow(d),
  });
}
/** Change one payment of a bill: used when a bill paid in full in one go is edited. */
export async function updateBillPayment(
  client: DftClient,
  id: string,
  d: BillPayDraft,
  projectId?: string,
  base: string | null = null,
): Promise<string> {
  return casUpdate(
    client,
    'bpt_expense_payments',
    id,
    base,
    billPayRow(d),
    projectId ? onProject(projectId) : undefined,
  );
}
export async function deleteBillPayment(
  client: DftClient,
  id: string,
  projectId?: string,
  base: string | null = null,
) {
  await casDelete(
    client,
    'bpt_expense_payments',
    id,
    base,
    projectId ? onProject(projectId) : undefined,
  );
}
export async function deleteBizExpense(
  client: DftClient,
  e: Pick<BizExpenseRow, 'id' | 'project_id' | 'receipt_path'>,
  base: string | null = null,
) {
  await casDelete(client, 'bpt_expenses', e.id, base, onProject(e.project_id));
  if (e.receipt_path) await client.storage.from('bpt-receipts').remove([e.receipt_path]);
}

export const RECEIPT_TYPES: Record<string, 'jpg' | 'png' | 'webp' | 'pdf'> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};
export const RECEIPT_MAX = 2 * 1024 * 1024;

/** Where a new receipt for the project goes; chosen on the phone, so its upload can queue. */
export function receiptPath(projectId: string, file: Blob, id: string): string {
  const ext = RECEIPT_TYPES[file.type];
  if (!ext || file.size > RECEIPT_MAX) throw new Error('bad_file');
  return `${projectId}/${id}.${ext}`;
}
/** Upload a receipt to `path` in the project's private folder; already there counts as done. */
export async function uploadReceipt(client: DftClient, path: string, file: Blob): Promise<void> {
  const { error } = await client.storage
    .from('bpt-receipts')
    .upload(path, file, { contentType: file.type, upsert: false });
  const x = (error ?? {}) as { statusCode?: string | number; message?: string };
  if (
    error &&
    !(String(x.statusCode) === '409' || /already exists|duplicate/i.test(x.message ?? ''))
  )
    throw error;
}
export async function removeReceipt(client: DftClient, path: string) {
  await client.storage.from('bpt-receipts').remove([path]);
}
/** A short-lived link to view a receipt. */
export async function receiptUrl(client: DftClient, path: string): Promise<string> {
  const { data, error } = await client.storage.from('bpt-receipts').createSignedUrl(path, 300);
  if (error) throw error;
  return data.signedUrl;
}

// ---------------------------------------------------------------- orders
export interface LineDraft {
  productId: string | null;
  name: string;
  qty: number;
  price: number;
  cost: number | null;
}
export interface OrderDraft {
  name: string;
  phone: string;
  email: string;
  address: string;
  date: string;
  deliver: string | null;
  status: OrderStatus;
  discount: number;
  delivery: number;
  notes: string;
  lines: LineDraft[];
}
/** The order row as it is stored, for the save and for telling our own landed send apart. */
export const orderRow = (d: OrderDraft) => ({
  customer_name: d.name.trim(),
  customer_phone: d.phone.trim() || null,
  customer_email: d.email.trim() || null,
  customer_address: d.address.trim() || null,
  order_date: d.date,
  delivery_date: d.deliver || null,
  status: d.status,
  discount: d.discount || 0,
  delivery_charge: d.delivery || 0,
  notes: d.notes.trim() || null,
});
/** An order's items, as they are stored. */
export const orderLineRows = (d: OrderDraft) =>
  d.lines
    .filter((l) => l.name.trim() && l.qty > 0)
    .map((l) => ({
      product_id: l.productId,
      name: l.name.trim(),
      qty: l.qty,
      unit_price: l.price,
      unit_cost: l.cost,
    }));
/**
 * Save an order and its items in one database call. `isNew`: create order `id` (a repeat is a
 * no-op); otherwise edit it, checked against `base` (null: no check).
 */
export async function saveOrder(
  client: DftClient,
  projectId: string,
  d: OrderDraft,
  id: string,
  o: { isNew: boolean; base?: string | null },
): Promise<Saved> {
  const r = await client.rpc('bpt_save_order', {
    p_project: projectId,
    p_id: id,
    p_order: orderRow(d),
    p_lines: orderLineRows(d),
    p_new: o.isNew,
    p_base: (o.base ?? null) as string,
  });
  return must(r) as unknown as Saved;
}
export async function setOrderStatus(
  client: DftClient,
  id: string,
  status: OrderStatus,
  projectId?: string,
  base: string | null = null,
): Promise<string> {
  return casUpdate(
    client,
    'bpt_orders',
    id,
    base,
    { status },
    projectId ? onProject(projectId) : undefined,
  );
}
export async function deleteOrder(
  client: DftClient,
  id: string,
  projectId?: string,
  base: string | null = null,
) {
  await casDelete(client, 'bpt_orders', id, base, projectId ? onProject(projectId) : undefined);
}

export interface Customer {
  name: string;
  phone: string;
  email: string;
  address: string;
}
/** Customers from earlier orders in any project, newest details per name. */
export function customerSuggestions(projects: readonly ProjectRecord[]): Customer[] {
  const seen = new Map<string, Customer & { at: string }>();
  for (const p of projects)
    for (const o of p.orders) {
      const k = o.customer_name.trim().toLowerCase();
      const at = `${o.order_date}${o.created_at}`;
      const cur = seen.get(k);
      if (!cur || at > cur.at)
        seen.set(k, {
          name: o.customer_name.trim(),
          phone: o.customer_phone ?? cur?.phone ?? '',
          email: o.customer_email ?? cur?.email ?? '',
          address: o.customer_address ?? cur?.address ?? '',
          at,
        });
    }
  return [...seen.values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ at: _at, ...c }) => c);
}

// ---------------------------------------------------------------- payments + payouts
export interface BizPaymentDraft {
  orderId: string;
  amount: number;
  date: string;
  receivedBy: string;
  mode: PayMode | null;
}
export async function saveBizPayment(
  client: DftClient,
  projectId: string,
  d: BizPaymentDraft,
  id: string,
  o: { isNew: boolean; base?: string | null },
): Promise<string> {
  const row = {
    order_id: d.orderId,
    amount: d.amount,
    paid_on: d.date,
    received_by: d.receivedBy,
    mode: d.mode,
  };
  return o.isNew
    ? insertShared(client, 'bpt_payments', { ...row, id, project_id: projectId })
    : casUpdate(client, 'bpt_payments', id, o.base ?? null, row, onProject(projectId));
}
export async function deleteBizPayment(
  client: DftClient,
  id: string,
  projectId?: string,
  base: string | null = null,
) {
  await casDelete(client, 'bpt_payments', id, base, projectId ? onProject(projectId) : undefined);
}
export interface PayoutDraft {
  from: string;
  to: string;
  amount: number;
  date: string;
  mode: PayMode | null;
}
export async function savePayout(
  client: DftClient,
  projectId: string,
  d: PayoutDraft,
  id: string,
  o: { isNew: boolean; base?: string | null },
): Promise<string> {
  const row = {
    from_partner: d.from,
    to_partner: d.to,
    amount: d.amount,
    paid_on: d.date,
    mode: d.mode,
  };
  return o.isNew
    ? insertShared(client, 'bpt_payouts', { ...row, id, project_id: projectId })
    : casUpdate(client, 'bpt_payouts', id, o.base ?? null, row, onProject(projectId));
}
export async function deletePayout(
  client: DftClient,
  id: string,
  projectId?: string,
  base: string | null = null,
) {
  await casDelete(client, 'bpt_payouts', id, base, projectId ? onProject(projectId) : undefined);
}

// ---------------------------------------------------------------- invoices
export interface SaveInvoiceArgs {
  projectId: string;
  orderId: string | null;
  paymentId: string | null;
  kind: 'invoice' | 'receipt';
  /** A typed number, or empty to take the next one. */
  number: string;
  data: InvoiceData;
  replaces: string | null;
  /** Made on the phone: a repeat answers with the invoice (and number) the first send made. */
  id: string;
}
export async function saveInvoice(
  client: DftClient,
  a: SaveInvoiceArgs,
): Promise<{ id: string; number: string | null }> {
  const typed = a.number.trim();
  const r = must(
    await client.rpc('bpt_save_invoice', {
      p_project: a.projectId,
      p_order: a.orderId as string,
      p_payment: a.paymentId as string,
      p_kind: a.kind,
      p_number: typed as string,
      p_auto: !typed && a.data.showNumber,
      p_data: a.data as unknown as Json,
      p_replaces: a.replaces as string,
      p_id: a.id,
    }),
  ) as { id: string; number: string | null };
  return r;
}
export async function fetchInvoiceData(client: DftClient, id: string): Promise<InvoiceData> {
  const r = must(await client.from('bpt_invoices').select('data').eq('id', id).single());
  return r.data as unknown as InvoiceData;
}
export async function deleteInvoice(
  client: DftClient,
  id: string,
  projectId?: string,
  base: string | null = null,
) {
  await casDelete(client, 'bpt_invoices', id, base, projectId ? onProject(projectId) : undefined);
}

// ---------------------------------------------------------------- one-off income
export async function fetchIncomes(client: DftClient): Promise<IncomeRow[]> {
  return must(await client.from('incomes').select('*').order('received_on')) ?? [];
}
/** Add (`isNew`) or update income `id`: this project's profit share, dated `receivedOn`. */
export async function saveProfitIncome(
  client: DftClient,
  i: {
    id: string;
    isNew: boolean;
    projectId: string;
    amount: number;
    source: string;
    receivedOn: string;
  },
  userId?: string,
) {
  const row = {
    amount: i.amount,
    source: i.source.slice(0, 80),
    received_on: i.receivedOn,
    bpt_project_id: i.projectId,
  };
  if (!i.isNew) return void must(await client.from('incomes').update(row).eq('id', i.id));
  const r = await client
    .from('incomes')
    .insert({ ...row, id: i.id, ...(userId ? { user_id: userId } : {}) });
  if (!isDuplicateId(r.error)) must(r);
}
export async function removeIncome(client: DftClient, id: string) {
  must(await client.from('incomes').delete().eq('id', id));
}

// ---------------------------------------------------------------- sample (§7.15)
export interface PlumCake {
  name: string;
  products: { name: string; price: number; cost: number; spec: string }[];
  /** by: 0 = you, 1 = Riya. */
  expenses: { title: string; amount: number; date: string; category: BizCategory; by: number }[];
  orders: {
    name: string;
    phone?: string;
    address?: string;
    date: string;
    deliver?: string;
    status: OrderStatus;
    /** [product index, qty] */
    lines: [number, number][];
    /** [amount, by, date] */
    payments: [number, number, string][];
  }[];
}

/** The Christmas plum cake reference case, dated in the current month. */
export function plumCakeSample(today: Date): PlumCake {
  const y = today.getFullYear();
  const m = today.getMonth();
  const d = (n: number) => toLocalISODate(dueOn(y, m, n));
  return {
    name: `Christmas plum cake ${y}`,
    products: [
      { name: 'Plum cake 1 kg', price: 900, cost: 520, spec: 'Rich fruit, rum-soaked, 1 kg tin' },
      { name: 'Plum cake 250 g', price: 350, cost: 140, spec: 'Eggless, gift box' },
    ],
    expenses: [
      { title: 'Cake procurement', amount: 18000, date: d(3), category: 'materials', by: 0 },
      { title: 'Cake boxes', amount: 2400, date: d(5), category: 'packing', by: 1 },
      { title: 'Greeting cards', amount: 1200, date: d(6), category: 'printing', by: 1 },
      { title: 'Courier', amount: 1900, date: d(8), category: 'delivery', by: 0 },
    ],
    orders: [
      {
        name: "St. Mary's Parish",
        date: d(4),
        status: 'delivered',
        lines: [
          [0, 20],
          [1, 10],
        ],
        payments: [
          [18000, 1, d(6)],
          [3500, 0, d(7)],
        ],
      },
      {
        name: 'Meera Nair',
        phone: '9712345608',
        address: 'Flat 4B, Palm Court, Edappally',
        date: d(5),
        deliver: d(24),
        status: 'ready',
        lines: [
          [0, 5],
          [1, 10],
        ],
        payments: [[3500, 0, d(5)]],
      },
      {
        name: 'Walk-in sales',
        date: d(7),
        status: 'delivered',
        lines: [
          [0, 3],
          [1, 8],
        ],
        payments: [[5500, 0, d(7)]],
      },
    ],
  };
}

export async function loadSampleBusiness(client: DftClient, today: Date): Promise<void> {
  const uid = (await client.auth.getUser()).data.user?.id;
  if (!uid) return;
  const s = plumCakeSample(today);
  const pid = crypto.randomUUID();
  await saveProject(client, {
    id: pid,
    ownerPartner: crypto.randomUUID(),
    base: null,
    isSample: true,
    draft: {
      name: s.name,
      mode: 'percent',
      restMode: 'equal',
      startDate: toLocalISODate(dueOn(today.getFullYear(), today.getMonth(), 1)),
      partners: [
        { name: '', invite: '', sharePct: 50, fixedFee: 0, me: true },
        { id: crypto.randomUUID(), name: 'Riya', invite: '', sharePct: 50, fixedFee: 0 },
      ],
    },
  });
  const partners = must(
    await client.from('bpt_partners').select('*').eq('project_id', pid).order('created_at'),
  );
  const ids = [
    partners.find((x) => x.user_id === uid)?.id ?? '',
    partners.find((x) => x.display_name === 'Riya')?.id ?? '',
  ];
  for (const [i, p] of s.products.entries())
    await saveProduct(
      client,
      pid,
      { name: p.name, price: p.price, cost: p.cost, spec: p.spec },
      crypto.randomUUID(),
      { isNew: true, sort: i },
    );
  const prods = must(
    await client.from('bpt_products').select('*').eq('project_id', pid).order('sort'),
  );
  for (const e of s.expenses)
    await saveBizExpense(
      client,
      pid,
      {
        title: e.title,
        amount: e.amount,
        date: e.date,
        category: e.category,
        personal: false,
        receipt: null,
        supplier: '',
        due: null,
        pay: {
          id: crypto.randomUUID(),
          amount: e.amount,
          paidBy: ids[e.by]!,
          mode: null,
          date: e.date,
        },
      },
      crypto.randomUUID(),
      { isNew: true },
    );
  for (const o of s.orders) {
    const oid = crypto.randomUUID();
    await saveOrder(
      client,
      pid,
      {
        name: o.name,
        phone: o.phone ?? '',
        email: '',
        address: o.address ?? '',
        date: o.date,
        deliver: o.deliver ?? null,
        status: o.status,
        discount: 0,
        delivery: 0,
        notes: '',
        lines: o.lines.map(([pi, qty]) => ({
          productId: prods[pi]?.id ?? null,
          name: s.products[pi]!.name,
          qty,
          price: s.products[pi]!.price,
          cost: s.products[pi]!.cost,
        })),
      },
      oid,
      { isNew: true },
    );
    for (const [amount, by, date] of o.payments)
      await saveBizPayment(
        client,
        pid,
        { orderId: oid, amount, date, receivedBy: ids[by]!, mode: null },
        crypto.randomUUID(),
        { isNew: true },
      );
  }
}
export async function clearSampleBusiness(client: DftClient): Promise<void> {
  must(await client.from('bpt_projects').delete().eq('is_sample', true));
}

// ---------------------------------------------------------------- capital + drawings
export interface CapitalDraft {
  partnerId: string;
  kind: 'capital' | 'drawing';
  amount: number;
  date: string;
  mode: PayMode | null;
  note: string;
}
export const capitalRow = (d: CapitalDraft) => ({
  partner_id: d.partnerId,
  kind: d.kind,
  amount: money(d.amount),
  entry_date: d.date,
  mode: d.mode,
  note: d.note.trim().slice(0, 120) || null,
});
export async function saveCapital(
  client: DftClient,
  projectId: string,
  d: CapitalDraft,
  id: string,
  o: { isNew: boolean; base?: string | null },
): Promise<string> {
  const row = capitalRow(d);
  return o.isNew
    ? insertShared(client, 'bpt_capital', { ...row, id, project_id: projectId })
    : casUpdate(client, 'bpt_capital', id, o.base ?? null, row, onProject(projectId));
}
export async function deleteCapital(
  client: DftClient,
  id: string,
  projectId?: string,
  base: string | null = null,
) {
  await casDelete(client, 'bpt_capital', id, base, projectId ? onProject(projectId) : undefined);
}
/** The project's GST switch (owner only). */
export async function setProjectGst(
  client: DftClient,
  id: string,
  on: boolean,
  base: string | null = null,
): Promise<string> {
  return casUpdate(client, 'bpt_projects', id, base, { gst_on: on });
}
