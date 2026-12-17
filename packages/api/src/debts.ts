/** Debts: queries and mutations (§7.2–7.5, §11.2). All maths comes from packages/core. */
import {
  applyPayment,
  emi,
  monthlyRate,
  type Debt,
  type DebtType,
  type PaymentResult,
} from '@dft/core';
import type { DftClient } from './client';
import type { Tables, TablesInsert } from './database.types';
import { debtFromRow, paymentWrites } from './mappers';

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

const must = <T>(r: { data: T; error: unknown }): NonNullable<T> => {
  if (r.error) throw r.error;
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
    ['balance', true],
    ['minDue', false],
    ['rate', false],
    ['dueDay', true],
    ['statementDay', false],
    ['notes', false],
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

/**
 * A new credit card asks only for its details; the current bill (balance, minimum due) is
 * entered afterwards, when the statement comes. The statement date is needed for that.
 */
const NEW_CARD: readonly (readonly [DebtField, boolean])[] = [
  ['name', true],
  ['lender', false],
  ['limit', true],
  ['rate', false],
  ['statementDay', true],
  ['dueDay', true],
  ['notes', false],
];

/** The form's fields: adding a card differs from editing one. */
export function debtFields(
  type: DebtType,
  mode: 'add' | 'edit' = 'edit',
): readonly (readonly [DebtField, boolean])[] {
  return type === 'card' && mode === 'add' ? NEW_CARD : DEBT_FIELDS[type];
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

export type DebtFormError = 'err_req' | 'err_day' | 'err_rate' | 'err_neg';

/** Validate and turn form values into a debts row (§7.2 validation and auto-fill). */
export function debtFormToRow(
  f: DebtForm,
  mode: 'add' | 'edit' = 'edit',
):
  | { ok: true; row: Omit<TablesInsert<'debts'>, 'user_id'> }
  | { ok: false; error: DebtFormError; field: DebtField } {
  const fields = debtFields(f.type, mode);
  const v = (k: DebtField) => (f[k] ?? '').trim();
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

  const has = (k: DebtField) => fields.some(([x]) => x === k);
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
    minDue: s(d.minDue),
    instalment: s(d.instalment),
    totalMonths: s(d.totalMonths),
    monthsPaid: s(d.monthsPaid),
    chittyValue: s(d.chittyValue),
    dueDate: s(d.dueDate),
    statementDay: s(d.statementDay),
    notes: s(d.notes),
    prizeTaken: d.prizeTaken,
  };
}

export async function insertDebt(
  client: DftClient,
  row: Omit<TablesInsert<'debts'>, 'user_id'>,
  originalAmount?: number,
) {
  const r = await client
    .from('debts')
    .insert({ ...row, original_amount: originalAmount ?? row.balance })
    .select('*')
    .single();
  return must(r);
}

export async function updateDebt(client: DftClient, id: string, patch: Partial<DebtRow>) {
  must(await client.from('debts').update(patch).eq('id', id));
}

export async function deleteDebt(client: DftClient, id: string) {
  must(await client.from('debts').delete().eq('id', id));
}

/** Put a deleted debt back exactly as it was (Undo). */
export async function restoreDebt(client: DftClient, d: DebtRecord) {
  const { row, paymentRows } = d;
  must(await client.from('debts').insert(row));
  if (paymentRows.length) must(await client.from('debt_payments').insert(paymentRows));
}

export interface PaymentUndo {
  paymentId: string;
  debtId: string;
  before: Pick<DebtRow, 'balance' | 'months_paid' | 'closed' | 'closed_at'>;
}

/** Record a payment with core's applyPayment; returns what Undo needs. */
/**
 * The debt as it will be once `amount` is paid on `date`: shown straight away while the
 * payment saves in the background (it is replaced by the saved data when that arrives).
 */
export function paidPreview(d: DebtRecord, amount: number, date: string): DebtRecord {
  const result = applyPayment(d, amount, date);
  const w = paymentWrites(d.id, result);
  const now = new Date().toISOString();
  const row: DebtRow = {
    ...d.row,
    ...w.debt,
    closed_at: result.closed ? now : d.row.closed_at,
  } as DebtRow;
  const pay = {
    interest_part: null,
    principal_part: null,
    ...w.payment,
    id: `pending-${now}`,
    user_id: d.row.user_id,
    created_at: now,
    updated_at: now,
  } as DebtPaymentRow;
  return debtRecord(row, [...d.paymentRows, pay]);
}

export async function recordPayment(
  client: DftClient,
  d: DebtRecord,
  amount: number,
  date: string,
): Promise<{ result: PaymentResult; undo: PaymentUndo }> {
  const result = applyPayment(d, amount, date);
  const w = paymentWrites(d.id, result);
  const ins = must(await client.from('debt_payments').insert(w.payment).select('id').single());
  must(
    await client
      .from('debts')
      .update({ ...w.debt, closed_at: result.closed ? new Date().toISOString() : d.row.closed_at })
      .eq('id', d.id),
  );
  return {
    result,
    undo: {
      paymentId: ins.id,
      debtId: d.id,
      before: {
        balance: d.row.balance,
        months_paid: d.row.months_paid,
        closed: d.row.closed,
        closed_at: d.row.closed_at,
      },
    },
  };
}

export async function undoPayment(client: DftClient, u: PaymentUndo) {
  must(await client.from('debt_payments').delete().eq('id', u.paymentId));
  must(await client.from('debts').update(u.before).eq('id', u.debtId));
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
