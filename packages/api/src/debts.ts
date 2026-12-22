/** Debts: queries and mutations (§7.2–7.5, §11.2). All maths comes from packages/core. */
import {
  applyPayment,
  applyPaymentEdit,
  emi,
  monthlyRate,
  type Debt,
  type DebtType,
} from '@dft/core';
import { isDuplicateId, withStatus, type DftClient } from './client';
import type { Json, Tables, TablesInsert } from './database.types';
import { debtFromRow } from './mappers';

export type DebtRow = Tables<'debts'>;
export type DebtPaymentRow = Tables<'debt_payments'>;

/** A core Debt plus the display-only columns core doesn't need. */
export interface DebtRecord extends Debt {
  lender: string | null;
  notes: string | null;
  originalAmount: number | null;
  tenureMonths: number | null;
  chittyValue: number | null;
  prizeTaken: boolean;
  isSample: boolean;
  createdAt: string;
  row: DebtRow;
  paymentRows: DebtPaymentRow[];
}

export function debtRecord(row: DebtRow, payments: readonly DebtPaymentRow[]): DebtRecord {
  const mine = payments.filter((p) => p.debt_id === row.id);
  return {
    ...debtFromRow(row, mine),
    lender: row.lender,
    notes: row.notes,
    originalAmount: row.original_amount == null ? null : Number(row.original_amount),
    tenureMonths: row.tenure_months,
    chittyValue: row.chitty_value == null ? null : Number(row.chitty_value),
    prizeTaken: !!row.prize_taken,
    isSample: row.is_sample,
    createdAt: row.created_at,
    row,
    paymentRows: mine,
  };
}

const must = <T>(r: { data: T; error: unknown; status?: number }): NonNullable<T> => {
  if (r.error) throw withStatus(r);
  return r.data as NonNullable<T>;
};

/**
 * Reads take the user's id: an admin's policy can read everyone's rows, but their own
 * screens must show only their own money.
 */
export async function fetchDebts(client: DftClient, userId: string): Promise<DebtRecord[]> {
  const [d, p] = await Promise.all([
    client.from('debts').select('*').eq('user_id', userId).order('created_at'),
    client.from('debt_payments').select('*').eq('user_id', userId).order('paid_on'),
  ]);
  const rows = must(d) ?? [];
  const pays = must(p) ?? [];
  return rows.map((r) => debtRecord(r, pays));
}

/** Form values for add / edit (strings as typed; empty = not set). */
export type DebtForm = Partial<Record<DebtField, string>> & {
  type: DebtType;
  prizeTaken?: boolean;
  cardKind?: 'credit' | 'debit';
};
export type DebtField =
  | 'sub'
  | 'name'
  | 'lender'
  | 'balance'
  | 'rate'
  | 'emi'
  | 'tenure'
  | 'dueDay'
  | 'monthlyInterest'
  | 'renewalDate'
  | 'limit'
  | 'minDue'
  | 'instalment'
  | 'totalMonths'
  | 'monthsPaid'
  | 'chittyValue'
  | 'dueDate'
  | 'statementDay'
  | 'notes';

/** Fields per type, in form order; true = required (§7.2, prototype FIELDS). */
export const DEBT_FIELDS: Record<DebtType, readonly (readonly [DebtField, boolean])[]> = {
  loan: [
    ['sub', false],
    ['name', true],
    ['lender', false],
    ['balance', true],
    ['rate', true],
    ['emi', false],
    ['tenure', false],
    ['dueDay', true],
    ['notes', false],
  ],
  gold: [
    ['name', true],
    ['lender', false],
    ['balance', true],
    ['rate', true],
    ['monthlyInterest', false],
    ['dueDay', false],
    ['renewalDate', true],
    ['notes', false],
  ],
  card: [
    ['name', true],
    ['lender', false],
    ['limit', true],
    ['statementDay', true],
    ['dueDay', true],
    ['rate', false],
    ['notes', false],
    ['balance', false],
    ['minDue', false],
  ],
  chitty: [
    ['sub', false],
    ['name', true],
    ['instalment', true],
    ['totalMonths', true],
    ['monthsPaid', false],
    ['chittyValue', false],
    ['dueDay', true],
    ['notes', false],
  ],
  paylater: [
    ['sub', false],
    ['name', true],
    ['balance', true],
    ['dueDate', true],
    ['notes', false],
  ],
  lent: [
    ['name', true],
    ['balance', true],
    ['dueDate', false],
    ['notes', false],
  ],
  borrowed: [
    ['name', true],
    ['balance', true],
    ['rate', false],
    ['dueDate', false],
    ['notes', false],
  ],
};

/** A card's optional "Bill details": blank is no bill yet (balance 0). */
export const CARD_BILL_FIELDS: ReadonlySet<DebtField> = new Set<DebtField>(['balance', 'minDue']);

const DEBIT_FIELDS: readonly (readonly [DebtField, boolean])[] = [
  ['name', true],
  ['lender', false],
  ['notes', false],
];

/** The form's fields, in order; Add and Edit are the same. */
export function debtFields(
  type: DebtType,
  cardKind?: 'credit' | 'debit',
): readonly (readonly [DebtField, boolean])[] {
  return cardKind === 'debit' ? DEBIT_FIELDS : DEBT_FIELDS[type];
}

export const SUB_TYPES: Partial<Record<DebtType, readonly string[]>> = {
  loan: ['home', 'vehicle', 'personal', 'education', 'phone', 'coop', 'other'],
  chitty: ['ksfe', 'private'],
  paylater: ['amazon', 'flipkart', 'simpl', 'lazypay', 'other'],
};

const NUMERIC: ReadonlySet<DebtField> = new Set([
  'balance',
  'rate',
  'emi',
  'tenure',
  'dueDay',
  'monthlyInterest',
  'limit',
  'minDue',
  'instalment',
  'totalMonths',
  'monthsPaid',
  'chittyValue',
  'statementDay',
]);

export type DebtFormError =
  'err_req' | 'err_day' | 'err_rate' | 'err_neg' | 'err_min' | 'err_other';

/** Validate and turn form values into a debts row (§7.2 validation and auto-fill). */
export function debtFormToRow(
  f: DebtForm,
):
  | { ok: true; row: Omit<TablesInsert<'debts'>, 'user_id'> }
  | { ok: false; error: DebtFormError; field: DebtField } {
  const fields = debtFields(f.type, f.cardKind);
  const has = (k: DebtField) => fields.some(([x]) => x === k);
  // What was typed in a field that is now hidden (credit switched to debit) doesn't count.
  const v = (k: DebtField) => (has(k) ? (f[k] ?? '').trim() : '');
  const num = (k: DebtField): number | null => (v(k) === '' ? null : Number(v(k)));
  for (const [k, req] of fields)
    if (req && v(k) === '' && !(f.type === 'chitty' && k === 'balance'))
      return { ok: false, error: 'err_req', field: k };
  for (const [k] of fields) {
    if (!NUMERIC.has(k)) continue;
    const n = num(k);
    if (n !== null && (!Number.isFinite(n) || n < 0))
      return { ok: false, error: 'err_neg', field: k };
  }
  const badDay = (d: number | null) => d !== null && (d < 1 || d > 31 || !Number.isInteger(d));
  const day = num('dueDay');
  const stmt = num('statementDay');
  if (badDay(day)) return { ok: false, error: 'err_day', field: 'dueDay' };
  if (badDay(stmt)) return { ok: false, error: 'err_day', field: 'statementDay' };
  const rate = num('rate') ?? 0;
  if (rate > 60) return { ok: false, error: 'err_rate', field: 'rate' };
  const minDue = num('minDue');
  if (f.type === 'card' && minDue !== null && minDue > (num('balance') ?? 0))
    return { ok: false, error: 'err_min', field: 'minDue' };
  if (v('sub') === 'other' && !v('notes')) return { ok: false, error: 'err_other', field: 'notes' };

  let balance = num('balance') ?? 0;
  let emiV = has('emi') ? num('emi') : null;
  const tenure = has('tenure') ? num('tenure') : null;
  if (f.type === 'loan' && emiV === null && tenure)
    emiV = Math.round(emi(balance, monthlyRate(rate), tenure));
  let mi = has('monthlyInterest') ? num('monthlyInterest') : null;
  if (f.type === 'gold' && mi === null) mi = Math.round((balance * rate) / 1200);
  let monthsPaid = has('monthsPaid') ? (num('monthsPaid') ?? 0) : null;
  if (f.type === 'chitty') {
    const total = num('totalMonths') ?? 0;
    monthsPaid = Math.min(total, monthsPaid ?? 0);
    balance = (total - monthsPaid) * (num('instalment') ?? 0);
  }
  return {
    ok: true,
    row: {
      type: f.type,
      sub_type: has('sub') ? v('sub') || null : null,
      name: v('name'),
      lender: has('lender') ? v('lender') || null : null,
      balance,
      interest_rate: has('rate') ? rate : 0,
      emi: emiV,
      tenure_months: tenure,
      due_day: has('dueDay') ? day : null,
      monthly_interest: mi,
      renewal_date: has('renewalDate') ? v('renewalDate') || null : null,
      credit_limit: has('limit') ? num('limit') : null,
      min_due: has('minDue') ? num('minDue') : null,
      instalment: has('instalment') ? num('instalment') : null,
      total_months: has('totalMonths') ? num('totalMonths') : null,
      months_paid: monthsPaid,
      chitty_value: has('chittyValue') ? num('chittyValue') : null,
      prize_taken: f.type === 'chitty' ? !!f.prizeTaken : null,
      due_date: has('dueDate') ? v('dueDate') || null : null,
      statement_day: has('statementDay') ? stmt : null,
      notes: v('notes') || null,
      card_kind: f.type === 'card' ? (f.cardKind ?? 'credit') : null,
    },
  };
}

/** Form values for editing an existing debt. */
export function debtToForm(d: DebtRecord): DebtForm {
  const s = (x: number | string | null | undefined) => (x == null ? '' : String(x));
  return {
    type: d.type,
    sub: s(d.sub),
    name: d.name,
    lender: s(d.lender),
    balance: s(d.balance),
    rate: d.rate ? s(d.rate) : '',
    emi: s(d.emi),
    tenure: s(d.tenureMonths),
    dueDay: s(d.dueDay),
    monthlyInterest: s(d.monthlyInterest),
    renewalDate: s(d.renewalDate),
    limit: s(d.limit),
    // A card paid down below its stated minimum owes at most the bill (as cardMinimum shows it).
    minDue: s(d.minDue == null ? null : Math.min(d.minDue, d.balance)),
    instalment: s(d.instalment),
    totalMonths: s(d.totalMonths),
    monthsPaid: s(d.monthsPaid),
    chittyValue: s(d.chittyValue),
    dueDate: s(d.dueDate),
    statementDay: s(d.statementDay),
    notes: s(d.notes),
    prizeTaken: d.prizeTaken,
    ...(d.type === 'card' ? { cardKind: d.cardKind ?? 'credit' } : {}),
  };
}

/** `id` is made on the phone, so a repeat send lands once; `userId` makes RLS refuse other accounts. */
export async function insertDebt(
  client: DftClient,
  id: string,
  row: Omit<TablesInsert<'debts'>, 'user_id'>,
  originalAmount?: number,
  userId?: string,
): Promise<void> {
  const r = await client.from('debts').insert({
    ...row,
    id,
    original_amount: originalAmount ?? row.balance,
    ...(userId ? { user_id: userId } : {}),
  });
  if (!isDuplicateId(r.error)) must(r);
}

export async function updateDebt(client: DftClient, id: string, patch: Partial<DebtRow>) {
  must(await client.from('debts').update(patch).eq('id', id));
}

export async function deleteDebt(client: DftClient, id: string) {
  must(await client.from('debts').delete().eq('id', id));
}

/**
 * Put a deleted debt, investment or goal back exactly as it was (Undo), with its payments.
 * Safe to repeat: rows already there are left alone.
 */
export async function undoDelete(
  client: DftClient,
  table: 'debts' | 'investments' | 'goals',
  row: object,
  children: readonly object[] = [],
) {
  must(
    await client.rpc('undo_delete', {
      p_table: table,
      p_row: row as Json,
      p_children: children as Json,
    }),
  );
}

const r2 = (v: number): number => Math.round(v * 100) / 100;

/**
 * The debt as it will be once `amount` is paid on `date`, worked out as record_debt_payment
 * does: shown while the payment waits to sync (the saved data replaces it once it lands).
 */
export function paidPreview(d: DebtRecord, amount: number, date: string, id: string): DebtRecord {
  const r = applyPayment(d, amount, date);
  let balance = r2(r.debt.balance);
  if (balance <= 0.5) balance = 0;
  const chitty = d.type === 'chitty';
  const now = new Date().toISOString();
  const closing = !d.row.closed && balance === 0;
  const row: DebtRow = {
    ...d.row,
    balance,
    months_paid: r.debt.monthsPaid ?? null,
    closed: d.row.closed || balance === 0,
    closed_at: closing ? now : d.row.closed_at,
  };
  const pay: DebtPaymentRow = {
    id,
    debt_id: d.id,
    user_id: d.row.user_id,
    paid_on: date,
    amount: r2(amount),
    interest_part: r.payment.interest ?? null,
    interest_due: r.payment.interestDue ?? null,
    // What came off the balance, so taking the payment back puts exactly that back.
    principal_part: chitty ? null : r2(Number(d.row.balance) - balance),
    months_applied: chitty ? (r.debt.monthsPaid ?? 0) - (d.row.months_paid ?? 0) : null,
    created_at: now,
    updated_at: now,
  };
  return debtRecord(row, [...d.paymentRows, pay]);
}

/** The debt with payment `id` taken back, as delete_debt_payment does. Not there: unchanged. */
export function unpaidPreview(d: DebtRecord, id: string): DebtRecord {
  const p = d.paymentRows.find((x) => x.id === id);
  if (!p) return d;
  const inst = Number(d.row.instalment ?? 0);
  let months = d.row.months_paid;
  let balance: number;
  if (d.type === 'chitty') {
    const took =
      p.months_applied ?? Math.max(1, Math.round(Number(p.amount) / (inst || Number(p.amount))));
    months = Math.max(0, (d.row.months_paid ?? 0) - took);
    balance = ((d.row.total_months ?? 0) - months) * inst;
  } else balance = Number(d.row.balance) + Number(p.principal_part ?? p.amount);
  balance = r2(balance);
  const reopen = Number(d.row.balance) <= 0.5 && balance > 0.5;
  const closed = d.row.closed && !reopen;
  const row: DebtRow = {
    ...d.row,
    balance,
    months_paid: months,
    closed,
    closed_at: closed ? d.row.closed_at : null,
  };
  return debtRecord(
    row,
    d.paymentRows.filter((x) => x !== p),
  );
}

/**
 * The debt with payment `id` changed to `amount` on `date`, as update_debt_payment does
 * (applyPaymentEdit): shown while the edit waits to sync. Not there: unchanged.
 */
export function editedPreview(d: DebtRecord, id: string, amount: number, date: string): DebtRecord {
  const p = d.paymentRows.find((x) => x.id === id);
  if (!p) return d;
  const amt = r2(amount);
  if (Number(p.amount) === amt) {
    const moved = { ...p, paid_on: date };
    return debtRecord(
      d.row,
      d.paymentRows.map((x) => (x === p ? moved : x)),
    );
  }
  const e = applyPaymentEdit(
    d,
    {
      amount: Number(p.amount),
      interest: p.interest_part == null ? null : Number(p.interest_part),
      principal: p.principal_part == null ? null : Number(p.principal_part),
      months: p.months_applied,
      interestDue: p.interest_due == null ? null : Number(p.interest_due),
    },
    amt,
  );
  const closing = !d.row.closed && e.closed;
  const row: DebtRow = {
    ...d.row,
    balance: e.balance,
    months_paid: e.monthsPaid,
    closed: e.closed,
    closed_at: !e.closed ? null : closing ? new Date().toISOString() : d.row.closed_at,
  };
  const pay: DebtPaymentRow = {
    ...p,
    amount: amt,
    paid_on: date,
    interest_part: d.type === 'loan' || d.type === 'gold' ? e.interest : p.interest_part,
    principal_part: e.principal,
    months_applied: e.monthsApplied,
  };
  return debtRecord(
    row,
    d.paymentRows.map((x) => (x === p ? pay : x)),
  );
}

export interface PaymentLanded {
  id: string;
  debt_updated_at: string;
  balance: number;
  closed: boolean;
}

/** Record a payment in one database step, worked out on the debt's current balance. */
export async function recordPayment(
  client: DftClient,
  id: string,
  debtId: string,
  amount: number,
  date: string,
): Promise<PaymentLanded> {
  const r = await client.rpc('record_debt_payment', {
    p_id: id,
    p_debt: debtId,
    p_amount: amount,
    p_paid_on: date,
  });
  return must(r) as unknown as PaymentLanded;
}

/**
 * Change a payment's amount and date; the server takes the old payment back and applies the new
 * one. Gone meanwhile: 22023 hint payment_gone.
 */
export async function updateDebtPayment(
  client: DftClient,
  id: string,
  d: { amount: number; date: string },
): Promise<void> {
  must(
    await client.rpc('update_debt_payment', { p_id: id, p_amount: d.amount, p_paid_on: d.date }),
  );
}

/** Take a payment off again (Undo): its amount goes back on the balance. Gone already: no-op. */
export async function deletePayment(client: DftClient, id: string) {
  must(await client.rpc('delete_debt_payment', { p_id: id }));
}

export async function setClosed(client: DftClient, id: string, closed: boolean) {
  must(
    await client
      .from('debts')
      .update({ closed, closed_at: closed ? new Date().toISOString() : null })
      .eq('id', id),
  );
}

// ---------------------------------------------------------------- settings
export interface PlanSettings {
  strategy: 'avalanche' | 'snowball';
  extra: number;
}

export async function fetchPlanSettings(client: DftClient, userId: string): Promise<PlanSettings> {
  const r = await client
    .from('user_settings')
    .select('strategy, extra_monthly')
    .eq('user_id', userId)
    .maybeSingle();
  if (r.error) throw r.error;
  const d = r.data;
  return {
    strategy: d?.strategy === 'snowball' ? 'snowball' : 'avalanche',
    extra: Number(d?.extra_monthly ?? 0),
  };
}

export async function savePlanSettings(client: DftClient, userId: string, s: PlanSettings) {
  must(
    await client
      .from('user_settings')
      .update({ strategy: s.strategy, extra_monthly: s.extra })
      .eq('user_id', userId),
  );
}

/**
 * Enter this month's credit card bill: it sets the balance and minimum due, and records which
 * statement it was for so the app stops asking. Card spends never change the balance; this does.
 */
export async function saveCardBill(
  client: DftClient,
  cardId: string,
  bill: { balance: number; minDue: number | null; statementOn: string },
): Promise<void> {
  must(
    await client
      .from('debts')
      .update({ balance: bill.balance, min_due: bill.minDue, last_bill_on: bill.statementOn })
      .eq('id', cardId),
  );
}
