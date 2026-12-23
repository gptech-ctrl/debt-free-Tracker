/** Rent and utility bills to pay: my own (`project_id` null) and those of my business projects. */
import type { BillEvery, BillKind } from '@dft/core';
import { withStatus, type DftClient } from './client';
import type { Tables } from './database.types';

export type RecurringBill = Omit<Tables<'recurring_bills'>, 'kind' | 'every_months'> & {
  kind: BillKind;
  every_months: BillEvery;
};
/** What the form fills in. */
export type BillFields = Pick<
  RecurringBill,
  'kind' | 'name' | 'details' | 'amount' | 'every_months' | 'start_date'
> &
  /** My own bill's event or shop tab (at most one): paying it puts the spend there. */
  Partial<Pick<RecurringBill, 'event_id' | 'tab_id'>>;

/** Every bill I can see, oldest first. */
export async function fetchBills(client: DftClient): Promise<RecurringBill[]> {
  const r = await client.from('recurring_bills').select('*').order('created_at');
  if (r.error) throw withStatus(r);
  return r.data as RecurringBill[];
}
