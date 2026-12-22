/** Investments and goals: reads and tracked-due payments (§7.6–7.7, §11.6). */
import {
  INVESTMENT_KINDS,
  addMonthsStart,
  dueOn,
  toISOMonth,
  toLocalISODate,
  type Fund,
  type Goal,
  type Investment,
} from '@dft/core';
import { isDuplicateId, withStatus, type DftClient } from './client';
import type { Tables, TablesInsert } from './database.types';
import { goalFromRow, goalMonthsToRow, investmentFromRow } from './mappers';
import {
  BUDGET_DEFAULTS,
  NPV_DEFAULTS,
  RETIREMENT_SETTINGS_DEFAULTS,
  withDefaults,
  type BudgetSettings,
  type NpvSettings,
  type RetirementSettings,
} from './settings';

export type InvestmentRow = Tables<'investments'>;
export type InvestmentPaymentRow = Tables<'investment_payments'>;
export type GoalRow = Tables<'goals'>;

export interface InvestmentRecord extends Investment {
  provider: string | null;
  notes: string | null;
  maturityBenefit: number | null;
  isSample: boolean;
  row: InvestmentRow;
  paymentRows: InvestmentPaymentRow[];
}
export interface GoalRecord extends Goal {
  isSample: boolean;
  row: GoalRow;
}

const r2 = (v: number): number => Math.round(v * 100) / 100;

const must = <T>(r: { data: T; error: unknown; status?: number }): NonNullable<T> => {
  if (r.error) throw withStatus(r);
  return r.data as NonNullable<T>;
};

/** Insert a row with its own id; one already there means an earlier send landed. */
async function insertOwn(
  client: DftClient,
  table: 'investments' | 'investment_payments' | 'goals',
  row: object,
): Promise<void> {
  const r = await client.from(table).insert(row as never);
  if (!isDuplicateId(r.error)) must(r);
}

export async function fetchInvestments(
  client: DftClient,
  userId: string,
): Promise<InvestmentRecord[]> {
  const [i, p] = await Promise.all([
    client.from('investments').select('*').eq('user_id', userId).order('created_at'),
    client.from('investment_payments').select('*').eq('user_id', userId),
  ]);
  const pays = must(p) ?? [];
  return (must(i) ?? []).map((row) => investmentRecord(row, pays));
}

/** An investment as the screens show it, with its tracked-due payments. */
export function investmentRecord(
  row: InvestmentRow,
  payments: readonly InvestmentPaymentRow[],
): InvestmentRecord {
  return {
    ...investmentFromRow(row, payments),
    provider: row.provider,
    notes: row.notes,
    maturityBenefit: row.maturity_benefit == null ? null : Number(row.maturity_benefit),
    isSample: row.is_sample,
    row,
    paymentRows: payments.filter((p) => p.investment_id === row.id),
  };
}

export const goalRecord = (row: GoalRow): GoalRecord => ({
  ...goalFromRow(row),
  isSample: row.is_sample,
  row,
});

export async function fetchGoals(client: DftClient, userId: string): Promise<GoalRecord[]> {
  const rows =
    must(await client.from('goals').select('*').eq('user_id', userId).order('created_at')) ?? [];
  return rows.map(goalRecord);
}

/** Mark one tracked due paid, as payment `id` (made on the phone, so a repeat lands once). */
export async function markInvestmentPaid(
  client: DftClient,
  id: string,
  investmentId: string,
  dueDate: string,
  amount: number,
  paidOn: string,
  userId?: string,
): Promise<void> {
  await insertOwn(client, 'investment_payments', {
    id,
    investment_id: investmentId,
    due_date: dueDate,
    amount,
    paid_on: paidOn,
    ...(userId ? { user_id: userId } : {}),
  });
}

/** Change a payment's amount and date (no stored totals: a plain update, last write wins). */
export async function updateInvestmentPayment(
  client: DftClient,
  id: string,
  d: { amount: number; paidOn: string },
): Promise<void> {
  must(
    await client
      .from('investment_payments')
      .update({ amount: d.amount, paid_on: d.paidOn })
      .eq('id', id),
  );
}

export async function unmarkInvestmentPaid(client: DftClient, paymentId: string): Promise<void> {
  must(await client.from('investment_payments').delete().eq('id', paymentId));
}

// ---------------------------------------------------------------- investment form
export type InvestmentKind = InvestmentRow['kind'];
export interface InvestmentForm {
  kind: InvestmentKind;
  name: string;
  provider: string;
  amount: string;
  freq: InvestmentRow['freq'];
  startDate: string;
  tenureY: string;
  tenureM: string;
  ret: string;
  cover: string;
  maturity: string;
  currentValue: string;
  forRet: boolean;
  notes: string;
}

/** Defaults for a new investment of `kind` (§7.6): frequency, typical rate, retirement tick. */
export function newInvestmentForm(kind: InvestmentKind, today: string): InvestmentForm {
  const [, rate, forRet] = INVESTMENT_KINDS[kind];
  const freq = ['lumpsum', 'fd'].includes(kind)
    ? 'once'
    : ['term', 'health', 'vehicle', 'ppf'].includes(kind)
      ? 'yearly'
      : 'monthly';
  return {
    kind,
    name: '',
    provider: '',
    amount: '',
    freq,
    startDate: today,
    tenureY: '',
    tenureM: '',
    ret: rate ? String(rate) : '',
    cover: '',
    maturity: '',
    currentValue: '',
    forRet,
    notes: '',
  };
}

export function investmentToForm(x: InvestmentRecord): InvestmentForm {
  const s = (v: number | null | undefined) => (v == null ? '' : String(v));
  return {
    kind: x.kind,
    name: x.name,
    provider: x.provider ?? '',
    amount: String(x.amount),
    freq: x.freq,
    startDate: x.startDate,
    tenureY: s(x.tenureY),
    tenureM: s(x.tenureM),
    ret: s(x.ret),
    cover: s(x.cover),
    maturity: s(x.maturityBenefit),
    currentValue: s(x.currentValue),
    forRet: !!x.forRetirement,
    notes: x.notes ?? '',
  };
}

export const investmentGrows = (kind: InvestmentKind) =>
  INVESTMENT_KINDS[kind][0] !== 'insure' || kind === 'ulip';

type InvIns = Omit<TablesInsert<'investments'>, 'user_id'>;
export function investmentFormToRow(
  f: InvestmentForm,
):
  | { ok: true; row: InvIns }
  | { ok: false; error: 'err_req' | 'err_neg' | 'err_rate'; field: keyof InvestmentForm } {
  const n = (v: string): number | null => (v.trim() === '' ? null : Number(v));
  const amount = n(f.amount);
  if (!f.name.trim()) return { ok: false, error: 'err_req', field: 'name' };
  if (!amount) return { ok: false, error: 'err_req', field: 'amount' };
  if (!f.startDate) return { ok: false, error: 'err_req', field: 'startDate' };
  const nums = [
    'amount',
    'ret',
    'cover',
    'maturity',
    'currentValue',
    'tenureY',
    'tenureM',
  ] as const;
  for (const k of nums) {
    const v = n(f[k]);
    if (v !== null && (!Number.isFinite(v) || v < 0))
      return { ok: false, error: 'err_neg', field: k };
  }
  const ret = n(f.ret) ?? 0;
  if (ret > 40) return { ok: false, error: 'err_rate', field: 'ret' };
  const insure = INVESTMENT_KINDS[f.kind][0] === 'insure';
  const tm = n(f.tenureM);
  // Paise, as numeric(…, 2) stores them, so a change waiting on the phone shows what will be saved.
  const m = (v: string) => {
    const x = n(v);
    return x === null ? null : r2(x);
  };
  return {
    ok: true,
    row: {
      kind: f.kind,
      name: f.name.trim(),
      provider: f.provider.trim() || null,
      amount: r2(amount),
      freq: f.freq,
      start_date: f.startDate,
      tenure_years: n(f.tenureY),
      tenure_months: tm === null ? null : Math.min(11, Math.round(tm)),
      expected_return: investmentGrows(f.kind) ? r2(ret) : null,
      cover_amount: insure ? m(f.cover) : null,
      maturity_benefit: insure ? m(f.maturity) : null,
      current_value: insure ? null : m(f.currentValue),
      for_retirement: investmentGrows(f.kind) ? f.forRet : false,
      notes: f.notes.trim() || null,
    },
  };
}

/**
 * A new investment with its dues tracked from the month it was added, set on the phone: the
 * server default (date_trunc('month', now()), UTC) would use the month it was sent.
 */
export const withTrackFrom = (row: InvIns, now: Date): InvIns => ({
  ...row,
  track_from: `${now.toISOString().slice(0, 7)}-01`,
});

export async function insertInvestment(
  client: DftClient,
  id: string,
  row: InvIns,
  userId?: string,
): Promise<void> {
  await insertOwn(client, 'investments', { ...row, id, ...(userId ? { user_id: userId } : {}) });
}
export async function updateInvestment(
  client: DftClient,
  id: string,
  patch: Partial<InvestmentRow>,
): Promise<void> {
  must(await client.from('investments').update(patch).eq('id', id));
}
export async function deleteInvestment(client: DftClient, id: string): Promise<void> {
  must(await client.from('investments').delete().eq('id', id));
}
export async function setInvestmentStopped(
  client: DftClient,
  id: string,
  stopped: boolean,
  today: string,
): Promise<void> {
  await updateInvestment(client, id, { stopped, stopped_on: stopped ? today : null });
}

// ---------------------------------------------------------------- goal form
export type GoalCategory = GoalRow['category'];
export interface GoalForm {
  name: string;
  cat: GoalCategory;
  monthly: string;
  target: string;
  startMonth: string;
  saved: string;
  needBy: string;
  bank: boolean;
  /** What a goal under Others is for. */
  note: string;
}
export const newGoalForm = (thisMonth: string): GoalForm => ({
  name: '',
  cat: 'travel',
  monthly: '',
  target: '',
  startMonth: thisMonth,
  saved: '',
  needBy: '',
  bank: true,
  note: '',
});
export const goalToForm = (g: GoalRecord): GoalForm => ({
  name: g.name,
  cat: g.row.category,
  monthly: String(g.monthly),
  target: String(g.target),
  startMonth: g.startMonth ?? '',
  saved: g.saved ? String(g.saved) : '',
  needBy: g.needBy ?? '',
  bank: !!g.bank,
  note: g.row.note ?? '',
});

type GoalIns = Omit<TablesInsert<'goals'>, 'user_id'>;
export function goalFormToRow(
  f: GoalForm,
):
  | { ok: true; row: GoalIns }
  | { ok: false; error: 'err_req' | 'err_neg' | 'err_other'; field: keyof GoalForm } {
  const monthly = r2(Number(f.monthly) || 0);
  const target = r2(Number(f.target) || 0);
  const saved = r2(Number(f.saved) || 0);
  if (!f.name.trim()) return { ok: false, error: 'err_req', field: 'name' };
  if (monthly < 0) return { ok: false, error: 'err_neg', field: 'monthly' };
  if (!monthly) return { ok: false, error: 'err_req', field: 'monthly' };
  if (target < 0) return { ok: false, error: 'err_neg', field: 'target' };
  if (!target) return { ok: false, error: 'err_req', field: 'target' };
  if (!f.startMonth) return { ok: false, error: 'err_req', field: 'startMonth' };
  if (saved < 0) return { ok: false, error: 'err_neg', field: 'saved' };
  // A form kept in the tab from before the note has none.
  const note = f.cat === 'other' ? f.note?.trim() : null;
  if (f.cat === 'other' && !note) return { ok: false, error: 'err_other', field: 'note' };
  return {
    ok: true,
    row: {
      name: f.name.trim(),
      category: f.cat,
      monthly_amount: monthly,
      target_amount: target,
      already_saved: saved,
      savings_account: f.bank,
      note,
      ...goalMonthsToRow(f.startMonth, f.needBy || null),
    },
  };
}
export async function insertGoal(
  client: DftClient,
  id: string,
  row: GoalIns,
  userId?: string,
): Promise<void> {
  await insertOwn(client, 'goals', { ...row, id, ...(userId ? { user_id: userId } : {}) });
}
export async function updateGoal(
  client: DftClient,
  id: string,
  patch: Partial<GoalRow>,
): Promise<void> {
  must(await client.from('goals').update(patch).eq('id', id));
}
export async function deleteGoal(client: DftClient, id: string): Promise<void> {
  must(await client.from('goals').delete().eq('id', id));
}

// ---------------------------------------------------------------- jsonb settings
export interface SavingsSettings {
  budget: BudgetSettings;
  retirement: RetirementSettings;
  npv: NpvSettings;
  lastTab: string | null;
}
export async function fetchSavingsSettings(
  client: DftClient,
  userId: string,
): Promise<SavingsSettings> {
  const r = await client
    .from('user_settings')
    .select('budget, retirement, npv, last_savings_tab')
    .eq('user_id', userId)
    .maybeSingle();
  if (r.error) throw r.error;
  return {
    budget: withDefaults(BUDGET_DEFAULTS, r.data?.budget),
    retirement: withDefaults(RETIREMENT_SETTINGS_DEFAULTS, r.data?.retirement),
    npv: withDefaults(NPV_DEFAULTS, r.data?.npv),
    lastTab: r.data?.last_savings_tab ?? null,
  };
}
export async function saveSavingsSettings(
  client: DftClient,
  userId: string,
  patch: Partial<{
    budget: BudgetSettings;
    retirement: RetirementSettings;
    npv: NpvSettings;
    last_savings_tab: string;
  }>,
): Promise<void> {
  must(
    await client
      .from('user_settings')
      .update(patch as never)
      .eq('user_id', userId),
  );
}

/** One change to the spend budget: plain fields to set, and/or one fund added, changed or removed. */
export interface BudgetChange {
  set?: Partial<Omit<BudgetSettings, 'funds'>>;
  /** The fund with this id becomes `value`; null removes it. */
  fund?: { id: string; value: Fund | null };
}

/** `budget` with `c` applied: the rest, other funds above all, stays as it is. Safe to apply again. */
export function applyBudgetChange<B extends Partial<BudgetSettings>>(
  budget: B,
  c: BudgetChange,
): B {
  const next = { ...budget, ...c.set };
  if (!c.fund) return next;
  const { id, value } = c.fund;
  const funds = Array.isArray(budget.funds) ? budget.funds : [];
  const at = funds.findIndex((f) => f?.id === id);
  next.funds = !value
    ? funds.filter((f) => f?.id !== id)
    : at < 0
      ? [...funds, value]
      : funds.map((f, i) => (i === at ? value : f));
  return next;
}

/**
 * A whole budget as a change of its plain fields only: its funds change one at a time
 * (`fund`), never as a list that may be older than the server's.
 */
export function budgetFields(b: Partial<BudgetSettings>): Partial<Omit<BudgetSettings, 'funds'>> {
  const set = { ...b };
  delete set.funds;
  return set;
}

/**
 * Change the spend budget as it is on the server now, not as this phone last saw it: one fund at
 * a time, so an edit never brings back or drops a fund changed elsewhere.
 */
export async function patchBudget(client: DftClient, userId: string, c: BudgetChange) {
  const r = must(
    await client.from('user_settings').select('budget').eq('user_id', userId).maybeSingle(),
  );
  const now = (r?.budget ?? {}) as Partial<BudgetSettings>;
  must(
    await client
      .from('user_settings')
      .update({ budget: applyBudgetChange(now, { set: c.set, fund: c.fund }) as never })
      .eq('user_id', userId),
  );
}

// ---------------------------------------------------------------- sample investments and goals (§7.15)
export function sampleWealth(today: Date): { investments: InvIns[]; goals: GoalIns[] } {
  const y = today.getFullYear();
  const m = today.getMonth();
  const d = (yy: number, mm: number, dd: number) => toLocalISODate(dueOn(yy, mm, dd));
  const ym = (k: number) => toISOMonth(addMonthsStart(today, k));
  const I = (
    o: Partial<InvIns> & Pick<InvIns, 'kind' | 'name' | 'amount' | 'freq' | 'start_date'>,
  ): InvIns => ({
    for_retirement: false,
    is_sample: true,
    ...o,
  });
  const G = (
    o: Omit<GoalIns, 'is_sample' | 'start_month' | 'need_by_month'> & {
      start: string;
      need?: string;
    },
  ): GoalIns => {
    const { start, need, ...rest } = o;
    return { ...rest, ...goalMonthsToRow(start, need ?? null), is_sample: true };
  };
  return {
    investments: [
      I({
        kind: 'sip',
        name: 'Nifty 50 index fund SIP',
        provider: 'UTI Mutual Fund',
        amount: 5000,
        freq: 'monthly',
        start_date: d(y, m - 38, 10),
        expected_return: 12,
        for_retirement: true,
      }),
      I({
        kind: 'sip',
        name: 'Flexi cap fund SIP',
        provider: 'Parag Parikh MF',
        amount: 3000,
        freq: 'monthly',
        start_date: d(y, m - 14, 15),
        tenure_years: 10,
        expected_return: 12,
      }),
      I({
        kind: 'ppf',
        name: 'PPF account',
        provider: 'SBI',
        amount: 50000,
        freq: 'yearly',
        start_date: d(y - 5, 3, 5),
        tenure_years: 15,
        expected_return: 7.1,
        for_retirement: true,
      }),
      I({
        kind: 'nps',
        name: 'NPS Tier 1',
        provider: 'NPS Trust',
        amount: 4000,
        freq: 'monthly',
        start_date: d(y, m - 25, 7),
        tenure_years: 28,
        expected_return: 10,
        for_retirement: true,
      }),
      I({
        kind: 'rd',
        name: 'Recurring deposit',
        provider: 'Federal Bank',
        amount: 2000,
        freq: 'monthly',
        start_date: d(y, m - 7, 20),
        tenure_years: 2,
        expected_return: 6.75,
      }),
      I({
        kind: 'fd',
        name: 'Fixed deposit',
        provider: 'SBI',
        amount: 100000,
        freq: 'once',
        start_date: d(y, m - 8, 12),
        tenure_years: 3,
        expected_return: 7,
      }),
      I({
        kind: 'term',
        name: 'Term plan, ₹1 Cr cover',
        provider: 'HDFC Life',
        amount: 14000,
        freq: 'yearly',
        start_date: d(y - 2, m, today.getDate() + 12),
        tenure_years: 30,
        cover_amount: 10000000,
      }),
      I({
        kind: 'health',
        name: 'Family floater health',
        provider: 'Star Health',
        amount: 22000,
        freq: 'yearly',
        start_date: d(y - 1, m, today.getDate() + 20),
        cover_amount: 1000000,
      }),
      I({
        kind: 'lic',
        name: 'LIC Jeevan Anand',
        provider: 'LIC',
        amount: 4500,
        freq: 'quarterly',
        start_date: d(y - 6, m - 1, 28),
        tenure_years: 21,
        cover_amount: 500000,
        maturity_benefit: 950000,
      }),
    ],
    goals: [
      G({
        name: `Onam ${y + 1}`,
        category: 'festival',
        monthly_amount: 3000,
        target_amount: 25000,
        start: ym(-1),
        need: `${y + 1}-08`,
        savings_account: true,
      }),
      G({
        name: 'Goa trip with family',
        category: 'travel',
        monthly_amount: 5000,
        target_amount: 60000,
        start: ym(-3),
        savings_account: true,
      }),
      G({
        name: 'Family emergency fund',
        category: 'emergency',
        monthly_amount: 6000,
        target_amount: 250000,
        start: ym(-5),
        already_saved: 30000,
        savings_account: true,
      }),
      G({
        name: "Ammu's school fees",
        category: 'education',
        monthly_amount: 4000,
        target_amount: 300000,
        start: ym(-12),
        need: `${y + 4}-06`,
        savings_account: false,
      }),
      G({
        name: 'New phone',
        category: 'gadget',
        monthly_amount: 2000,
        target_amount: 30000,
        start: ym(1),
        savings_account: true,
      }),
    ],
  };
}

/** The sample investments and goals (part of loadSample). */
export async function loadSampleWealth(client: DftClient, today: Date): Promise<void> {
  const s = sampleWealth(today);
  must(await client.from('investments').insert(s.investments));
  must(await client.from('goals').insert(s.goals));
}
