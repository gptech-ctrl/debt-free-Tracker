/** Sample data (§7.15): a Kerala household, every row marked is_sample. Ported from the prototype's sample(). */
import { dueOn, toLocalISODate } from '@dft/core';
import type { DftClient } from './client';
import type { TablesInsert } from './database.types';
import { clearSampleBusiness, loadSampleBusiness } from './business';
import { loadSampleWealth } from './savings';
import { clearSampleSplit, loadSampleSplit } from './split';

type DebtIns = Omit<TablesInsert<'debts'>, 'user_id'>;
export interface SampleDebt {
  row: DebtIns;
  payments: { paid_on: string; amount: number }[];
}

export function sampleDebts(today: Date): SampleDebt[] {
  const y = today.getFullYear();
  const mo = today.getMonth();
  const dd = today.getDate();
  const ymd = toLocalISODate;
  const day = (n: number) => ymd(dueOn(y, mo, n));
  const ago = (k: number, n: number) => ymd(dueOn(y, mo - k, n));
  const homePaid = dd >= 5 ? day(5) : ymd(today);
  const pl = dueOn(y, mo, 15) >= today ? dueOn(y, mo, 15) : dueOn(y, mo + 1, 15);
  const plus = (n: number) => ymd(new Date(y, mo, dd + n));
  const scooterDay = Math.max(1, dd - 4);
  const D = (
    row: Omit<DebtIns, 'is_sample' | 'original_amount'> & { original_amount?: number },
    payments: SampleDebt['payments'] = [],
  ): SampleDebt => ({
    row: { ...row, original_amount: row.original_amount ?? row.balance, is_sample: true },
    payments,
  });
  return [
    D(
      {
        type: 'loan',
        sub_type: 'home',
        name: 'SBI Home Loan',
        lender: 'SBI, Thrissur',
        balance: 1840000,
        original_amount: 2500000,
        interest_rate: 8.5,
        emi: 21500,
        due_day: 5,
      },
      [
        { paid_on: ago(2, 5), amount: 21500 },
        { paid_on: ago(1, 5), amount: 21500 },
        { paid_on: homePaid, amount: 21500 },
      ],
    ),
    D(
      {
        type: 'loan',
        sub_type: 'vehicle',
        name: 'Activa scooter loan',
        lender: 'Muthoot Capital',
        balance: 62000,
        original_amount: 96000,
        interest_rate: 11.5,
        emi: 3450,
        due_day: scooterDay,
      },
      [{ paid_on: ago(1, scooterDay), amount: 3450 }],
    ),
    D({
      type: 'card',
      name: 'HDFC Millennia card',
      credit_limit: 150000,
      balance: 48200,
      min_due: 2410,
      interest_rate: 42,
      due_day: 18,
    }),
    D({
      type: 'card',
      name: 'SBI SimplySave card',
      credit_limit: 60000,
      balance: 9800,
      min_due: 490,
      interest_rate: 40,
      due_day: 22,
    }),
    D({
      type: 'gold',
      name: 'Gold loan, 24 g',
      lender: 'Manappuram',
      balance: 120000,
      interest_rate: 9.9,
      monthly_interest: 990,
      due_day: 12,
      renewal_date: ymd(dueOn(y, mo + 4, 20)),
    }),
    D({
      type: 'chitty',
      sub_type: 'ksfe',
      name: 'KSFE chitty, ₹2.5L',
      instalment: 5000,
      total_months: 50,
      months_paid: 18,
      chitty_value: 250000,
      prize_taken: true,
      due_day: 10,
      balance: 160000,
      original_amount: 250000,
    }),
    D({
      type: 'loan',
      sub_type: 'phone',
      name: 'Phone EMI',
      lender: 'Bajaj Finserv',
      balance: 18000,
      original_amount: 30000,
      interest_rate: 0,
      emi: 3000,
      due_day: 15,
    }),
    D({ type: 'paylater', sub_type: 'simpl', name: 'Simpl', balance: 2350, due_date: ymd(pl) }),
    D({ type: 'lent', name: 'Anil (cousin)', balance: 15000, due_date: plus(45) }),
    D({ type: 'borrowed', name: 'Suresh', balance: 10000, interest_rate: 0, due_date: plus(30) }),
  ];
}

const must = <T>(r: { data: T; error: unknown }): NonNullable<T> => {
  if (r.error) throw r.error;
  return r.data as NonNullable<T>;
};

/**
 * The other sample sets, called directly. They used to register themselves when their module
 * loaded, so a set was missed whenever its screen's code had not been downloaded yet (the
 * package is side-effect free, and screens load on demand).
 */
const extraLoaders = [loadSampleWealth, loadSampleSplit, loadSampleBusiness];
const extraClearers = [clearSampleSplit, clearSampleBusiness];

export async function loadSample(client: DftClient, today: Date): Promise<void> {
  const set = sampleDebts(today);
  const ids = must(
    await client
      .from('debts')
      .insert(set.map((s) => s.row))
      .select('id'),
  );
  const pays = set.flatMap((s, i) => s.payments.map((p) => ({ ...p, debt_id: ids[i]!.id })));
  if (pays.length) must(await client.from('debt_payments').insert(pays));
  for (const fn of extraLoaders) await fn(client, today);
}

/** Delete only the rows marked as sample (payments cascade). */
export async function clearSample(client: DftClient): Promise<void> {
  for (const fn of extraClearers) await fn(client);
  must(await client.from('debts').delete().eq('is_sample', true));
  must(await client.from('investments').delete().eq('is_sample', true));
  must(await client.from('goals').delete().eq('is_sample', true));
}
