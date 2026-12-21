/**
 * Database rows ↔ packages/core shapes. The apps fetch rows through Supabase, map them
 * here, and hand them to core for every calculation (§3).
 */
import type {
  Debt,
  DebtPayment,
  Expense,
  Goal,
  Spend,
  Investment,
  PaymentResult,
  Settlement,
  SplitGroup,
  SplitMode,
} from '@dft/core';
import type { Tables, TablesInsert, TablesUpdate } from './database.types';

type DebtRow = Tables<'debts'>;
type DebtPaymentRow = Tables<'debt_payments'>;
type InvestmentRow = Tables<'investments'>;
type InvestmentPaymentRow = Pick<Tables<'investment_payments'>, 'investment_id' | 'due_date'>;
type GoalRow = Tables<'goals'>;

const n = (v: number | null | undefined): number | null => (v == null ? null : Number(v));
const month = (d: string | null): string | null => (d ? d.slice(0, 7) : null);
const firstOfMonth = (ym: string): string => `${ym.slice(0, 7)}-01`;

// ---------------------------------------------------------------- debts
/** The India (UTC+5:30) calendar date of a timestamp; the app's days are IST days. */
const istDate = (ts: string | null | undefined): string | undefined => {
  const ms = ts ? Date.parse(ts) : NaN;
  return Number.isFinite(ms) ? new Date(ms + 330 * 60_000).toISOString().slice(0, 10) : undefined;
};

export function debtFromRow(row: DebtRow, payments: readonly DebtPaymentRow[] = []): Debt {
  return {
    id: row.id,
    type: row.type,
    name: row.name,
    sub: row.sub_type,
    balance: Number(row.balance),
    rate: n(row.interest_rate),
    emi: n(row.emi),
    dueDay: row.due_day,
    dueDate: row.due_date,
    monthlyInterest: n(row.monthly_interest),
    renewalDate: row.renewal_date,
    limit: n(row.credit_limit),
    minDue: n(row.min_due),
    instalment: n(row.instalment),
    totalMonths: row.total_months,
    monthsPaid: row.months_paid,
    closed: row.closed,
    statementDay: row.statement_day,
    lastBillOn: row.last_bill_on,
    createdAt: istDate(row.created_at),
    payments: payments
      .filter((p) => p.debt_id === row.id)
      .map((p): DebtPayment => ({
        date: p.paid_on,
        amount: Number(p.amount),
        ...(p.interest_part != null ? { interest: Number(p.interest_part) } : {}),
      }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}

/** Group payment rows onto their debts. */
export function debtsFromRows(
  rows: readonly DebtRow[],
  payments: readonly DebtPaymentRow[],
): Debt[] {
  return rows.map((r) => debtFromRow(r, payments));
}

const r2 = (v: number): number => Math.round(v * 100) / 100;

/** Rows to write after core's applyPayment(): the payment insert and the debt update. */
export function paymentWrites(
  debtId: string,
  result: PaymentResult,
): { payment: TablesInsert<'debt_payments'>; debt: TablesUpdate<'debts'> } {
  const { payment, debt } = result;
  const interest = payment.interest;
  return {
    payment: {
      debt_id: debtId,
      paid_on: payment.date,
      amount: r2(payment.amount),
      interest_part: interest ?? null,
      principal_part: interest != null ? r2(Math.max(0, payment.amount - interest)) : null,
    },
    debt: {
      balance: r2(debt.balance),
      months_paid: debt.monthsPaid ?? null,
      closed: !!debt.closed,
    },
  };
}

// ---------------------------------------------------------------- investments
export function investmentFromRow(
  row: InvestmentRow,
  payments: readonly InvestmentPaymentRow[] = [],
): Investment {
  return {
    id: row.id,
    kind: row.kind,
    name: row.name,
    amount: Number(row.amount),
    freq: row.freq,
    startDate: row.start_date,
    tenureY: row.tenure_years,
    tenureM: row.tenure_months,
    ret: n(row.expected_return),
    currentValue: n(row.current_value),
    cover: n(row.cover_amount),
    forRetirement: row.for_retirement,
    closed: row.stopped,
    closedOn: row.stopped_on,
    trackFrom: row.track_from,
    paid: payments.filter((p) => p.investment_id === row.id).map((p) => p.due_date),
  };
}

export function investmentsFromRows(
  rows: readonly InvestmentRow[],
  payments: readonly InvestmentPaymentRow[],
): Investment[] {
  return rows.map((r) => investmentFromRow(r, payments));
}

// ---------------------------------------------------------------- expenses
export type SpendRow = Tables<'expenses'>;
const JARS = ['needs', 'wants', 'savings'] as const;
export function spendFromRow(row: SpendRow): Spend {
  return {
    id: row.id,
    amount: Number(row.amount),
    jar: (JARS as readonly string[]).includes(row.jar) ? (row.jar as Spend['jar']) : 'wants',
    category: row.category,
    note: row.note,
    spentOn: row.spent_on,
    paidWith: row.paid_with,
    tabId: row.tab_id ?? null,
    eventId: row.event_id ?? null,
  };
}

// ---------------------------------------------------------------- goals
export function goalFromRow(row: GoalRow): Goal {
  return {
    id: row.id,
    name: row.name,
    cat: row.category,
    target: Number(row.target_amount),
    saved: Number(row.already_saved),
    monthly: Number(row.monthly_amount),
    startMonth: month(row.start_month),
    needBy: month(row.need_by_month),
    bank: row.savings_account,
    done: row.achieved,
  };
}

/** Months are stored as the 1st of the month. */
export function goalMonthsToRow(
  startMonth: string,
  needBy: string | null,
): Pick<TablesInsert<'goals'>, 'start_month' | 'need_by_month'> {
  return {
    start_month: firstOfMonth(startMonth),
    need_by_month: needBy ? firstOfMonth(needBy) : null,
  };
}

// ---------------------------------------------------------------- split
export interface SplitRows {
  members: readonly Pick<Tables<'split_members'>, 'id'>[];
  expenses: readonly Pick<Tables<'split_expenses'>, 'id' | 'amount' | 'paid_by' | 'mode'>[];
  shares: readonly Pick<Tables<'split_expense_shares'>, 'expense_id' | 'member_id' | 'value'>[];
  settlements: readonly Pick<
    Tables<'split_settlements'>,
    'id' | 'from_member' | 'to_member' | 'amount'
  >[];
}

/** Assemble a core SplitGroup (member ids are split_members.id). */
export function splitGroupFromRows(rows: SplitRows): SplitGroup {
  return {
    members: rows.members.map((m) => ({ id: m.id })),
    expenses: rows.expenses.map((e): Expense => ({
      id: e.id,
      amount: Number(e.amount),
      paidBy: e.paid_by,
      split: {
        mode: e.mode as SplitMode,
        parts: Object.fromEntries(
          rows.shares
            .filter((s) => s.expense_id === e.id)
            .map((s) => [s.member_id, Number(s.value)]),
        ),
      },
    })),
    settlements: rows.settlements.map((s): Settlement => ({
      id: s.id,
      from: s.from_member,
      to: s.to_member,
      amount: Number(s.amount),
    })),
  };
}

/** Share rows for an expense, with share_amount worked out by core (§9.3). */
export function shareRows(
  expenseId: string,
  parts: Record<string, number>,
  shares: Record<string, number>,
): TablesInsert<'split_expense_shares'>[] {
  return Object.entries(shares).map(([memberId, amount]) => ({
    expense_id: expenseId,
    member_id: memberId,
    value: parts[memberId] ?? 0,
    share_amount: r2(amount),
  }));
}
