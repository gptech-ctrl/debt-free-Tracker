import type { Fund } from '@dft/core';
import type { useI18n } from '../lib/i18n';
import { fixMessage } from '../lib/fieldErrors';

export type FundBad = { field: 'fname' | 'fmonthly'; msg: string } | null;

/** Checks the fields; returns the fund to save, or the first error. */
export function checkFund(
  t: ReturnType<typeof useI18n>['t'],
  name: string,
  monthly: string,
  jar: Fund['jar'],
): { bad: FundBad; fund?: Omit<Fund, 'id'> } {
  const m = Number(monthly);
  if (!name.trim())
    return { bad: { field: 'fname', msg: fixMessage(t, 'err_req', t('sp_fund_name')) } };
  if (!(m > 0))
    return { bad: { field: 'fmonthly', msg: fixMessage(t, 'err_amt', '', { example: 2000 }) } };
  return { bad: null, fund: { name: name.trim().slice(0, 40), monthly: Math.min(1e9, m), jar } };
}
